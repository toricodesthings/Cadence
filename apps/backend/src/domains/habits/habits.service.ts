import { and, asc, eq, inArray, max, or, sql } from "drizzle-orm";
import type {
    Habit,
    HabitRow,
    InsertHabit,
    ResolveHabitAction,
    RoutineToday,
    UpdateHabit,
} from "@cadence/contracts/habit";
import type { ListMember, ListRole } from "@cadence/contracts/sharing";
import { habitDays, stepDayStatus, timeDayStatus, timeMarksOn } from "@cadence/domain/repeats";
import {
    assertStepsOrTimes,
    computeCurrentStreak,
    normalizeRoutineTimes as normalizeTimes,
    projectHabitRange,
    resolveHabitDay,
    scanStreak,
} from "@cadence/domain/routine-streaks";
import { reanchoredOrder, turnFor, turnOrderOf } from "@cadence/domain/routine-turns";
import { addDays, parseRecurrenceRule, todayIn, type LocalDate, type Zone } from "@cadence/domain/time";
import { habits, habitLogs, habitTags, routineCheers, routineMembers } from "../../db/schema";
import { AppError, assertNoConflict, throwIfNotFound } from "../../platform/errors";
import { createOnceIn } from "../../platform/idempotency";
import { routineAccess } from "../../platform/list-access";
import { assertOwnership } from "../../platform/ownership";
import { assertRowRoom } from "../../platform/storage-ceiling";
import { userZone } from "../../platform/user-zone";
import type { Tx } from "../../types/db";
import { pruneRoutineReports } from "../ai/memory/memory.service";
import {
    clearIncompatibleChildren,
    computeHabitStatsMap,
    hydrateHabitLogs,
    hydrateHabitRow,
    hydrateHabitRows,
    loadHabitChildrenMap,
    scheduleModeOf,
    syncHabitSteps,
    syncHabitTimes,
    syncHabitWeekdayTimes,
    writeHabitLogChildren,
    type HydratedHabitLog,
    type HydratedHabitRow,
    logResultColumns,
} from "./habit-children";
import { reorderTurns, turnHabitFrom } from "./routine-turns";

export {
    computeCurrentStreak,
    computeHabitStatsMap,
    hydrateHabitLogs,
    hydrateHabitRow,
    hydrateHabitRows,
    loadHabitChildrenMap,
    projectHabitRange,
    reanchoredOrder,
    reorderTurns,
    scanStreak,
    turnFor,
    turnHabitFrom,
    turnOrderOf,
    type HydratedHabitLog,
    type HydratedHabitRow,
};

function laterDate(a: string | null, b: string | null): string | null {
    if (!a) return b;
    if (!b) return a;
    return a >= b ? a : b;
}

export async function setRoutineMemberPrefs(
    tx: Tx,
    habitId: string,
    prefs: { reminderEnabled?: boolean; sortOrder?: number; pausedUntil?: string | null },
): Promise<void> {
    const [row] = await tx.select({ ok: sql<boolean>`r.ok` }).from(
        sql`cadence_set_routine_member_prefs(
                ${habitId}::uuid,
                ${prefs.reminderEnabled !== undefined}, ${prefs.reminderEnabled ?? false},
                ${prefs.sortOrder !== undefined}, ${prefs.sortOrder ?? 0},
                ${prefs.pausedUntil !== undefined}, ${prefs.pausedUntil ?? null}::date
            ) AS r(ok)`,
    );
    if (!row?.ok) throw new AppError(404, "NOT_FOUND", "Routine not found");
}

export type ResolvedHabitRow = Omit<Habit, "linkedAppId" | "linkedUrl" | "shareMode" | "turnsFrom"> & {
    linkedAppId: string | null;
    linkedUrl: string | null;
    shareMode: HabitRow["shareMode"];
    turnsFrom: string | null;
    access: ListRole;
    members: ListMember[];
    today: RoutineToday;
    participants: string[];
};

type MemberRecord = typeof routineMembers.$inferSelect | null;

function accessOf(habit: { userId: string }, member: MemberRecord, userId: string): ListRole {
    return habit.userId === userId ? "owner" : (member?.role ?? "view");
}

function turnState(
    habit: typeof habits.$inferSelect,
    turnOrder: string[] | null,
    participants: string[],
    today: LocalDate,
    zone: Zone,
) {
    const effectiveOrder =
        habit.shareMode === "turns" ? turnOrderOf({ userId: habit.userId, turnOrder }, participants) : turnOrder;
    const turn =
        habit.shareMode === "turns" && effectiveOrder
            ? turnFor(
                  { recurrenceRule: habit.recurrenceRule, createdAt: habit.createdAt, turnsFrom: habit.turnsFrom },
                  effectiveOrder,
                  today,
                  zone,
              )
            : null;
    return { effectiveOrder, turn };
}

function memberRow(base: ResolvedHabitRow, access: ListRole, member: MemberRecord): ResolvedHabitRow {
    const sharedBase: ResolvedHabitRow = {
        ...base,
        projectId: null,
        sortOrder: member?.sortOrder ?? 0,
        pausedUntil: laterDate(base.pausedUntil, member?.pausedUntil ?? null),
    };
    if (access === "view") {
        return {
            ...sharedBase,
            reminderEnabled: false,
            currentStreak: 0,
            longestStreak: 0,
            totalCompletions: 0,
            steps: null,
            times: null,
            targetTime: null,
            targetTimes: null,
            today: { turn: null, others: base.today!.others, cheers: [] },
        };
    }
    return {
        ...sharedBase,
        reminderEnabled: member?.reminderEnabled ?? false,
    };
}

export async function loadHabitsForCaller(
    tx: Tx,
    userId: string,
    {
        archived,
        habitId,
        zone: providedZone,
        today: providedToday,
    }: { archived?: boolean; habitId?: string; zone?: Zone; today?: LocalDate } = {},
): Promise<{ rows: ResolvedHabitRow[]; zone: Zone; today: LocalDate }> {
    const zone = providedZone ?? (await userZone(tx, userId));
    const today = providedToday ?? todayIn(zone);

    const conditions = [or(eq(habits.userId, userId), eq(routineMembers.userId, userId))];
    if (archived !== undefined) conditions.push(eq(habits.archived, archived));
    if (habitId) conditions.push(eq(habits.id, habitId));

    const joined = await tx
        .select({
            habit: habits,
            member: routineMembers,
        })
        .from(habits)
        .leftJoin(routineMembers, and(eq(routineMembers.habitId, habits.id), eq(routineMembers.userId, userId)))
        .where(and(...conditions));

    if (joined.length === 0) return { rows: [], zone, today };

    const ids = joined.map((j) => j.habit.id);
    const [allMembers, todayLogs, todayCheers, childrenMap] = await Promise.all([
        tx
            .select({
                habitId: routineMembers.habitId,
                userId: routineMembers.userId,
                role: routineMembers.role,
                invitedBy: routineMembers.invitedBy,
            })
            .from(routineMembers)
            .where(inArray(routineMembers.habitId, ids))
            .orderBy(asc(routineMembers.joinedAt)),
        tx
            .select({
                habitId: habitLogs.habitId,
                userId: habitLogs.userId,
                status: habitLogs.status,
            })
            .from(habitLogs)
            .where(
                and(
                    inArray(habitLogs.habitId, ids),
                    eq(habitLogs.targetDate, today),
                    eq(habitLogs.status, "COMPLETED"),
                ),
            ),
        tx
            .select({
                habitId: routineCheers.habitId,
                fromUserId: routineCheers.fromUserId,
            })
            .from(routineCheers)
            .where(
                and(
                    inArray(routineCheers.habitId, ids),
                    eq(routineCheers.toUserId, userId),
                    eq(routineCheers.targetDate, today),
                ),
            ),
        loadHabitChildrenMap(tx, ids),
    ]);

    const groupBy = <T, V>(items: T[], keyOf: (item: T) => string, valOf: (item: T) => V): Map<string, V[]> => {
        const map = new Map<string, V[]>();
        for (const item of items) {
            const key = keyOf(item);
            const list = map.get(key) ?? [];
            list.push(valOf(item));
            map.set(key, list);
        }
        return map;
    };
    const membersByHabit = groupBy(
        allMembers,
        (m) => m.habitId,
        (m): ListMember => ({ userId: m.userId, role: m.role, invitedBy: m.invitedBy }),
    );
    const completedTodayByHabit = groupBy(
        todayLogs.filter((l) => l.userId !== userId),
        (l) => l.habitId,
        (l) => l.userId,
    );
    const cheersTodayByHabit = groupBy(
        todayCheers,
        (ch) => ch.habitId,
        (ch) => ch.fromUserId,
    );

    const statsInput = joined.map(({ habit, member }) => ({
        ...habit,
        access: accessOf(habit, member, userId),
    }));
    const statsMap = await computeHabitStatsMap(tx, userId, statsInput, zone, today);

    const baseRows: ResolvedHabitRow[] = joined.map(({ habit, member }) => {
        const access = accessOf(habit, member, userId);
        const children = childrenMap.get(habit.id) ?? { targetTimes: null, steps: null, times: null, turnOrder: null };
        const stats = statsMap.get(habit.id) ?? { totalCompletions: 0, currentStreak: 0, longestStreak: 0 };
        const members = membersByHabit.get(habit.id) ?? [];
        const participants = [
            habit.userId,
            ...members.filter((m) => m.role === "edit" && m.userId !== habit.userId).map((m) => m.userId),
        ];
        const { effectiveOrder, turn } = turnState(habit, children.turnOrder, participants, today, zone);
        const others = (completedTodayByHabit.get(habit.id) ?? []).map((uid) => ({
            userId: uid,
            status: "COMPLETED" as const,
        }));
        const cheers = cheersTodayByHabit.get(habit.id) ?? [];
        const base: ResolvedHabitRow = {
            ...habit,
            targetTimes: children.targetTimes,
            steps: children.steps,
            times: children.times,
            turnOrder: effectiveOrder,
            totalCompletions: stats.totalCompletions,
            currentStreak: stats.currentStreak,
            longestStreak: stats.longestStreak,
            access,
            members,
            participants,
            today: { turn, others, cheers },
        };

        return access === "owner" ? base : memberRow(base, access, member);
    });

    baseRows.sort((a, b) => {
        const aOwn = a.access === "owner" ? 0 : 1;
        const bOwn = b.access === "owner" ? 0 : 1;
        if (aOwn !== bOwn) return aOwn - bOwn;
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return b.createdAt.localeCompare(a.createdAt);
    });
    return { rows: baseRows, zone, today };
}

export async function withLiveStreaks<
    T extends {
        id: string;
        recurrenceRule: string;
        createdAt: string;
        pausedUntil: string | null;
        currentStreak: number;
        shareMode?: "together" | "turns" | null;
        access?: ListRole;
    },
>(tx: Tx, userId: string, rows: T[], zone: Zone, today: LocalDate = todayIn(zone)): Promise<T[]> {
    const lasts = new Map<string, string>();
    for (const row of rows) {
        if (row.access === "view") continue;
        const last = habitDays(row, new Map(), addDays(today, -400), addDays(today, -1), zone, today).at(-1)?.date;
        if (last) lasts.set(row.id, last);
    }
    if (lasts.size === 0) return rows;
    const resolved = await tx
        .select(logResultColumns)
        .from(habitLogs)
        .where(
            and(
                inArray(habitLogs.habitId, [...lasts.keys()]),
                inArray(habitLogs.targetDate, [...new Set([...lasts.values(), today])]),
                inArray(habitLogs.status, ["COMPLETED", "SKIPPED"]),
            ),
        );
    const okAny = new Set(resolved.map((r) => `${r.habitId}|${r.targetDate}`));
    const okMine = new Set(resolved.filter((r) => r.userId === userId).map((r) => `${r.habitId}|${r.targetDate}`));
    const doneTodayAny = new Set(
        resolved.filter((r) => r.targetDate === today && r.status === "COMPLETED").map((r) => r.habitId),
    );
    const doneTodayMine = new Set(
        resolved
            .filter((r) => r.userId === userId && r.targetDate === today && r.status === "COMPLETED")
            .map((r) => r.habitId),
    );
    return rows.map((row) => {
        if (row.access === "view") return { ...row, currentStreak: 0 };
        const last = lasts.get(row.id);
        const isTurns = row.shareMode === "turns";
        const set = isTurns ? okAny : okMine;
        const doneToday = isTurns ? doneTodayAny : doneTodayMine;
        if (doneToday.has(row.id)) return row;
        return last && !set.has(`${row.id}|${last}`) ? { ...row, currentStreak: 0 } : row;
    });
}

async function hydrateHabitWithStats(
    tx: Tx,
    userId: string,
    row: HabitRow,
    zone?: Zone,
    access: ListRole = "owner",
): Promise<HydratedHabitRow & { totalCompletions: number; currentStreak: number; longestStreak: number }> {
    const resolvedZone = zone ?? (await userZone(tx, userId));
    const today = todayIn(resolvedZone);
    const [hydrated, statsMap] = await Promise.all([
        hydrateHabitRow(tx, row),
        computeHabitStatsMap(tx, userId, [{ ...row, access }], resolvedZone, today),
    ]);
    const stats = statsMap.get(row.id) ?? { totalCompletions: 0, currentStreak: 0, longestStreak: 0 };
    return { ...hydrated, ...stats };
}

export async function createHabit(
    tx: Tx,
    userId: string,
    { tagIds, steps, times, targetTimes, ...body }: InsertHabit,
    idempotencyKey?: string,
) {
    const row = await createOnceIn(tx, habits, userId, idempotencyKey, async () => {
        parseRecurrenceRule(body.recurrenceRule);
        const timeInput = { times, targetTime: body.targetTime };
        normalizeTimes(timeInput);
        body.targetTime = timeInput.targetTime;
        const finalTimes = timeInput.times;
        if (finalTimes?.length && body.reminderEnabled === undefined) body.reminderEnabled = true;
        assertStepsOrTimes({ steps, times: finalTimes });
        const scheduleMode = scheduleModeOf({ steps, times: finalTimes });
        if (scheduleMode === "times") body.targetTime = null;
        await assertOwnership(tx, userId, { projectId: body.projectId, tagIds });
        await assertRowRoom(tx, userId, "routines");
        if (body.sortOrder === undefined) {
            const [{ last }] = await tx
                .select({ last: max(habits.sortOrder) })
                .from(habits)
                .where(eq(habits.userId, userId));
            body.sortOrder = (last ?? 0) + 1;
        }
        const [inserted] = await tx
            .insert(habits)
            .values({ ...body, scheduleMode, userId })
            .returning();
        await syncHabitSteps(tx, inserted.id, steps);
        await syncHabitTimes(tx, inserted.id, [], finalTimes);
        await syncHabitWeekdayTimes(tx, inserted.id, scheduleMode, targetTimes);
        if (tagIds && tagIds.length > 0) {
            await tx.insert(habitTags).values(tagIds.map((tagId) => ({ habitId: inserted.id, tagId, userId })));
        }
        return [inserted];
    });
    return hydrateHabitWithStats(tx, userId, row);
}

type DayMarks = {
    status: (typeof habitLogs.$inferSelect)["status"];
    stepStatus: Record<string, "COMPLETED" | "SKIPPED"> | null;
    timeMarks: Record<string, { status: "COMPLETED" | "SKIPPED"; at: string | null }> | null;
};

async function writeDayLog(
    tx: Tx,
    userId: string,
    habitId: string,
    targetDate: LocalDate,
    existing: HydratedHabitLog | undefined,
    day: DayMarks,
): Promise<HydratedHabitLog> {
    const { status, stepStatus, timeMarks } = day;
    if (status === "PENDING" && !stepStatus && !timeMarks) {
        if (!existing) {
            return {
                id: `virt_${targetDate}`,
                habitId,
                userId,
                status: "PENDING" as const,
                targetDate,
                completedAt: null,
                stepStatus: null,
                timeMarks: null,
                createdAt: new Date().toISOString(),
            };
        }
        await tx.delete(habitLogs).where(eq(habitLogs.id, existing.id));
        return {
            ...existing,
            status: "PENDING" as const,
            completedAt: null,
            stepStatus: null,
            timeMarks: null,
        };
    }
    const now = sql`NOW()`;
    const values = { status, completedAt: status === "COMPLETED" ? now : null };
    const [row] = existing
        ? await tx.update(habitLogs).set(values).where(eq(habitLogs.id, existing.id)).returning()
        : await tx
              .insert(habitLogs)
              .values({ userId, habitId, targetDate, ...values })
              .returning();
    await writeHabitLogChildren(tx, row.id, habitId, stepStatus, timeMarks);
    return { ...row, stepStatus, timeMarks };
}

async function answerForTakenTurn(
    tx: Tx,
    userId: string,
    habitRow: typeof habits.$inferSelect,
    zone: Zone,
    role: ListRole,
    action: Omit<ResolveHabitAction, "targetDate">,
    otherResolved: HydratedHabitLog,
) {
    const isClear = action.status === "PENDING" && !action.stepStatus && !action.time;
    if (isClear) {
        if (role !== "owner") {
            throw new AppError(403, "OWNER_ONLY", "Only the person who logged this day or the owner can clear it.");
        }
        await tx.delete(habitLogs).where(eq(habitLogs.id, otherResolved.id));
        return {
            habit: await hydrateHabitWithStats(tx, userId, habitRow, zone, role),
            log: {
                ...otherResolved,
                status: "PENDING" as const,
                completedAt: null,
                stepStatus: null,
                timeMarks: null,
            },
        };
    }
    return {
        habit: await hydrateHabitWithStats(tx, userId, habitRow, zone, role),
        log: otherResolved,
    };
}

export async function resolveHabit(tx: Tx, userId: string, id: string, { targetDate, ...action }: ResolveHabitAction) {
    const access = await routineAccess(tx, userId, id);
    if (access.role === "view") {
        throw new AppError(403, "VIEW_ONLY", "You're cheering this one on; only participants check it off.");
    }

    const [habitRow] = await tx.select().from(habits).where(eq(habits.id, id)).for("update");
    throwIfNotFound(habitRow, "Habit");
    const habit = await hydrateHabitRow(tx, habitRow);

    const times = habit.times ?? [];
    if (times.length && !action.time && action.status === "SKIPPED") {
        throw new AppError(400, "VALIDATION_ERROR", "This routine is skipped one time at a time; send each time.");
    }

    const rawDayLogs = await tx
        .select()
        .from(habitLogs)
        .where(and(eq(habitLogs.habitId, habit.id), eq(habitLogs.targetDate, targetDate)));
    const dayLogs = await hydrateHabitLogs(tx, rawDayLogs);

    const existing = dayLogs.find((l) => l.userId === userId);
    const otherResolved = dayLogs.find(
        (l) => l.userId !== userId && (l.status === "COMPLETED" || l.status === "SKIPPED"),
    );
    const isTurns = habit.shareMode === "turns";
    const zone = await userZone(tx, userId);

    if (isTurns && otherResolved) {
        return answerForTakenTurn(tx, userId, habitRow, zone, access.role, action, otherResolved);
    }

    const day = resolveHabitDay(habit, existing, targetDate, action, zone, new Date().toISOString());
    const row = await writeDayLog(tx, userId, habit.id, targetDate, existing, day);
    await pruneRoutineReports(tx, userId, habit.id, targetDate, row);

    return {
        habit: await hydrateHabitWithStats(tx, userId, habitRow, zone, access.role),
        log: row,
    };
}

async function lockStepsAndTimes(tx: Tx, userId: string, id: string, body: Pick<UpdateHabit, "steps" | "times">) {
    const [existing] = await tx
        .select()
        .from(habits)
        .where(and(eq(habits.id, id), eq(habits.userId, userId)))
        .for("update");
    if (!existing) return undefined;
    const hydrated = await hydrateHabitRow(tx, existing);
    if (body.times !== undefined || body.steps !== undefined) {
        assertStepsOrTimes({
            steps: body.steps !== undefined ? body.steps : hydrated.steps,
            times: body.times !== undefined ? body.times : hydrated.times,
        });
    }
    return hydrated;
}

async function replaceHabitTags(tx: Tx, userId: string, id: string, tagIds: string[]) {
    await tx.delete(habitTags).where(eq(habitTags.habitId, id));
    if (tagIds.length > 0) {
        await tx.insert(habitTags).values(tagIds.map((tagId) => ({ habitId: id, tagId, userId })));
    }
}

function normalizeTimeInput(body: { targetTime?: UpdateHabit["targetTime"] }, times: UpdateHabit["times"]) {
    const timeInput = { times, targetTime: body.targetTime };
    normalizeTimes(timeInput);
    if (body.targetTime !== undefined || times !== undefined) body.targetTime = timeInput.targetTime;
    return timeInput.times;
}

async function followScheduleChange(
    tx: Tx,
    callerId: string,
    id: string,
    habit: HydratedHabitRow,
    before: HydratedHabitRow,
    { times, steps }: Pick<UpdateHabit, "times" | "steps">,
) {
    if (times !== undefined) await followTimes(tx, callerId, id, habit, before.times ?? [], habit.times ?? []);
    else if (steps !== undefined) await followSteps(tx, callerId, id, habit);
}

export async function updateHabit(
    tx: Tx,
    userId: string,
    id: string,
    { expectedUpdatedAt, tagIds, steps, times, targetTimes, ...body }: UpdateHabit,
    callerId: string = userId,
) {
    if (body.recurrenceRule !== undefined) parseRecurrenceRule(body.recurrenceRule);
    const finalTimes = normalizeTimeInput(body, times);

    const before = await lockStepsAndTimes(tx, userId, id, { steps, times: finalTimes });
    throwIfNotFound(before, "Habit");
    if (expectedUpdatedAt) {
        assertNoConflict(expectedUpdatedAt, before.updatedAt, "Habit");
    }

    await assertOwnership(tx, userId, { projectId: body.projectId, tagIds });

    const nextSteps = steps !== undefined ? steps : before.steps;
    const nextTimes = finalTimes !== undefined ? finalTimes : before.times;
    const nextMode = scheduleModeOf({ steps: nextSteps, times: nextTimes });
    if (nextMode === "times") body.targetTime = null;

    await clearIncompatibleChildren(tx, id, before.scheduleMode, nextMode);

    const [row] = await tx
        .update(habits)
        .set({ ...body, scheduleMode: nextMode, updatedAt: sql`NOW()` })
        .where(and(eq(habits.id, id), eq(habits.userId, userId)))
        .returning();

    throwIfNotFound(row, "Habit");

    await syncHabitSteps(tx, id, steps);
    await syncHabitTimes(tx, id, before.times ?? [], finalTimes);
    await syncHabitWeekdayTimes(tx, id, nextMode, targetTimes);
    if (tagIds !== undefined) await replaceHabitTags(tx, userId, id, tagIds);

    const hydrated = await hydrateHabitRow(tx, row);
    await followScheduleChange(tx, callerId, id, hydrated, before, { times: finalTimes, steps });

    return hydrateHabitWithStats(tx, callerId, row);
}

async function syncOtherMemberTodayLog(
    tx: Tx,
    log: HydratedHabitLog,
    derivedStatus: HydratedHabitLog["status"],
): Promise<void> {
    await tx.execute(
        sql`SELECT cadence_sync_routine_log_status(${log.id}::uuid, ${derivedStatus}::habit_status, ${derivedStatus === "COMPLETED" ? sql`now()` : sql`NULL`})`,
    );
}

async function syncTodayLogs(
    tx: Tx,
    callerId: string,
    id: string,
    apply: (
        log: HydratedHabitLog,
        today: LocalDate,
    ) => { derivedStatus: HydratedHabitLog["status"]; resolve: () => ResolveHabitAction } | null,
) {
    const zone = await userZone(tx, callerId);
    const today = todayIn(zone);
    const rawLogs = await tx
        .select()
        .from(habitLogs)
        .where(and(eq(habitLogs.habitId, id), eq(habitLogs.targetDate, today)));
    const logs = await hydrateHabitLogs(tx, rawLogs);
    for (const log of logs) {
        const next = apply(log, today);
        if (!next || next.derivedStatus === log.status) continue;
        if (log.userId === callerId) {
            await resolveHabit(tx, callerId, id, next.resolve());
        } else {
            await syncOtherMemberTodayLog(tx, log, next.derivedStatus);
        }
    }
}

function followSteps(tx: Tx, callerId: string, id: string, habit: HydratedHabitRow) {
    const stepIds = (habit.steps ?? []).map((step) => step.id);
    if (!stepIds.length || habit.times?.length) return Promise.resolve();
    return syncTodayLogs(tx, callerId, id, (log, today) => {
        if (!log.stepStatus) return null;
        return {
            derivedStatus: stepDayStatus(stepIds, log.stepStatus).status,
            resolve: () => ({ targetDate: today, status: "PENDING", stepStatus: log.stepStatus ?? undefined }),
        };
    });
}

async function followTimes(
    tx: Tx,
    callerId: string,
    id: string,
    _habit: HydratedHabitRow,
    oldTimes: string[],
    newTimes: string[],
) {
    if (oldTimes.join() === newTimes.join() || !newTimes.length) return;
    await syncTodayLogs(tx, callerId, id, (log, today) => {
        const marks = timeMarksOn(newTimes, log);
        const [time, mark] = Object.entries(marks)[0] ?? [newTimes[0], undefined];
        return {
            derivedStatus: timeDayStatus(newTimes, marks),
            resolve: () => ({ targetDate: today, time, status: mark?.status ?? "PENDING", at: mark?.at ?? undefined }),
        };
    });
}

export async function moveHabit(tx: Tx, userId: string, id: string, position: number) {
    const rows = await tx
        .select({ id: habits.id })
        .from(habits)
        .where(eq(habits.userId, userId))
        .orderBy(habits.sortOrder, habits.createdAt);
    if (!rows.some((row) => row.id === id)) throwIfNotFound(undefined, "Habit");
    const order = rows.map((row) => row.id).filter((rowId) => rowId !== id);
    order.splice(Math.min(position - 1, order.length), 0, id);
    await Promise.all(
        order.map((rowId, sortOrder) =>
            tx
                .update(habits)
                .set({ sortOrder })
                .where(and(eq(habits.id, rowId), eq(habits.userId, userId))),
        ),
    );
}

export async function deleteHabit(tx: Tx, userId: string, id: string) {
    const [row] = await tx
        .delete(habits)
        .where(and(eq(habits.id, id), eq(habits.userId, userId)))
        .returning();
    throwIfNotFound(row, "Habit");
    return row;
}
