import { imageRefs } from "../domains/ai/persistence/conversation-repo";
import { eq, and, lt, sql, inArray, isNull, or, notExists } from "drizzle-orm";
import { getDbClient, type DbClient } from "../platform/db";
import { withRls } from "../platform/rls";
import { aiConversations, mutationDedup, aiImages, usageEvents } from "../db/schema";
import { nightlyForUser } from "../domains/ai/memory/nightly";
import { sendMemoryMessages } from "../domains/ai/memory/queue";
import { aiImageKey, deleteImageObjects, IMAGE_RETENTION_DAYS, ORPHAN_HOURS } from "../domains/ai/images/chat-images";
import { logger, hashIdentifier, issuesFromError } from "../platform/log";
import { runMemoryJob } from "../domains/ai/memory/memory-job";
import type { Env } from "../types/env";
import type { Tx } from "../types/db";

async function cronUserIds(db: DbClient, now: Date): Promise<string[]> {
    const rows = await db
        .select({ id: sql<string>`u.id` })
        .from(sql`cron_user_ids(${now.toISOString()}::timestamptz, NULL::int) AS u(id)`);
    return rows.map((row) => row.id);
}

async function forEachUser(db: DbClient, userIds: string[], fn: (tx: Tx, userId: string) => Promise<number>) {
    let total = 0;
    for (const userId of userIds) total += await withRls(db, userId, (tx) => fn(tx, userId));
    return total;
}

async function pruneOlderThan(
    env: Env,
    table: typeof mutationDedup | typeof usageEvents,
    days: number,
    now: Date,
    userIds?: string[],
) {
    const db = getDbClient(env);
    const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
    return forEachUser(db, userIds ?? (await cronUserIds(db, now)), async (tx, userId) => {
        const deleted = await tx
            .delete(table)
            .where(and(eq(table.userId, userId), lt(table.createdAt, cutoff)))
            .returning({ id: table.id });
        return deleted.length;
    });
}

export function pruneStaleMutations(env: Env, now: Date = new Date(), userIds?: string[]) {
    return pruneOlderThan(env, mutationDedup, 7, now, userIds);
}

// shortcut: nothing writes usage_events any more, drop the table and this prune 90 days after release
export const USAGE_EVENT_RETENTION_DAYS = 90;

export function pruneUsageEvents(env: Env, now: Date = new Date(), userIds?: string[]) {
    return pruneOlderThan(env, usageEvents, USAGE_EVENT_RETENTION_DAYS, now, userIds);
}

export async function runMemoryNightly(env: Env, now: Date = new Date(), preloadedUserIds?: string[]) {
    const db = getDbClient(env);
    const userIds = preloadedUserIds ?? (await cronUserIds(db, now));
    if (env.MEMORY_QUEUE) {
        for (let i = 0; i * NIGHTLY_CHUNK < userIds.length; i++) {
            const chunk = userIds
                .slice(i * NIGHTLY_CHUNK, (i + 1) * NIGHTLY_CHUNK)
                .map((userId) => ({ kind: "nightly" as const, userId, at: now.toISOString() }));
            await sendMemoryMessages(env, chunk, Math.min(i * 60, 43_200) || undefined);
        }
        return undefined;
    }
    let changed = 0;
    const started = Date.now();
    const order = [...userIds].sort(() => Math.random() - 0.5);
    for (const [i, userId] of order.entries()) {
        if (Date.now() - started > NIGHTLY_BUDGET_MS) {
            logger.warn("cron", "memory_nightly_budget", { skipped: order.length - i });
            break;
        }
        const result = await nightlyForUser(env, userId, now);
        changed += result ? result.expired + result.decayed + result.merged + result.activity : 0;
    }
    return changed;
}

const NIGHTLY_CHUNK = 25;
const NIGHTLY_BUDGET_MS = 8 * 60_000;

export async function pruneAiImages(env: Env, now: Date = new Date(), userIds?: string[]) {
    const bucket = env.USER_ASSETS;
    if (!bucket) return 0;
    const db = getDbClient(env);
    const orphanCutoff = new Date(now.getTime() - ORPHAN_HOURS * 60 * 60 * 1000).toISOString();
    const idleCutoff = new Date(now.getTime() - IMAGE_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();

    return forEachUser(db, userIds ?? (await cronUserIds(db, now)), async (tx, userId) => {
        const rows = await imageRefs(tx).where(
            and(
                eq(aiImages.userId, userId),
                or(
                    and(isNull(aiImages.sentAt), lt(aiImages.createdAt, orphanCutoff)),
                    lt(aiImages.lastUsedAt, idleCutoff),
                ),
            ),
        );
        if (rows.length > 0) {
            const userKey = await hashIdentifier(userId);
            await deleteImageObjects(
                bucket,
                rows.map((row) => aiImageKey(userKey, row.id, row.mediaType)),
            );
            await tx.delete(aiImages).where(
                and(
                    eq(aiImages.userId, userId),
                    inArray(
                        aiImages.id,
                        rows.map((row) => row.id),
                    ),
                ),
            );
        }
        const draftCutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
        await tx.delete(aiConversations).where(
            and(
                eq(aiConversations.userId, userId),
                eq(aiConversations.isDraft, true),
                lt(aiConversations.createdAt, draftCutoff),
                notExists(
                    tx
                        .select({ one: sql`1` })
                        .from(aiImages)
                        .where(eq(aiImages.conversationId, aiConversations.id)),
                ),
            ),
        );
        return rows.length;
    });
}

const DAILY_HOUR_UTC = 6;

export async function runHourlyCron(env: Env, now: Date = new Date()) {
    if (now.getUTCHours() !== DAILY_HOUR_UTC) return;
    const userIds = await cronUserIds(getDbClient(env), now);
    const [mutations, memories, backstop, images, usage] = await Promise.allSettled([
        pruneStaleMutations(env, now, userIds),
        runMemoryNightly(env, now, userIds),
        runMemoryJob(env, now),
        pruneAiImages(env, now, userIds),
        pruneUsageEvents(env, now, userIds),
    ]);
    const ok = <T>(result: PromiseSettledResult<T>) => (result.status === "fulfilled" ? result.value : undefined);
    const failed = Object.entries({ mutations, memories, backstop, images, usage }).filter(
        ([, r]) => r.status === "rejected",
    );
    for (const [job, result] of failed) {
        logger.error("cron", "cron_job_failed", {
            job,
            issues: issuesFromError((result as PromiseRejectedResult).reason),
        });
    }
    logger.info("cron", "cron_summary", {
        prunedMutations: ok(mutations),
        memoryNightlyChanges: ok(memories),
        prunedImages: ok(images),
        prunedUsageEvents: ok(usage),
        failed: failed.length,
    });
}
