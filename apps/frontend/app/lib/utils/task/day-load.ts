import type { Task } from "@cadence/contracts/task";
import { dayLoads as dayLoadsInZone, dayMinutes, lightestDay, loadWord, type LoadBand } from "@cadence/domain/day-load";
import { type LocalDate } from "@cadence/domain/time";
import { getUserZone } from "../user-zone";

export { dayMinutes, lightestDay, loadWord, type LoadBand };

type Level = 1 | 2 | 3;
type Weighed = Pick<Task, "dueDate" | "scheduledStart" | "scheduledEnd" | "effort" | "isHabit">;

export function dayLoads<T extends Weighed>(
    tasks: T[],
    start: LocalDate,
    days = 7,
    guessOf?: (task: T) => Level | null | undefined,
    shareOf: (task: T) => number = () => 1,
) {
    return dayLoadsInZone(tasks, start, getUserZone(), days, guessOf, shareOf);
}

export function formatDayMinutes(minutes: number) {
    const m = minutes < 60 ? minutes : Math.round(minutes / 15) * 15;
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
}
