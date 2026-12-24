import { and, eq, sql } from "drizzle-orm";
import { assertTaskOwnership } from "../../platform/ownership";
import { taskNotes } from "../../db/schema";
import { AppError, assertNoConflict } from "../../platform/errors";
import type { Tx } from "../../types/db";
import { assertStorageRoom } from "../../platform/storage-ceiling";

const conflict = () => new AppError(409, "CONFLICT", "Note was modified by another client");

type NoteGuard = { expectedVersion?: number; expectedUpdatedAt?: string };

function assertNoteUnchanged(existing: typeof taskNotes.$inferSelect | undefined, guard: NoteGuard) {
    if (guard.expectedVersion !== undefined) {
        if (guard.expectedVersion !== (existing?.version ?? 0)) throw conflict();
    } else if (existing) {
        assertNoConflict(guard.expectedUpdatedAt, existing.updatedAt, "Note");
    }
}

export async function writeNote(tx: Tx, userId: string, taskId: string, body: string, guard: NoteGuard = {}) {
    await assertTaskOwnership(tx, userId, taskId);

    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`note:${userId}:${taskId}`}, 0))`);

    const [existing] = await tx
        .select()
        .from(taskNotes)
        .where(and(eq(taskNotes.taskId, taskId), eq(taskNotes.userId, userId)));

    assertNoteUnchanged(existing, guard);

    if (existing?.body === body) return existing;

    await assertStorageRoom(tx, userId, [body]);

    if (existing) {
        const [row] = await tx
            .update(taskNotes)
            .set({ body, version: existing.version + 1, updatedAt: sql`NOW()` })
            .where(
                and(
                    eq(taskNotes.id, existing.id),
                    eq(taskNotes.userId, userId),
                    eq(taskNotes.version, existing.version),
                ),
            )
            .returning();
        if (!row) throw conflict();
        return row;
    }

    const [row] = await tx.insert(taskNotes).values({ taskId, userId, body }).onConflictDoNothing().returning();
    if (!row) throw conflict();
    return row;
}
