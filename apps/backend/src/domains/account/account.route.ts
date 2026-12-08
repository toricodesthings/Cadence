import { Hono } from "hono";
import { and, desc, eq, gt, inArray } from "drizzle-orm";
import type { DataExport } from "@cadence/contracts/account";
import { dataExports, listMembers, projects, tasks, users } from "../../db/schema";
import { fetchMistwoodUserinfo, markAccountDeleted, markSessionRevoked, type AuthVariables } from "../../platform/auth";
import { getDbClient } from "../../platform/db";
import { AppError } from "../../platform/errors";
import { hashIdentifier, logger } from "../../platform/log";
import { withRls } from "../../platform/rls";
import { evictFromNoteCollab } from "../notes/note-collab";
import { forgetReminders } from "../push/reminder-clock";
import { evictFromPresence } from "../sharing/list-presence";
import { forgetCodeMode } from "../mcp/code-mode";
import type { Env } from "../../types/env";
import { backgroundPrefix } from "../settings/background-image";
import { revokeAllGrants } from "../mcp/oauth";
import { deliverExport } from "./data-export.service";

const EXPORT_COOLDOWN_MS = 60 * 60 * 1000;
const EXPORT_STUCK_MS = 15 * 60 * 1000;

const exportColumns = {
    id: dataExports.id,
    email: dataExports.email,
    status: dataExports.status,
    requestedAt: dataExports.requestedAt,
    completedAt: dataExports.completedAt,
};

async function deletePrefix(bucket: R2Bucket, prefix: string): Promise<void> {
    let cursor: string | undefined;
    do {
        const page = await bucket.list({ prefix, cursor });
        const keys = page.objects.map((object) => object.key);
        if (keys.length > 0) await bucket.delete(keys);
        cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
}

export async function eraseUser(env: Env, userId: string): Promise<void> {
    const userHash = await hashIdentifier(userId);
    if (env.USER_ASSETS) {
        await deletePrefix(env.USER_ASSETS, backgroundPrefix(userId));
        await deletePrefix(env.USER_ASSETS, `ai-images/${userHash}/`);
    }
    await revokeAllGrants(env, userId);
    const { ownedListIds, memberListIds, ownedTaskIds, memberTaskIds } = await withRls(
        getDbClient(env),
        userId,
        async (tx) => {
            const [owned, memberships] = await Promise.all([
                tx.select({ id: projects.id }).from(projects).where(eq(projects.userId, userId)),
                tx.select({ listId: listMembers.listId }).from(listMembers).where(eq(listMembers.userId, userId)),
            ]);
            const ownedIds = owned.map((r) => r.id);
            const memberIds = memberships.map((r) => r.listId);
            const [ownedTasks, memberTasks] = await Promise.all([
                ownedIds.length > 0
                    ? tx.select({ id: tasks.id }).from(tasks).where(inArray(tasks.projectId, ownedIds))
                    : Promise.resolve([]),
                memberIds.length > 0
                    ? tx.select({ id: tasks.id }).from(tasks).where(inArray(tasks.projectId, memberIds))
                    : Promise.resolve([]),
            ]);
            await tx.delete(users).where(eq(users.id, userId));
            return {
                ownedListIds: ownedIds,
                memberListIds: memberIds,
                ownedTaskIds: ownedTasks.map((r) => r.id),
                memberTaskIds: memberTasks.map((r) => r.id),
            };
        },
    );
    await markAccountDeleted(env, userId);
    await markSessionRevoked(env, userId);
    await Promise.all([
        ...ownedListIds.map((listId) => evictFromPresence(env, listId)),
        ...memberListIds.map((listId) => evictFromPresence(env, listId, userId)),
        evictFromNoteCollab(env, ownedTaskIds),
        evictFromNoteCollab(env, memberTaskIds, userId),
    ]);
    await forgetReminders(env, userId);
    await forgetCodeMode(env, userId);

    logger.info("auth", "account_deleted", { userHash });
}

export const accountRoutes = new Hono<{ Bindings: Env; Variables: AuthVariables }>()
    .post("/export", async (c) => {
        const userId = c.get("userId");
        if (!c.env.EMAIL) throw new AppError(503, "DATA_EXPORT_UNAVAILABLE", "Data export is not available right now");

        const authorization = c.req.header("Authorization");
        const info =
            authorization && c.env.MISTWOOD_ISSUER
                ? await fetchMistwoodUserinfo(c.env.MISTWOOD_ISSUER, authorization)
                : null;
        const email = info?.email?.trim();
        if (!email) {
            throw new AppError(400, "VALIDATION_ERROR", "Your account has no email address to send the export to");
        }

        const since = new Date(Date.now() - EXPORT_COOLDOWN_MS).toISOString();
        const request = await withRls(getDbClient(c.env), userId, async (tx) => {
            const [recent] = await tx
                .select({ id: dataExports.id })
                .from(dataExports)
                .where(
                    and(
                        eq(dataExports.userId, userId),
                        gt(dataExports.requestedAt, since),
                        inArray(dataExports.status, ["pending", "sent"]),
                    ),
                )
                .limit(1);
            if (recent)
                throw new AppError(
                    429,
                    "TOO_MANY_REQUESTS",
                    "You asked for an export in the last hour. Check your inbox, or try again later",
                );
            const [row] = await tx.insert(dataExports).values({ userId, email }).returning(exportColumns);
            return row;
        });

        c.executionCtx.waitUntil(deliverExport(c.env, { id: request.id, userId, email }, c.get("requestId")));
        return c.json({ data: request satisfies DataExport }, 202);
    })
    .get("/export", async (c) => {
        const userId = c.get("userId");
        const [latest] = await withRls(getDbClient(c.env), userId, (tx) =>
            tx
                .select(exportColumns)
                .from(dataExports)
                .where(eq(dataExports.userId, userId))
                .orderBy(desc(dataExports.requestedAt))
                .limit(1),
        );
        const stuck =
            latest?.status === "pending" && Date.now() - new Date(latest.requestedAt).getTime() > EXPORT_STUCK_MS;
        return c.json(
            {
                data: (latest && stuck
                    ? { ...latest, status: "failed" }
                    : (latest ?? null)) satisfies DataExport | null,
            },
            200,
        );
    });
