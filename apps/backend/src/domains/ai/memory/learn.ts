import { and, asc, desc, eq, gt, lt, sql } from "drizzle-orm";
import removeMarkdown from "remove-markdown";
import { todayIn } from "@cadence/domain/time";
import { aiConversations, aiMemoryNoteLines, aiMemoryNotes, aiMessages, taskNotes } from "../../../db/schema";
import { getDbClient } from "../../../platform/db";
import { withRls } from "../../../platform/rls";
import { userZone } from "../../../platform/user-zone";
import { logger, hashIdentifier, issuesFromError } from "../../../platform/log";
import type { Env } from "../../../types/env";
import type { Tx } from "../../../types/db";
import { acceptCandidates, extractReplySchema } from "./candidates";
import { callStructured, consolidate } from "./consolidate";
import { embedTexts, getEmbeddingModelId } from "./embedding";
import { fenceMemoryState, isLearning, readMemoryState, type MemoryState } from "./memory-mode";
import {
    contentHash,
    insertFact,
    isForgotten,
    nearestFacts,
    reinforceFact,
    updateFact,
    type NearFact,
} from "./memory-store";
import extractPrompt from "../../../prompts/memory/extract.md";

export const READ_CHAR_BUDGET = 24_000;
const EXTRACT_TIMEOUT_MS = 25_000;
const MIN_LINE_CHARS = 12;
export const SAME_FACT_DISTANCE = 0.08;

export const agoIso = (now: Date, minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();

export const textOf = (parts: unknown): string =>
    (Array.isArray(parts) ? parts : [])
        .map((p) =>
            p && typeof p === "object" && (p as { type?: unknown }).type === "text"
                ? String((p as { text?: unknown }).text ?? "")
                : "",
        )
        .filter(Boolean)
        .join("\n")
        .trim();

export const linesOf = (body: string) =>
    body
        .split("\n")
        .map((raw) => removeMarkdown(raw).trim())
        .filter((line) => line.length >= MIN_LINE_CHARS);

export async function hashNoteLines(body: string): Promise<{ lines: string[]; hashes: string[] }> {
    const lines = linesOf(body);
    return { lines, hashes: await Promise.all(lines.map((l) => contentHash(l))) };
}

export function buildReading(rows: { id: string; text: string }[]): { text: string; labels: Map<string, string> } {
    const kept: { id: string; text: string }[] = [];
    let used = 0;
    for (const row of [...rows].reverse()) {
        const text = row.text.slice(0, READ_CHAR_BUDGET);
        if (used + text.length > READ_CHAR_BUDGET) break;
        used += text.length;
        kept.unshift({ id: row.id, text });
    }
    const labels = new Map<string, string>();
    const lines = kept.map((row, i) => {
        labels.set(`m${i + 1}`, row.id);
        return `[m${i + 1}] ${row.text}`;
    });
    return { text: lines.join("\n\n"), labels };
}

export interface LearnResult {
    saved: number;
    reinforced: number;
    updated: number;
    skipped: boolean;
    failed?: boolean;
    capped?: boolean;
}

export type Admit = () => Promise<boolean>;

const NONE: LearnResult = { saved: 0, reinforced: 0, updated: 0, skipped: true };

export interface Reading {
    messages: { id: string; text: string; conversationId?: string }[];
    source: "chat" | "note" | "backfill";
    conversationId: string | null;
}

interface CandidateWrite {
    candidate: ReturnType<typeof acceptCandidates>[number];
    match: string | null;
    near: NearFact[];
    embedding: Awaited<ReturnType<typeof embedTexts>>[number];
    model: string;
    today: string;
    reading: Reading;
    conversationByMessage: Map<string, string>;
}

async function applyCandidate(
    tx: Tx,
    userId: string,
    write: CandidateWrite,
): Promise<"saved" | "reinforced" | "updated" | null> {
    const { candidate, match, near, embedding, model, today } = write;
    if (match && near.find((n) => n.id === match)!.distance <= SAME_FACT_DISTANCE) {
        await reinforceFact(tx, userId, match, today);
        return "reinforced";
    }
    if (match) {
        const ok = await updateFact(tx, userId, match, {
            content: candidate.content,
            ...(candidate.value && { value: candidate.value }),
            embedding,
            embeddingModel: model,
            today,
            validThrough: candidate.validThrough,
        });
        return ok ? "updated" : null;
    }
    return saveCandidate(tx, userId, write);
}

async function saveCandidate(tx: Tx, userId: string, write: CandidateWrite): Promise<"saved" | null> {
    const { candidate, embedding, model, today, reading, conversationByMessage } = write;
    if (await isForgotten(tx, userId, embedding, model, candidate.kind)) return null;
    const saved = await insertFact(tx, userId, {
        kind: candidate.kind,
        content: candidate.content,
        value: candidate.value,
        embedding,
        embeddingModel: model,
        saidOn: today,
        validThrough: candidate.validThrough,
        source: reading.source,
        confidence: reading.source === "chat" ? "stated" : "observed",
        conversationId:
            (candidate.messageId ? conversationByMessage.get(candidate.messageId) : undefined) ??
            reading.conversationId,
        messageId: candidate.messageId,
    });
    return saved?.created ? "saved" : null;
}

export async function learnFromReading(
    env: Env,
    userId: string,
    reading: Reading,
    ctx: { state: MemoryState; today: string; admit?: Admit },
    advance: (tx: Tx) => Promise<boolean>,
): Promise<LearnResult> {
    const db = getDbClient(env);
    const userHash = await hashIdentifier(userId);
    const { state, today } = ctx;
    try {
        if (ctx.admit && !(await ctx.admit())) return { ...NONE, capped: true };
        const labelled = buildReading(reading.messages);
        const conversationByMessage = new Map(
            reading.messages.flatMap((m) => (m.conversationId ? [[m.id, m.conversationId] as const] : [])),
        );
        const reply = await extract(env, userHash, today, labelled.text);
        const candidates = acceptCandidates(reply, labelled.labels);
        const facts = candidates;

        const model = getEmbeddingModelId(env);
        const vectors =
            facts.length > 0
                ? await embedTexts(
                      env,
                      facts.map((c) => c.content),
                      { userHash },
                  )
                : [];
        const near = await withRls(db, userId, (tx) =>
            Promise.all(
                facts.map((c, i) =>
                    vectors[i] ? nearestFacts(tx, userId, vectors[i]!, model, c.kind) : Promise.resolve<NearFact[]>([]),
                ),
            ),
        );
        const matches = await consolidate(
            env,
            userHash,
            facts.map((c, i) => ({ content: c.content, near: near[i] })),
        );

        const result: LearnResult = { saved: 0, reinforced: 0, updated: 0, skipped: false };
        await withRls(db, userId, async (tx) => {
            const current = await fenceMemoryState(tx, userId);
            if (current.epoch !== state.epoch || !isLearning(current.mode)) return;
            if (!(await advance(tx))) return;
            for (const [i, candidate] of facts.entries()) {
                const outcome = await applyCandidate(tx, userId, {
                    candidate,
                    match: matches[i],
                    near: near[i],
                    embedding: vectors[i],
                    model,
                    today,
                    reading,
                    conversationByMessage,
                });
                if (outcome) result[outcome]++;
            }
        });
        logger.info("ai", "ai_memory_learned", {
            userHash,
            source: reading.source,
            candidates: candidates.length,
            ...result,
        });
        return result;
    } catch (error) {
        logger.warn("ai", "memory_learn_failed", { userHash, issues: issuesFromError(error) });
        return { ...NONE, failed: true };
    }
}

export async function learnFromConversation(
    env: Env,
    userId: string,
    conversationId: string,
    now: Date = new Date(),
    admit?: Admit,
): Promise<LearnResult> {
    const db = getDbClient(env);
    try {
        const read = await withRls(db, userId, async (tx) => {
            const state = await readMemoryState(tx, userId);
            const [conversation] = await tx
                .select({
                    lastMessageAt: sql<string | null>`to_json(${aiConversations.lastMessageAt}) #>> '{}'`,
                    learn: aiConversations.learn,
                    memoryCursor: aiConversations.memoryCursor,
                })
                .from(aiConversations)
                .where(and(eq(aiConversations.id, conversationId), eq(aiConversations.userId, userId)));
            if (!conversation?.lastMessageAt) return null;
            const cursor = conversation.memoryCursor;
            const learn = isLearning(state.mode) && conversation.learn;
            const rows = learn
                ? await tx
                      .select({ id: aiMessages.id, parts: aiMessages.parts })
                      .from(aiMessages)
                      .where(
                          and(
                              eq(aiMessages.conversationId, conversationId),
                              eq(aiMessages.userId, userId),
                              eq(aiMessages.role, "user"),
                              cursor || state.notBefore
                                  ? gt(
                                        aiMessages.createdAt,
                                        sql`GREATEST(${cursor}::timestamptz, ${state.notBefore}::timestamptz)`,
                                    )
                                  : undefined,
                          ),
                      )
                      .orderBy(asc(aiMessages.orderIndex))
                : [];
            const zone = await userZone(tx, userId);
            return { state, cursor, upTo: conversation.lastMessageAt, learn, rows, zone };
        });
        if (!read) return NONE;
        const advance = async (tx: Tx) => {
            const moved = await tx
                .update(aiConversations)
                .set({ memoryCursor: read.upTo })
                .where(
                    and(
                        eq(aiConversations.id, conversationId),
                        eq(aiConversations.userId, userId),
                        sql`${aiConversations.memoryCursor} IS NOT DISTINCT FROM ${read.cursor}::timestamptz`,
                    ),
                )
                .returning({ id: aiConversations.id });
            return moved.length > 0;
        };

        const messages = read.rows.map((r) => ({ id: r.id, text: textOf(r.parts) })).filter((m) => m.text);
        if (!read.learn || messages.length === 0) {
            await withRls(db, userId, (tx) => advance(tx));
            return NONE;
        }
        return learnFromReading(
            env,
            userId,
            { messages, source: "chat", conversationId },
            { state: read.state, today: todayIn(read.zone, now), admit },
            advance,
        );
    } catch (error) {
        logger.warn("ai", "memory_learn_failed", {
            userHash: await hashIdentifier(userId),
            issues: issuesFromError(error),
        });
        return NONE;
    }
}

export async function pendingNotes(
    tx: Tx,
    userId: string,
    now: Date,
    idleMinutes: number,
    withinDays: number,
    limit: number,
    notBefore: string | null = null,
): Promise<string[]> {
    const rows = await tx
        .select({ taskId: taskNotes.taskId })
        .from(taskNotes)
        .where(
            and(
                eq(taskNotes.userId, userId),
                lt(taskNotes.updatedAt, agoIso(now, idleMinutes)),
                gt(taskNotes.updatedAt, agoIso(now, withinDays * 24 * 60)),
                notBefore ? gt(taskNotes.updatedAt, notBefore) : undefined,
                gt(taskNotes.wordCount, 3),
                sql`NOT EXISTS (SELECT 1 FROM ${aiMemoryNotes} n WHERE n.user_id = ${taskNotes.userId} AND n.task_id = ${taskNotes.taskId} AND n.read_at >= ${taskNotes.updatedAt})`,
            ),
        )
        .orderBy(desc(taskNotes.updatedAt))
        .limit(limit);
    return rows.map((r) => r.taskId);
}

export async function learnFromNote(
    env: Env,
    userId: string,
    taskId: string,
    now: Date = new Date(),
    admit?: Admit,
): Promise<LearnResult | null> {
    const db = getDbClient(env);
    const read = await withRls(db, userId, async (tx) => {
        const state = await readMemoryState(tx, userId);
        if (state.mode !== "full") return null;
        const [note] = await tx
            .select({ body: taskNotes.body })
            .from(taskNotes)
            .where(and(eq(taskNotes.userId, userId), eq(taskNotes.taskId, taskId)));
        const [[seen], lineRows] = await Promise.all([
            tx
                .select({ readAt: sql<string>`to_json(${aiMemoryNotes.readAt}) #>> '{}'` })
                .from(aiMemoryNotes)
                .where(and(eq(aiMemoryNotes.userId, userId), eq(aiMemoryNotes.taskId, taskId))),
            tx
                .select({ lineHash: aiMemoryNoteLines.lineHash })
                .from(aiMemoryNoteLines)
                .where(and(eq(aiMemoryNoteLines.userId, userId), eq(aiMemoryNoteLines.taskId, taskId))),
        ]);
        return {
            state,
            body: note?.body ?? "",
            seen: new Set(lineRows.map((r) => r.lineHash)),
            readAt: seen?.readAt ?? null,
            zone: await userZone(tx, userId),
        };
    });
    if (!read) return null;

    const { lines, hashes } = await hashNoteLines(read.body);
    const fresh = lines.filter((_, i) => !read.seen.has(hashes[i]));
    const advance = async (tx: Tx) => {
        const unique = [...new Set(hashes)];
        const moved = await tx
            .insert(aiMemoryNotes)
            .values({ userId, taskId })
            .onConflictDoUpdate({
                target: [aiMemoryNotes.userId, aiMemoryNotes.taskId],
                set: { readAt: sql`now()` },
                setWhere: read.readAt ? sql`${aiMemoryNotes.readAt} = ${read.readAt}::timestamptz` : sql`false`,
            })
            .returning({ taskId: aiMemoryNotes.taskId });
        if (moved.length === 0) return false;
        await tx
            .delete(aiMemoryNoteLines)
            .where(and(eq(aiMemoryNoteLines.userId, userId), eq(aiMemoryNoteLines.taskId, taskId)));
        if (unique.length > 0) {
            await tx
                .insert(aiMemoryNoteLines)
                .values(unique.map((lineHash) => ({ userId, taskId, lineHash })))
                .onConflictDoNothing();
        }
        return true;
    };

    if (fresh.length === 0) {
        await withRls(db, userId, (tx) => advance(tx));
        return null;
    }
    return learnFromReading(
        env,
        userId,
        {
            messages: [{ id: taskId, text: fresh.join("\n").slice(0, READ_CHAR_BUDGET) }],
            source: "note",
            conversationId: null,
        },
        { state: read.state, today: todayIn(read.zone, now), admit },
        advance,
    );
}

export const extract = (env: Env, userHash: string, today: string, reading: string): Promise<unknown> =>
    callStructured(env, {
        userHash,
        event: "ai_memory_extract",
        instructions: extractPrompt.trimEnd(),
        prompt: `Today is ${today}.\n\n${reading}`,
        schema: extractReplySchema,
        maxOutputTokens: 1_200,
        timeoutMs: EXTRACT_TIMEOUT_MS,
        tolerateNoObject: true,
    });
