import { Hono } from "hono";
import type { AppEnv } from "../../platform/types";
import { and, desc, eq, gt, inArray, or } from "drizzle-orm";
import type { DataExport } from "@cadence/contracts/account";
import { dataExports, listMembers, projects, tasks, users } from "../../db/schema";
import { fetchMistwoodUserinfo, markAccountDeleted, markSessionRevoked } from "../../platform/auth";
import { setTimeZoneSchema } from "@cadence/contracts/account";
import { syncUserZone } from "../../platform/user-zone";
import { apiValidator } from "../../platform/validation";
import { withCallerRls } from "../../platform/rls";
import { getDbClient } from "../../platform/db";
import { withRls } from "../../platform/rls";
import { AppError } from "../../platform/errors";
import { hashIdentifier, logger } from "../../platform/log";
import { evictFromNoteCollab } from "../notes/note-collab";
import { forgetReminders } from "../push/reminder-clock";
import { evictFromPresence } from "../sharing/list-presence";
import { forgetCodeMode } from "../mcp/code-mode";
import type { Env } from "../../types/env";
import { avatarPrefix, backgroundPrefix, deletePhotos } from "../settings/user-photos";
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

export async function closeUserSockets(env: Env, userId: string): Promise<void> {
    const { listIds, taskIds } = await withRls(getDbClient(env), userId, async (tx) => {
        const shared = await tx
            .selectDistinct({ id: listMembers.listId })
            .from(listMembers)
            .innerJoin(projects, eq(projects.id, listMembers.listId))
            .where(or(eq(listMembers.userId, userId), eq(projects.userId, userId)));
        const ids = shared.map((r) => r.id);
        const rows =
            ids.length > 0 ? await tx.select({ id: tasks.id }).from(tasks).where(inArray(tasks.projectId, ids)) : [];
        return { listIds: ids, taskIds: rows.map((r) => r.id) };
    });
    await Promise.all([
        ...listIds.map((listId) => evictFromPresence(env, listId, userId)),
        evictFromNoteCollab(env, taskIds, userId),
    ]);
}

export async function eraseUser(env: Env, userId: string): Promise<void> {
    const userHash = await hashIdentifier(userId);
    if (env.USER_ASSETS) {
        await deletePhotos(env.USER_ASSETS, backgroundPrefix(userId));
        await deletePhotos(env.USER_ASSETS, avatarPrefix(userId));
        await deletePhotos(env.USER_ASSETS, `ai-images/${userHash}/`);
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

export const accountRoutes = new Hono<AppEnv>()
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
        const request = await withCallerRls(c, async (tx) => {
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
        const [latest] = await withCallerRls(c, (tx) =>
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

export const meRoutes = new Hono<AppEnv>().put("/time-zone", apiValidator("json", setTimeZoneSchema), async (c) => {
    const { timeZone } = c.req.valid("json");
    const stored = await withCallerRls(c, (tx, userId) => syncUserZone(tx, userId, timeZone));
    return c.json({ data: { timeZone: stored } });
});
