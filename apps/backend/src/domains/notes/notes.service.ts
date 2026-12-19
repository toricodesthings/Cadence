import removeMarkdown from "remove-markdown";
import { and, eq, sql } from "drizzle-orm";
import { assertTaskOwnership } from "../../platform/ownership";
import { taskNotes } from "../../db/schema";
import { AppError, assertNoConflict } from "../../platform/errors";
import type { Tx } from "../../types/db";
import { countHeadings, countWords } from "@cadence/domain/notes";
import { assertStorageRoom } from "../../platform/storage-ceiling";

export function generateExcerpt(body: string, maxLength = 120): string {
    const plain = removeMarkdown(body).replace(/\s+/g, " ").trim();
    if (plain.length <= maxLength) return plain;
    const cut = plain.lastIndexOf(" ", maxLength);
    return plain.slice(0, cut > 0 ? cut : maxLength) + "…";
}

const conflict = () => new AppError(409, "CONFLICT", "Note was modified by another client");

export async function writeNote(
    tx: Tx,
    userId: string,
    taskId: string,
    body: string,
    guard: { expectedVersion?: number; expectedUpdatedAt?: string } = {},
) {
    await assertTaskOwnership(tx, userId, taskId);

    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`note:${userId}:${taskId}`}, 0))`);

    const [existing] = await tx
        .select()
        .from(taskNotes)
        .where(and(eq(taskNotes.taskId, taskId), eq(taskNotes.userId, userId)));

    if (guard.expectedVersion !== undefined) {
        if (guard.expectedVersion !== (existing?.version ?? 0)) throw conflict();
    } else if (existing) {
        assertNoConflict(guard.expectedUpdatedAt, existing.updatedAt, "Note");
    }

    if (existing?.body === body) return existing;

    await assertStorageRoom(tx, userId, [body]);
    const analysis = { excerpt: generateExcerpt(body), wordCount: countWords(body), headingCount: countHeadings(body) };

    if (existing) {
        const [row] = await tx
            .update(taskNotes)
            .set({ body, ...analysis, version: existing.version + 1, updatedAt: sql`NOW()` })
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

    const [row] = await tx
        .insert(taskNotes)
        .values({ taskId, userId, body, ...analysis })
        .onConflictDoNothing()
        .returning();
    if (!row) throw conflict();
    return row;
}
