import { and, desc, eq, gt, gte, isNull, lt, or, sql } from "drizzle-orm";
import { todayIn } from "@cadence/domain/time";
import { aiConversations, aiMemoryNoteLines, aiMemoryNotes, aiMessages, taskNotes, users } from "../../../db/schema";
import { getDbClient } from "../../../platform/db";
import { withRls } from "../../../platform/rls";
import { userZone } from "../../../platform/user-zone";
import { logger, hashIdentifier, issuesFromError } from "../../../platform/log";
import type { Tx } from "../../../types/db";
import type { Env } from "../../../types/env";
import { agoIso, hashNoteLines, learnFromReading, READ_CHAR_BUDGET, textOf } from "./learn";
import { memoryStateOf, updateAssistantSettings } from "./memory-mode";
import type { MemoryPage } from "@cadence/contracts/memory";

export const BACKFILL_DAYS = 90;
const BATCHES_PER_NIGHT = 4;
const LIVE_DAYS = 3;
const STUCK_NIGHTS = 3;
const DAY_MS = 24 * 60 * 60_000;
const DONE_SHOWN_DAYS = 7;

async function takeWithinBudget<T, R extends { text: string }>(
    rows: T[],
    toItem: (row: T) => Promise<R | null> | R | null,
): Promise<R[]> {
    const taken: R[] = [];
    let used = 0;
    for (const row of rows) {
        const item = await toItem(row);
        if (!item) continue;
        if (used + item.text.length > READ_CHAR_BUDGET && taken.length > 0) break;
        used += item.text.length;
        taken.push({ ...item, text: item.text.slice(0, READ_CHAR_BUDGET) });
    }
    return taken;
}

export interface Backfill {
    since: string;
    before: string;
    chats: "pending" | "done";
    notes: "pending" | "done";
    learned?: number;
    doneAt?: string;
    failedNights?: number;
}

export const newBackfill = (now: Date): Backfill => ({
    since: new Date(now.getTime() - BACKFILL_DAYS * 24 * 60 * 60_000).toISOString(),
    before: now.toISOString(),
    chats: "pending",
    notes: "pending",
});

export const isBackfilling = (backfill: Backfill | null | undefined): boolean =>
    !!backfill && (backfill.chats === "pending" || backfill.notes === "pending");

export function catchUpOf(backfill: Backfill | null | undefined, now: Date): MemoryPage["catchUp"] {
    if (!backfill) return null;
    const learned = backfill.learned ?? 0;
    if (!isBackfilling(backfill)) {
        const done = backfill.doneAt ? Date.parse(backfill.doneAt) : NaN;
        return now.getTime() - done < DONE_SHOWN_DAYS * DAY_MS
            ? { progress: 1, learned, doneAt: backfill.doneAt! }
            : null;
    }
    if (backfill.chats === "done") return { progress: 0.9, learned, doneAt: null };
    const start = Date.parse(backfill.since) + BACKFILL_DAYS * DAY_MS;
    const read = Math.min(Math.max((start - Date.parse(backfill.before)) / (BACKFILL_DAYS * DAY_MS), 0), 1);
    return { progress: 0.05 + 0.8 * read, learned, doneAt: null };
}

async function saveBackfill(tx: Tx, userId: string, backfill: Backfill): Promise<void> {
    await tx
        .update(users)
        .set({
            settings: sql`jsonb_set(${users.settings}, '{assistant,memoryBackfill}', ${JSON.stringify(backfill)}::jsonb, true)`,
        })
        .where(eq(users.id, userId));
}

async function patchBackfill(
    tx: Tx,
    userId: string,
    patch: (b: Backfill) => Partial<Backfill>,
): Promise<Backfill | null> {
    return updateAssistantSettings(tx, userId, (assistant) => {
        const current = (assistant.memoryBackfill ?? null) as Backfill | null;
        if (!current) return { result: null };
        const next = { ...current, ...patch(current) };
        return { patch: { memoryBackfill: next }, result: next };
    });
}

export async function backfillForUser(env: Env, userId: string, now: Date = new Date()): Promise<number> {
    const db = getDbClient(env);
    const userHash = await hashIdentifier(userId);
    let batches = 0;
    let learned = 0;
    let failed = false;
    let finished = false;
    try {
        for (let i = 0; i < BATCHES_PER_NIGHT; i++) {
            const step = await withRls(db, userId, async (tx) => {
                const [row] = await tx.select({ settings: users.settings }).from(users).where(eq(users.id, userId));
                const state = memoryStateOf(row?.settings);
                const backfill = (row?.settings?.assistant?.memoryBackfill ?? null) as Backfill | null;
                if (state.mode !== "full" || !isBackfilling(backfill)) return null;
                const zone = await userZone(tx, userId);
                const today = todayIn(zone, now);
                const liveFrom = agoIso(now, LIVE_DAYS * 24 * 60);

                if (backfill!.chats === "pending") {
                    const rows = await tx
                        .select({
                            id: aiMessages.id,
                            conversationId: aiMessages.conversationId,
                            parts: aiMessages.parts,
                            at: aiMessages.createdAt,
                        })
                        .from(aiMessages)
                        .innerJoin(aiConversations, eq(aiConversations.id, aiMessages.conversationId))
                        .where(
                            and(
                                eq(aiMessages.userId, userId),
                                eq(aiMessages.role, "user"),
                                gte(aiMessages.createdAt, backfill!.since),
                                lt(aiMessages.createdAt, backfill!.before),
                                state.notBefore ? gt(aiMessages.createdAt, state.notBefore) : undefined,
                                lt(aiConversations.lastMessageAt, liveFrom),
                                eq(aiConversations.learn, true),
                                or(
                                    isNull(aiConversations.memoryCursor),
                                    sql`${aiMessages.createdAt} > ${aiConversations.memoryCursor}`,
                                ),
                            ),
                        )
                        .orderBy(desc(aiMessages.createdAt))
                        .limit(300);
                    const taken = await takeWithinBudget(rows, (r) => {
                        const text = textOf(r.parts);
                        return text ? { id: r.id, conversationId: r.conversationId, text, at: r.at } : null;
                    });
                    if (taken.length === 0) {
                        await saveBackfill(tx, userId, { ...backfill!, chats: "done" });
                        return { kind: "advanced" as const };
                    }
                    const oldest = taken.at(-1)!.at;
                    return {
                        kind: "read" as const,
                        state,
                        today,
                        messages: taken.map(({ id, conversationId, text }) => ({ id, conversationId, text })),
                        source: "backfill" as const,
                        advance: async (t: Tx): Promise<boolean> => {
                            await saveBackfill(t, userId, { ...backfill!, before: oldest });
                            return true;
                        },
                    };
                }

                const notes = await tx
                    .select({ taskId: taskNotes.taskId, body: taskNotes.body })
                    .from(taskNotes)
                    .where(
                        and(
                            eq(taskNotes.userId, userId),
                            gte(taskNotes.updatedAt, backfill!.since),
                            lt(taskNotes.updatedAt, liveFrom),
                            state.notBefore ? gt(taskNotes.updatedAt, state.notBefore) : undefined,
                            gt(taskNotes.wordCount, 3),
                            sql`NOT EXISTS (SELECT 1 FROM ${aiMemoryNotes} n WHERE n.user_id = ${taskNotes.userId} AND n.task_id = ${taskNotes.taskId})`,
                        ),
                    )
                    .orderBy(desc(taskNotes.updatedAt))
                    .limit(40);
                const taken = await takeWithinBudget(notes, async (note) => {
                    const { lines, hashes } = await hashNoteLines(note.body);
                    return { taskId: note.taskId, text: lines.join("\n"), hashes };
                });
                if (taken.length === 0) {
                    await saveBackfill(tx, userId, { ...backfill!, notes: "done", doneAt: now.toISOString() });
                    finished = true;
                    return { kind: "advanced" as const };
                }
                return {
                    kind: "read" as const,
                    state,
                    today,
                    messages: taken.filter((n) => n.text).map((n) => ({ id: n.taskId, text: n.text })),
                    source: "note" as const,
                    advance: async (t: Tx): Promise<boolean> => {
                        for (const n of taken) {
                            await t.insert(aiMemoryNotes).values({ userId, taskId: n.taskId }).onConflictDoNothing();
                            const unique = [...new Set(n.hashes)];
                            if (unique.length > 0) {
                                await t
                                    .insert(aiMemoryNoteLines)
                                    .values(unique.map((lineHash) => ({ userId, taskId: n.taskId, lineHash })))
                                    .onConflictDoNothing();
                            }
                        }
                        return true;
                    },
                };
            });
            if (!step) break;
            if (step.kind === "advanced") continue;
            if (step.messages.length === 0) {
                await withRls(db, userId, (tx) => step.advance(tx));
                continue;
            }
            const result = await learnFromReading(
                env,
                userId,
                { messages: step.messages, source: step.source, conversationId: null },
                { state: step.state, today: step.today },
                step.advance,
            );
            if (result.failed) {
                failed = true;
                break;
            }
            if (result.skipped) break;
            batches++;
            learned += result.saved + result.updated;
        }
        if (batches > 0) logger.info("ai", "ai_memory_backfill", { userHash, batches, learned });
    } catch (error) {
        failed = true;
        logger.warn("ai", "memory_backfill_failed", { userHash, issues: issuesFromError(error) });
    }
    await recordNight(env, userId, userHash, { failed, finished, batches, learned });
    return batches;
}

async function recordNight(
    env: Env,
    userId: string,
    userHash: string,
    night: { failed: boolean; finished: boolean; batches: number; learned: number },
): Promise<void> {
    if (!night.failed && !night.finished && night.batches === 0) return;
    try {
        const saved = await withRls(getDbClient(env), userId, (tx) =>
            patchBackfill(tx, userId, (b) => ({
                learned: (b.learned ?? 0) + night.learned,
                failedNights: night.failed ? (b.failedNights ?? 0) + 1 : 0,
            })),
        );
        if (saved && night.finished) logger.info("ai", "ai_memory_backfill_done", { userHash, learned: saved.learned });
        if (saved && night.failed && saved.failedNights! >= STUCK_NIGHTS) {
            logger.error("ai", "memory_backfill_stuck", { userHash, failedNights: saved.failedNights });
        }
    } catch (error) {
        logger.warn("ai", "memory_backfill_failed", { userHash, issues: issuesFromError(error) });
    }
}
