import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type {
    HabitLog,
    HabitRow,
    RoutineScheduleMode,
    RoutineStep,
    StepStatus,
    TimeMarks,
} from "@cadence/contracts/habit";
import { habitOccurrences } from "@cadence/domain/repeats";
import { recomputeStreaks } from "@cadence/domain/routine-streaks";
import { dayOf, type LocalDate, type Zone } from "@cadence/domain/time";
import {
    habitLogs,
    habitLogSteps,
    habitLogTimeMarks,
    habitSteps,
    habitTimes,
    habitTurnOrder,
    habitWeekdayTimes,
} from "../../db/schema";
import type { Tx } from "../../types/db";

type HabitWeekday = (typeof habitWeekdayTimes.$inferInsert)["weekday"];
type MarkStatus = "COMPLETED" | "SKIPPED";

export const logResultColumns = {
    habitId: habitLogs.habitId,
    userId: habitLogs.userId,
    targetDate: habitLogs.targetDate,
    status: habitLogs.status,
};

export type HabitChildren = {
    targetTimes: Record<string, string> | null;
    steps: RoutineStep[] | null;
    times: string[] | null;
    turnOrder: string[] | null;
};

export type HydratedHabitRow = HabitRow & HabitChildren;
export type HydratedHabitLog = HabitLog & {
    stepStatus: StepStatus | null;
    timeMarks: TimeMarks | null;
};

export function scheduleModeOf(fields: { steps?: RoutineStep[] | null; times?: string[] | null }): RoutineScheduleMode {
    if (fields.times?.length && fields.times.length >= 2) return "times";
    if (fields.steps?.length) return "steps";
    return "simple";
}

function attachChildValue<K extends keyof HabitChildren>(
    map: Map<string, HabitChildren>,
    habitId: string,
    key: K,
    add: (current: HabitChildren[K]) => HabitChildren[K],
) {
    const entry = map.get(habitId);
    if (entry) entry[key] = add(entry[key]);
}

function populateHabitChildren(
    map: Map<string, HabitChildren>,
    stepsRows: Array<{ habitId: string; stepKey: string; title: string }>,
    timesRows: Array<{ habitId: string; wallTime: string }>,
    weekdayRows: Array<{ habitId: string; weekday: string; wallTime: string | null }>,
    turnRows: Array<{ habitId: string; userId: string }>,
) {
    for (const r of stepsRows)
        attachChildValue(map, r.habitId, "steps", (cur) => [...(cur ?? []), { id: r.stepKey, title: r.title }]);
    for (const r of timesRows) attachChildValue(map, r.habitId, "times", (cur) => [...(cur ?? []), r.wallTime]);
    for (const r of weekdayRows)
        attachChildValue(map, r.habitId, "targetTimes", (cur) => ({ ...cur, [r.weekday]: r.wallTime ?? "" }));
    for (const r of turnRows) attachChildValue(map, r.habitId, "turnOrder", (cur) => [...(cur ?? []), r.userId]);
}

export async function loadHabitChildrenMap(tx: Tx, habitIds: string[]): Promise<Map<string, HabitChildren>> {
    const map = new Map<string, HabitChildren>();
    if (habitIds.length === 0) return map;
    for (const id of habitIds) {
        map.set(id, { targetTimes: null, steps: null, times: null, turnOrder: null });
    }
    const [stepsRows, timesRows, weekdayRows, turnRows] = await Promise.all([
        tx
            .select()
            .from(habitSteps)
            .where(inArray(habitSteps.habitId, habitIds))
            .orderBy(asc(habitSteps.habitId), asc(habitSteps.sortOrder)),
        tx
            .select()
            .from(habitTimes)
            .where(inArray(habitTimes.habitId, habitIds))
            .orderBy(asc(habitTimes.habitId), asc(habitTimes.wallTime)),
        tx.select().from(habitWeekdayTimes).where(inArray(habitWeekdayTimes.habitId, habitIds)),
        tx
            .select()
            .from(habitTurnOrder)
            .where(inArray(habitTurnOrder.habitId, habitIds))
            .orderBy(asc(habitTurnOrder.habitId), asc(habitTurnOrder.position)),
    ]);
    populateHabitChildren(map, stepsRows, timesRows, weekdayRows, turnRows);
    return map;
}

export async function hydrateHabitRows(tx: Tx, rows: HabitRow[]): Promise<HydratedHabitRow[]> {
    const childrenMap = await loadHabitChildrenMap(
        tx,
        rows.map((r) => r.id),
    );
    return rows.map((row) => ({
        ...row,
        ...(childrenMap.get(row.id) ?? { targetTimes: null, steps: null, times: null, turnOrder: null }),
    }));
}

export async function hydrateHabitRow(tx: Tx, row: HabitRow): Promise<HydratedHabitRow> {
    return (await hydrateHabitRows(tx, [row]))[0];
}

export async function hydrateHabitLogs(tx: Tx, logs: (typeof habitLogs.$inferSelect)[]): Promise<HydratedHabitLog[]> {
    if (logs.length === 0) return [];
    const logIds = logs.map((l) => l.id);
    const [stepRows, timeRows] = await Promise.all([
        tx.select().from(habitLogSteps).where(inArray(habitLogSteps.habitLogId, logIds)),
        tx.select().from(habitLogTimeMarks).where(inArray(habitLogTimeMarks.habitLogId, logIds)),
    ]);

    const stepsByLog = new Map<string, StepStatus>();
    for (const r of stepRows) {
        const map = stepsByLog.get(r.habitLogId) ?? {};
        map[r.stepKey] = r.status;
        stepsByLog.set(r.habitLogId, map);
    }

    const timesByLog = new Map<string, TimeMarks>();
    for (const r of timeRows) {
        const map = timesByLog.get(r.habitLogId) ?? {};
        map[r.wallTime] = { status: r.status, at: r.markedAt };
        timesByLog.set(r.habitLogId, map);
    }

    return logs.map((log) => ({
        ...log,
        stepStatus: stepsByLog.get(log.id) ?? null,
        timeMarks: timesByLog.get(log.id) ?? null,
    }));
}

export async function clearIncompatibleChildren(
    tx: Tx,
    habitId: string,
    prevMode: RoutineScheduleMode,
    nextMode: RoutineScheduleMode,
): Promise<void> {
    if (prevMode === "steps" && nextMode !== "steps") {
        await tx.delete(habitSteps).where(eq(habitSteps.habitId, habitId));
    }
    if (prevMode === "times" && nextMode !== "times") {
        await tx.delete(habitTimes).where(eq(habitTimes.habitId, habitId));
    }
    if (nextMode === "times") {
        await tx.delete(habitWeekdayTimes).where(eq(habitWeekdayTimes.habitId, habitId));
    }
}

export async function syncHabitSteps(tx: Tx, habitId: string, steps: RoutineStep[] | null | undefined): Promise<void> {
    if (steps === undefined) return;
    if (!steps || steps.length === 0) {
        await tx.delete(habitSteps).where(eq(habitSteps.habitId, habitId));
        return;
    }
    const existing = await tx.select().from(habitSteps).where(eq(habitSteps.habitId, habitId));
    const keepKeys = new Set(steps.map((s) => s.id));
    const toDelete = existing.filter((e) => !keepKeys.has(e.stepKey)).map((e) => e.stepKey);
    if (toDelete.length > 0) {
        await tx.delete(habitSteps).where(and(eq(habitSteps.habitId, habitId), inArray(habitSteps.stepKey, toDelete)));
    }
    if (existing.length > 0) {
        await tx
            .update(habitSteps)
            .set({ sortOrder: sql`${habitSteps.sortOrder} + 1000` })
            .where(eq(habitSteps.habitId, habitId));
    }
    await tx
        .insert(habitSteps)
        .values(
            steps.map((step, i) => ({
                habitId,
                scheduleMode: "steps" as const,
                stepKey: step.id,
                title: step.title,
                sortOrder: i,
            })),
        )
        .onConflictDoUpdate({
            target: [habitSteps.habitId, habitSteps.stepKey],
            set: { title: sql`excluded.title`, sortOrder: sql`excluded.sort_order` },
        });
}

export async function syncHabitTimes(
    tx: Tx,
    habitId: string,
    oldTimes: string[],
    nextTimes: string[] | null | undefined,
): Promise<void> {
    if (nextTimes === undefined) return;
    if (!nextTimes || nextTimes.length === 0) {
        await tx.delete(habitTimes).where(eq(habitTimes.habitId, habitId));
        return;
    }
    const removed = oldTimes.filter((t) => !nextTimes.includes(t));
    const added = nextTimes.filter((t) => !oldTimes.includes(t));
    if (removed.length === 1 && added.length === 1) {
        await tx
            .update(habitTimes)
            .set({ wallTime: added[0] })
            .where(and(eq(habitTimes.habitId, habitId), eq(habitTimes.wallTime, removed[0])));
        return;
    }
    if (removed.length > 0) {
        await tx.delete(habitTimes).where(and(eq(habitTimes.habitId, habitId), inArray(habitTimes.wallTime, removed)));
    }
    if (added.length > 0) {
        await tx
            .insert(habitTimes)
            .values(added.map((wallTime) => ({ habitId, scheduleMode: "times" as const, wallTime })))
            .onConflictDoNothing();
    }
}

export async function syncHabitWeekdayTimes(
    tx: Tx,
    habitId: string,
    scheduleMode: RoutineScheduleMode,
    targetTimes: Record<string, string | undefined> | null | undefined,
): Promise<void> {
    if (targetTimes === undefined) return;
    await tx.delete(habitWeekdayTimes).where(eq(habitWeekdayTimes.habitId, habitId));
    if (!targetTimes || scheduleMode === "times") return;
    const entries = Object.entries(targetTimes).filter(
        (entry): entry is [HabitWeekday, string] => entry[1] !== undefined,
    );
    if (entries.length === 0) return;
    await tx.insert(habitWeekdayTimes).values(
        entries.map(([weekday, val]) => ({
            habitId,
            scheduleMode,
            weekday,
            wallTime: val === "" ? null : val,
        })),
    );
}

export async function writeHabitTurnOrder(tx: Tx, habitId: string, order: string[]): Promise<void> {
    await tx.delete(habitTurnOrder).where(eq(habitTurnOrder.habitId, habitId));
    if (order.length === 0) return;
    await tx.insert(habitTurnOrder).values(order.map((userId, position) => ({ habitId, position, userId })));
}

export async function writeHabitLogChildren(
    tx: Tx,
    habitLogId: string,
    habitId: string,
    stepStatus: StepStatus | null,
    timeMarks: TimeMarks | null,
): Promise<void> {
    await tx.delete(habitLogSteps).where(eq(habitLogSteps.habitLogId, habitLogId));
    await tx.delete(habitLogTimeMarks).where(eq(habitLogTimeMarks.habitLogId, habitLogId));
    if (stepStatus) {
        const entries = Object.entries(stepStatus);
        if (entries.length > 0) {
            await tx.insert(habitLogSteps).values(
                entries.map(([stepKey, status]) => ({
                    habitLogId,
                    habitId,
                    stepKey,
                    status: status as MarkStatus,
                })),
            );
        }
    }
    if (timeMarks) {
        const entries = Object.entries(timeMarks);
        if (entries.length > 0) {
            await tx.insert(habitLogTimeMarks).values(
                entries.map(([wallTime, mark]) => ({
                    habitLogId,
                    habitId,
                    wallTime,
                    status: mark.status as MarkStatus,
                    markedAt: mark.at,
                })),
            );
        }
    }
}

export type ComputedHabitStats = {
    totalCompletions: number;
    currentStreak: number;
    longestStreak: number;
};

function statsForHabit(
    h: { id: string; recurrenceRule: string; createdAt: string; shareMode: "together" | "turns" | null },
    rawLogs: Array<{ userId: string; targetDate: string; status: string }>,
    callerId: string,
    zone: Zone,
    today: LocalDate,
): ComputedHabitStats {
    const isTurns = h.shareMode === "turns";
    const scoped = rawLogs.filter((l) => isTurns || l.userId === callerId);
    const deduped = new Map<string, { targetDate: string; status: string }>();
    for (const l of scoped) {
        if (!deduped.has(l.targetDate) || l.status === "COMPLETED") {
            deduped.set(l.targetDate, { targetDate: l.targetDate, status: l.status });
        }
    }
    const effectiveLogs = [...deduped.values()];
    if (effectiveLogs.length === 0) return { totalCompletions: 0, currentStreak: 0, longestStreak: 0 };
    const firstDay = effectiveLogs.reduce(
        (first, log) => (log.targetDate < first ? log.targetDate : first),
        dayOf(h.createdAt, zone),
    );
    const stats = recomputeStreaks(
        effectiveLogs,
        habitOccurrences(h.recurrenceRule, String(h.createdAt), firstDay, today, zone),
        today,
    );
    return {
        totalCompletions: stats.totalCompletions,
        currentStreak: stats.currentStreak,
        longestStreak: stats.longestStreak,
    };
}

export async function computeHabitStatsMap(
    tx: Tx,
    callerId: string,
    habitsList: Array<{
        id: string;
        recurrenceRule: string;
        createdAt: string;
        shareMode: "together" | "turns" | null;
        access?: "owner" | "edit" | "view";
    }>,
    zone: Zone,
    today: LocalDate,
): Promise<Map<string, ComputedHabitStats>> {
    const result = new Map<string, ComputedHabitStats>(
        habitsList.map((h) => [h.id, { totalCompletions: 0, currentStreak: 0, longestStreak: 0 }]),
    );
    const active = habitsList.filter((h) => h.access !== "view");
    if (active.length === 0) return result;

    const logs = await tx
        .select(logResultColumns)
        .from(habitLogs)
        .where(
            and(
                inArray(
                    habitLogs.habitId,
                    active.map((h) => h.id),
                ),
                inArray(habitLogs.status, ["COMPLETED", "SKIPPED"]),
            ),
        );

    const byHabit = new Map<string, typeof logs>();
    for (const l of logs) {
        const own = byHabit.get(l.habitId);
        if (own) own.push(l);
        else byHabit.set(l.habitId, [l]);
    }
    for (const h of active) result.set(h.id, statsForHabit(h, byHabit.get(h.id) ?? [], callerId, zone, today));
    return result;
}
