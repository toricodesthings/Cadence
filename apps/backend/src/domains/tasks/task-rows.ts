import type { EffortLevel, Task, TaskPriority, TaskRow } from "@cadence/contracts/task";
import { and, eq, inArray } from "drizzle-orm";
import { taskPersonal } from "../../db/schema";
import type { Tx } from "../../types/db";

export function toTask(
    row: TaskRow & Pick<Task, "seriesId" | "isRecurringInstance" | "occurrenceStart" | "occurrenceEnd">,
    tagIds: string[],
): Task {
    return {
        ...row,
        priority: row.priority as TaskPriority,
        effort: row.effort as EffortLevel | null,
        effortGuess: row.effortGuess as EffortLevel | null,
        effortGuessSource: row.effortGuessSource as Task["effortGuessSource"],
        tagIds,
    };
}

export async function overlayPersonalReminders<
    T extends Pick<TaskRow, "id" | "userId" | "reminderAt" | "reminderSilenced">,
>(tx: Tx, callerId: string, rows: T[]): Promise<T[]> {
    const guestIds = rows.filter((row) => row.userId !== callerId).map((row) => row.id);
    if (!guestIds.length) return rows;
    const personal = await tx
        .select({
            taskId: taskPersonal.taskId,
            reminderAt: taskPersonal.reminderAt,
            reminderSilenced: taskPersonal.reminderSilenced,
        })
        .from(taskPersonal)
        .where(and(eq(taskPersonal.userId, callerId), inArray(taskPersonal.taskId, guestIds)));
    const byTask = new Map(personal.map((p) => [p.taskId, p]));
    return rows.map((row) => {
        if (row.userId === callerId) return row;
        const own = byTask.get(row.id);
        return {
            ...row,
            reminderAt: own?.reminderAt ?? null,
            reminderSilenced: own?.reminderSilenced ?? false,
        };
    });
}
