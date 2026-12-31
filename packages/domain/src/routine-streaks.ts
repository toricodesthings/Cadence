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

    return userHabits.map((habit) =>
        projectHabit(habit, {
            byDate: logsByHabit.get(habit.id) ?? new Map<string, HabitLog[]>(),
            tagIds: tagsByHabit.get(habit.id) ?? [],
            callerId,
            start,
            end,
            tz,
            todayStr,
        }),
    );
}

type ProjectedHabit = HabitRow & {
    turnOrder?: string[] | null;
    access?: ListRole;
    participants?: string[];
};

interface HabitWindow {
    byDate: Map<string, HabitLog[]>;
    tagIds: string[];
    callerId: string | undefined;
    start: string;
    end: string;
    tz: string;
    todayStr: string;
}

const completedOf = (logs: HabitLog[]) => logs.find((log) => log.status === "COMPLETED");

function primaryLog(habit: ProjectedHabit, logs: HabitLog[], callerId: string | undefined): HabitLog | undefined {
    if (habit.access === "view") return completedOf(logs);
    const mine = callerId ? logs.find((log) => log.userId === callerId) : logs[0];
    if (mine || habit.shareMode !== "turns") return mine;
    return logs.find((log) => log.status === "COMPLETED" || log.status === "SKIPPED");
}

function turnOrderFor(habit: ProjectedHabit): string[] {
    const turnOrder = habit.turnOrder ?? null;
    if (habit.shareMode !== "turns" || !habit.participants) return turnOrder ?? [];
    return turnOrderOf({ userId: habit.userId ?? "", turnOrder }, habit.participants);
}

const othersWhoDid = (logs: HabitLog[], callerId: string | undefined) =>
    logs
        .filter((log) => log.status === "COMPLETED" && (!callerId || log.userId !== callerId) && log.userId)
        .map((log) => ({ userId: log.userId!, status: "COMPLETED" as const }));

const supporterLog = (habitId: string, targetDate: string, log: HabitLog | undefined) => ({
    id: log?.id || `virt_${targetDate}`,
    habitId,
    status: (log ? "COMPLETED" : "PENDING") as HabitLog["status"],
    targetDate,
    completedAt: log?.completedAt || null,
    stepStatus: null,
    timeMarks: null,
});

const pendingLog = (targetDate: string): Partial<HabitLog> & Pick<HabitLog, "id" | "status"> => ({
    id: `virt_${targetDate}`,
    status: "PENDING",
});

function memberLog(habitId: string, targetDate: string, existing: HabitLog | undefined) {
    const log = existing ?? pendingLog(targetDate);
    return {
        id: log.id,
        habitId,
        userId: log.userId,
        status: log.status,
        targetDate,
        completedAt: log.completedAt || null,
        stepStatus: log.stepStatus ?? null,
        timeMarks: log.timeMarks ?? null,
    };
}

function projectHabit<H extends ProjectedHabit>(
    habit: H,
    { byDate, tagIds, callerId, start, end, tz, todayStr }: HabitWindow,
) {
    const isSupporter = habit.access === "view";
    const primary = new Map<string, HabitLog>();
    for (const [dateKey, dayLogs] of byDate) {
        const log = primaryLog(habit, dayLogs, callerId);
        if (log) primary.set(dateKey, log);
    }

    const days = habitDays(habit, primary, start, end, tz, todayStr);
    const order = turnOrderFor(habit);
    const takesTurns = habit.shareMode === "turns" && !isSupporter && order.length > 0;
    const dayShares: Record<string, RoutineDayShare> = {};
    for (const { date } of days)
        dayShares[date] = {
            turn: takesTurns ? turnFor(habit, order, date, tz) : null,
            others: othersWhoDid(byDate.get(date) ?? [], callerId),
        };

    const logs = days.map(({ date, log }) =>
        isSupporter ? supporterLog(habit.id, date, log) : memberLog(habit.id, date, log),
    );
    const { participants: _participants, ...rest } = habit;
    return {
        ...rest,
        tagIds: (habit.access ?? "owner") === "owner" ? tagIds : [],
        logs,
        days: dayShares,
        ...windowCounts(logs, isSupporter, todayStr),
    };
}

function windowCounts(logs: Pick<HabitLog, "status" | "targetDate">[], isSupporter: boolean, today: string) {
    const completed = logs.filter((log) => log.status === "COMPLETED").length;
    const pending = logs.filter((log) => log.status === "PENDING");
    const adherence = logs.length > 0 ? completed / logs.length : 0;
    return {
        isDueToday: !isSupporter && logs.some((log) => log.targetDate === today),
        isOverdue: !isSupporter && pending.some((log) => log.targetDate < today),
        pendingCountInWindow: isSupporter ? 0 : pending.length,
        completedCountInWindow: completed,
        scheduledCountInWindow: logs.length,
        adherenceRateInWindow: isSupporter ? 0 : Math.round(adherence * 100) / 100,
    };
}

export function recomputeStreaks(
    logs: Array<{ targetDate: string; status: string }>,
    occurrenceDates: string[],
    today: string,
): { currentStreak: number; longestStreak: number; totalCompletions: number; totalSkips: number } {
    const logByDate = new Map(logs.map((log) => [log.targetDate, log.status]));
    const totalCompletions = logs.filter((log) => log.status === "COMPLETED").length;
    const totalSkips = logs.filter((log) => log.status === "SKIPPED").length;

    const runs = [0];
    for (const date of [...occurrenceDates].sort((a, b) => b.localeCompare(a))) {
        const status = logByDate.get(date);
        if (status === "COMPLETED") runs[runs.length - 1]++;
        else if (status !== "SKIPPED" && date < today) runs.push(0);
    }

    return { currentStreak: runs[0], longestStreak: Math.max(...runs), totalCompletions, totalSkips };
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

function resolveSteps(
    steps: RoutineStep[],
    { status, stepStatus }: Pick<ResolveHabitAction, "status" | "stepStatus">,
): DayMarks {
    if (!steps.length || !stepStatus) return { status, stepStatus: null, timeMarks: null };
    return {
        ...stepDayStatus(
            steps.map((step) => step.id),
            stepStatus,
        ),
        timeMarks: null,
    };
}

export function resolveHabitDay(
    habit: { steps?: RoutineStep[] | null; times?: string[] | null },
    existing: { status: string; timeMarks?: TimeMarks | null } | undefined,
    targetDate: LocalDate,
    action: Omit<ResolveHabitAction, "targetDate">,
    zone: Zone,
    nowIso: Instant,
): DayMarks {
    const times = habit.times ?? [];
    if (!times.length) return resolveSteps(habit.steps ?? [], action);
    if (action.time && !times.includes(action.time))
        throw new DomainError("VALIDATION_ERROR", "This routine has no such time.", 400);
    const at = action.at ?? nowIso;
    const implied = !action.time && action.status === "COMPLETED";
    const time = implied ? impliedTime(times, existing, targetDate, at, zone) : action.time;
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
