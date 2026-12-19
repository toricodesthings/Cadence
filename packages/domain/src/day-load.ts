import { taskMinutes } from "./task-length";
import { addDays, dayOf, type Instant, type LocalDate, type Zone } from "./time";

const UNKNOWN_EFFORT = 2;

type Level = 1 | 2 | 3;
type Weighed = {
    dueDate: LocalDate | null;
    scheduledStart: Instant | null;
    scheduledEnd: Instant | null;
    effort?: Level | null;
    isHabit?: boolean | null;
};

function weight(task: Weighed, guess: Level | null) {
    if (task.isHabit) return 1;
    const hours =
        task.scheduledStart && task.scheduledEnd
            ? Math.ceil((Date.parse(task.scheduledEnd) - Date.parse(task.scheduledStart)) / 3_600_000)
            : 0;
    return Math.max(task.effort ?? guess ?? UNKNOWN_EFFORT, Math.min(3, hours));
}

export function dayLoads<T extends Weighed>(
    tasks: T[],
    start: LocalDate,
    zone: Zone,
    days = 7,
    guessOf?: (task: T) => Level | null | undefined,
    shareOf: (task: T) => number = () => 1,
) {
    const loads = new Map<LocalDate, number>();
    for (let i = 0; i < days; i++) loads.set(addDays(start, i), 0);
    for (const task of tasks) {
        const iso = task.scheduledStart ? dayOf(task.scheduledStart, zone) : task.dueDate;
        if (iso && loads.has(iso))
            loads.set(
                iso,
                loads.get(iso)! + weight(task, guessOf?.(task) ?? null) * (task.isHabit ? 1 : shareOf(task)),
            );
    }
    return loads;
}

export function lightestDay(loads: Map<string, number>) {
    let best: string | null = null;
    for (const [iso, load] of loads) if (best === null || load < loads.get(best)!) best = iso;
    return best;
}

export type LoadBand = "free" | "light" | "steady" | "busy";

export function loadWord(load: number): LoadBand {
    return load === 0 ? "free" : load <= 2 ? "light" : load <= 5 ? "steady" : "busy";
}

type Sized = {
    dueDate: LocalDate | null;
    endDate?: LocalDate | null;
    scheduledStart: Instant | null;
    scheduledEnd: Instant | null;
    durationEstimate: number | null;
    isHabit?: boolean | null;
};

export function dayMinutes<T extends Sized>(
    tasks: readonly T[],
    guessOf: (task: T) => { state: "tentative" | "supported"; minutes: number } | null,
) {
    let minutes = 0;
    let unsized = 0;
    for (const task of tasks) {
        if (!task.isHabit && !task.scheduledStart && task.endDate && task.endDate !== task.dueDate) continue;
        const guess = guessOf(task);
        if (task.isHabit) {
            if (guess?.state === "supported") minutes += guess.minutes;
            continue;
        }
        const known =
            (task.scheduledStart && task.scheduledEnd) || task.durationEstimate || guess?.state === "supported";
        if (known) minutes += taskMinutes(task, guess);
        else unsized++;
    }
    return { minutes, unsized };
}
