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
    const loadOf = (task: T) => weight(task, guessOf?.(task) ?? null) * (task.isHabit ? 1 : shareOf(task));
    for (const task of tasks) {
        const iso = task.scheduledStart ? dayOf(task.scheduledStart, zone) : task.dueDate;
        const load = iso ? loads.get(iso) : undefined;
        if (iso && load !== undefined) loads.set(iso, load + loadOf(task));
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

type SizeGuess = { state: "tentative" | "supported"; minutes: number } | null;

const spansDays = (task: Sized) => !task.scheduledStart && !!task.endDate && task.endDate !== task.dueDate;

function sizeOf(task: Sized, guess: SizeGuess): number | null {
    const supported = guess?.state === "supported";
    if (task.isHabit) return supported ? guess.minutes : 0;
    if (spansDays(task)) return 0;
    const sized = (task.scheduledStart && task.scheduledEnd) || task.durationEstimate || supported;
    return sized ? taskMinutes(task, guess) : null;
}

export function dayMinutes<T extends Sized>(tasks: readonly T[], guessOf: (task: T) => SizeGuess) {
    let minutes = 0;
    let unsized = 0;
    for (const task of tasks) {
        const size = sizeOf(task, guessOf(task));
        if (size === null) unsized++;
        else minutes += size;
    }
    return { minutes, unsized };
}
