import type { Task } from "@cadence/contracts/task";
import { getTaskSeriesId, isRecurringTask, isRecurringTaskInstance } from "@cadence/domain/task-recurrence";

export function getNoteOwnerTaskId(task: Task): string {
    return getTaskSeriesId(task);
}

export function isSeriesScopedNote(task: Task): boolean {
    return isRecurringTask(task) || isRecurringTaskInstance(task);
}

export function getNoteScopeLabel(task: Task): string | null {
    if (!isSeriesScopedNote(task)) return null;
    return "Series note";
}
