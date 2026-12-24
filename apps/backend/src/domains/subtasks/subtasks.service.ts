import { and, eq, inArray, max } from "drizzle-orm";
import { assertTaskOwnership } from "../../platform/ownership";
import { subtasks } from "../../db/schema";
import { AppError } from "../../platform/errors";
import type { Tx } from "../../types/db";

async function assertSubtasksOnTask(tx: Tx, userId: string, taskId: string, ids: string[]) {
    if (!ids.length) return;
    const found = await tx
        .select({ id: subtasks.id })
        .from(subtasks)
        .where(and(eq(subtasks.taskId, taskId), eq(subtasks.userId, userId), inArray(subtasks.id, ids)));
    if (found.length !== ids.length) throw new AppError(404, "NOT_FOUND", "Subtask not found on this task");
}

async function reorderSubtasks(tx: Tx, userId: string, taskId: string, order: string[]) {
    const current = await tx
        .select({ id: subtasks.id })
        .from(subtasks)
        .where(and(eq(subtasks.taskId, taskId), eq(subtasks.userId, userId)))
        .orderBy(subtasks.orderIndex);
    const listed = new Set(order);
    const next = [...order, ...current.map((row) => row.id).filter((id) => !listed.has(id))];
    await Promise.all(
        next.map((id, orderIndex) =>
            tx
                .update(subtasks)
                .set({ orderIndex })
                .where(and(eq(subtasks.id, id), eq(subtasks.userId, userId))),
        ),
    );
}

async function appendSubtasks(tx: Tx, userId: string, taskId: string, add: string[]) {
    const [{ last }] = await tx
        .select({ last: max(subtasks.orderIndex) })
        .from(subtasks)
        .where(and(eq(subtasks.taskId, taskId), eq(subtasks.userId, userId)));
    const start = (last ?? -1) + 1;
    const rows = await tx
        .insert(subtasks)
        .values(add.map((title, i) => ({ taskId, userId, title, orderIndex: start + i })))
        .returning({ id: subtasks.id });
    return rows.map((row) => row.id);
}

export async function editSubtasks(
    tx: Tx,
    userId: string,
    {
        taskId,
        add = [],
        update = [],
        remove = [],
        order = [],
    }: {
        taskId: string;
        add?: string[];
        update?: { subtaskId: string; title?: string; isComplete?: boolean }[];
        remove?: { subtaskId: string }[];
        order?: string[];
    },
) {
    await assertTaskOwnership(tx, userId, taskId);

    const ids = [
        ...new Set([...update.map((item) => item.subtaskId), ...remove.map((item) => item.subtaskId), ...order]),
    ];
    await assertSubtasksOnTask(tx, userId, taskId, ids);

    await Promise.all(
        update
            .filter(({ title, isComplete }) => title !== undefined || isComplete !== undefined)
            .map(({ subtaskId, ...change }) =>
                tx
                    .update(subtasks)
                    .set(change)
                    .where(and(eq(subtasks.id, subtaskId), eq(subtasks.userId, userId))),
            ),
    );
    if (remove.length) {
        await tx.delete(subtasks).where(
            and(
                eq(subtasks.userId, userId),
                inArray(
                    subtasks.id,
                    remove.map((item) => item.subtaskId),
                ),
            ),
        );
    }
    if (order.length) await reorderSubtasks(tx, userId, taskId, order);
    const added: string[] = add.length ? await appendSubtasks(tx, userId, taskId, add) : [];
    return { added, updated: update.length, removed: remove.length, ...(order.length && { reordered: order.length }) };
}
