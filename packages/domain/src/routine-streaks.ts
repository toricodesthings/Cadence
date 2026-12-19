import type {
    HabitLog,
    HabitRow,
    ResolveHabitAction,
    RoutineDayShare,
    RoutineStep,
    StepStatus,
    TimeMarks,
} from "@cadence/contracts/habit";
import type { ListMember, ListRole } from "@cadence/contracts/sharing";
import { DomainError } from "./errors";
import { applyTimeMark, habitDays, habitOccurrences, likelyOpenTime, stepDayStatus, timeMarksOn } from "./repeats";
import { turnFor, turnOrderOf } from "./routine-turns";
import { dayOf, todayIn, wallTimeOf, type Instant, type LocalDate, type Zone } from "./time";

export type ResolvedStatus = "COMPLETED" | "SKIPPED";
export const STREAK_BATCH = 60;
export type StreakScanState = { streak: number; runStarted: boolean };

export type DayMarks = {
    status: HabitLog["status"];
    stepStatus: StepStatus | null;
    timeMarks: TimeMarks | null;
};

export function projectHabitRange<
    H extends HabitRow & {
        targetTimes: Record<string, string> | null;
        steps: RoutineStep[] | null;
        times: string[] | null;
        turnOrder?: string[] | null;
        totalCompletions: number;
        currentStreak: number;
        longestStreak: number;
        access?: ListRole;
        members?: ListMember[];
        participants?: string[];
    },
>(
    {
        userHabits,
        logs,
        allTags,
        callerId,
    }: { userHabits: H[]; logs: HabitLog[]; allTags: { habitId: string; tagId: string }[]; callerId?: string },
    { start, end, timeZone: tz, today: todayStr }: { start: string; end: string; timeZone: string; today: string },
) {
    const tagsByHabit = new Map<string, string[]>();
    for (const t of allTags) {
        const arr = tagsByHabit.get(t.habitId) || [];
        arr.push(t.tagId);
        tagsByHabit.set(t.habitId, arr);
    }

    const logsByHabit = new Map<string, Map<string, HabitLog[]>>();
    for (const log of logs) {
        let byDate = logsByHabit.get(log.habitId);
        if (!byDate) {
            byDate = new Map();
            logsByHabit.set(log.habitId, byDate);
        }
        const list = byDate.get(log.targetDate) ?? [];
        list.push(log);
        byDate.set(log.targetDate, list);
    }

    return userHabits.map((habit) => {
        const access = habit.access ?? "owner";
        const isSupporter = access === "view";
        const isTurns = habit.shareMode === "turns";
        const byDate = logsByHabit.get(habit.id) ?? new Map<string, HabitLog[]>();

        const primaryLogByDate = new Map<string, HabitLog>();
        for (const [dateKey, dayLogs] of byDate) {
            if (isSupporter) {
                const completed = dayLogs.find((l) => l.status === "COMPLETED");
                if (completed) primaryLogByDate.set(dateKey, completed);
            } else if (isTurns) {
                const mine = callerId ? dayLogs.find((l) => l.userId === callerId) : dayLogs[0];
                const resolved = dayLogs.find((l) => l.status === "COMPLETED" || l.status === "SKIPPED");
                const chosen = mine ?? resolved;
                if (chosen) primaryLogByDate.set(dateKey, chosen);
            } else {
                const mine = callerId ? dayLogs.find((l) => l.userId === callerId) : dayLogs[0];
                if (mine) primaryLogByDate.set(dateKey, mine);
            }
        }

        const days = habitDays(habit, primaryLogByDate, start, end, tz, todayStr);
        const dayShares: Record<string, RoutineDayShare> = {};
        const order =
            isTurns && habit.participants
                ? turnOrderOf({ userId: habit.userId ?? "", turnOrder: habit.turnOrder ?? null }, habit.participants)
                : (habit.turnOrder ?? []);

        const logsHydrated = days.map(({ date: dateKey, log: existingLog }) => {
            const rawDayLogs = byDate.get(dateKey) ?? [];
            const others = rawDayLogs
                .filter((l) => l.status === "COMPLETED" && (!callerId || l.userId !== callerId) && l.userId)
                .map((l) => ({ userId: l.userId!, status: "COMPLETED" as const }));
            const turn = isTurns && !isSupporter && order.length > 0 ? turnFor(habit, order, dateKey, tz) : null;
            dayShares[dateKey] = { turn, others };

            if (isSupporter) {
                const completed = rawDayLogs.find((l) => l.status === "COMPLETED");
                return {
                    id: completed?.id || `virt_${dateKey}`,
                    habitId: habit.id,
                    status: (completed ? "COMPLETED" : "PENDING") as HabitLog["status"],
                    targetDate: dateKey,
                    completedAt: completed?.completedAt || null,
                    stepStatus: null,
                    timeMarks: null,
                };
            }

            return {
                id: existingLog?.id || `virt_${dateKey}`,
                habitId: habit.id,
                userId: existingLog?.userId,
                status: existingLog?.status || "PENDING",
                targetDate: dateKey,
                completedAt: existingLog?.completedAt || null,
                stepStatus: existingLog?.stepStatus ?? null,
                timeMarks: existingLog?.timeMarks ?? null,
            };
        });

        const completedInWindow = logsHydrated.filter((l) => l.status === "COMPLETED").length;
        const pendingInWindow = logsHydrated.filter((l) => l.status === "PENDING").length;
        const scheduledInWindow = logsHydrated.length;
        const adherenceInWindow = scheduledInWindow > 0 ? completedInWindow / scheduledInWindow : 0;

        const isDueToday = !isSupporter && days.some((day) => day.date === todayStr);
        const isOverdue = !isSupporter && logsHydrated.some((l) => l.status === "PENDING" && l.targetDate < todayStr);

        const { participants: _participants, ...rest } = habit;
        return {
            ...rest,
            tagIds: access === "owner" ? tagsByHabit.get(habit.id) || [] : [],
            logs: logsHydrated,
            days: dayShares,
            isDueToday,
            isOverdue,
            pendingCountInWindow: isSupporter ? 0 : pendingInWindow,
            completedCountInWindow: completedInWindow,
            scheduledCountInWindow: scheduledInWindow,
            adherenceRateInWindow: isSupporter ? 0 : Math.round(adherenceInWindow * 100) / 100,
        };
    });
}

export function recomputeStreaks(
    logs: Array<{ targetDate: string; status: string }>,
    occurrenceDates: string[],
    today: string,
): { currentStreak: number; longestStreak: number; totalCompletions: number; totalSkips: number } {
    const logByDate = new Map<string, string>();
    let totalCompletions = 0;
    let totalSkips = 0;
    for (const log of logs) {
        logByDate.set(log.targetDate, log.status);
        if (log.status === "COMPLETED") totalCompletions++;
        if (log.status === "SKIPPED") totalSkips++;
    }

    const sorted = [...occurrenceDates].sort((a, b) => b.localeCompare(a));
    let currentStreak: number | null = null;
    let longestStreak = 0;
    let streak = 0;

    for (const date of sorted) {
        const status = logByDate.get(date);
        if (status === "COMPLETED") {
            streak++;
        } else if (status !== "SKIPPED") {
            if (date >= today) continue;

            if (streak > longestStreak) longestStreak = streak;
            currentStreak ??= streak;
            streak = 0;
        }
    }
    if (streak > longestStreak) longestStreak = streak;
    currentStreak ??= streak;

    return { currentStreak, longestStreak, totalCompletions, totalSkips };
}

export function scanStreak(
    windowNewestFirst: string[],
    resolved: ReadonlyMap<string, ResolvedStatus>,
    state: StreakScanState,
    today: string,
): StreakScanState & { terminated: boolean } {
    let { streak, runStarted } = state;
    for (const date of windowNewestFirst) {
        const status = resolved.get(date);
        if (status === "SKIPPED") continue;
        if (status === "COMPLETED") {
            streak++;
            runStarted = true;
        } else if (date >= today) {
            continue;
        } else {
            return { streak, runStarted, terminated: true };
        }
    }
    return { streak, runStarted, terminated: false };
}

export async function computeCurrentStreak(
    recurrenceRule: string,
    createdAt: string,
    asOfDateStr: string,
    loadResolved: (dates: string[]) => Promise<ReadonlyMap<string, ResolvedStatus>>,
    { timeZone = "UTC", earliest }: { timeZone?: string; earliest?: string | null } = {},
): Promise<number> {
    const created = dayOf(createdAt, timeZone);
    const from = earliest && earliest < created ? earliest : created;
    const dates = habitOccurrences(recurrenceRule, String(createdAt), from, asOfDateStr, timeZone).reverse();

    let state: StreakScanState = { streak: 0, runStarted: false };
    for (let cursor = 0; cursor < dates.length; cursor += STREAK_BATCH) {
        const window = dates.slice(cursor, cursor + STREAK_BATCH);
        const result = scanStreak(window, await loadResolved(window), state, asOfDateStr);
        if (result.terminated) return result.streak;
        state = { streak: result.streak, runStarted: result.runStarted };
    }

    return state.streak;
}

export function impliedTime(
    times: string[],
    existing: { status: string; timeMarks?: TimeMarks | null } | undefined,
    targetDate: LocalDate,
    at: Instant,
    zone: Zone,
): string {
    const marks = timeMarksOn(times, existing);
    const time = likelyOpenTime(times, marks, targetDate === todayIn(zone, new Date(at)) ? wallTimeOf(at, zone) : null);
    if (time) return time;
    const open = times.filter((entry) => !marks[entry]);
    throw new DomainError(
        "VALIDATION_ERROR",
        open.length
            ? `Which time? Still open: ${open.join(", ")}. Ask the user, then send that time.`
            : "Every time is already checked off that day.",
        400,
    );
}

export function resolveHabitDay(
    habit: { steps?: RoutineStep[] | null; times?: string[] | null },
    existing: { status: string; timeMarks?: TimeMarks | null } | undefined,
    targetDate: LocalDate,
    action: Omit<ResolveHabitAction, "targetDate">,
    zone: Zone,
    nowIso: Instant,
): DayMarks {
    const stepIds = (habit.steps ?? []).map((step) => step.id);
    const times = habit.times ?? [];
    if (!times.length) {
        return stepIds.length && action.stepStatus
            ? { ...stepDayStatus(stepIds, action.stepStatus), timeMarks: null }
            : { status: action.status, stepStatus: null, timeMarks: null };
    }
    if (action.time && !times.includes(action.time))
        throw new DomainError("VALIDATION_ERROR", "This routine has no such time.", 400);
    const at = action.at ?? nowIso;
    const time =
        !action.time && action.status === "COMPLETED"
            ? impliedTime(times, existing, targetDate, at, zone)
            : action.time;
    return { ...applyTimeMark(times, existing, { time, status: action.status, at }), stepStatus: null };
}

export function normalizeRoutineTimes(body: { times?: string[] | null; targetTime?: string | null }) {
    if (!body.times) return;
    body.times = [...body.times].sort();
    if (body.times.length < 2)
        Object.assign(body, { targetTime: body.times[0] ?? body.targetTime ?? null, times: null });
}

export function assertStepsOrTimes({ steps, times }: { steps?: unknown[] | null; times?: unknown[] | null }) {
    if (steps?.length && times?.length)
        throw new DomainError("VALIDATION_ERROR", "A routine has steps or set times, not both.", 400);
}
