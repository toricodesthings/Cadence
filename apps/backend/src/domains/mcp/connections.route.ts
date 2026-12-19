import { Hono } from "hono";
import type { AppEnv } from "../../platform/types";
import { uuidParamSchema } from "@cadence/contracts/common";
import {
    approveMcpConnectSchema,
    mcpRequestParamSchema,
    mcpScopeSchema,
    type McpConnection,
} from "@cadence/contracts/connections";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { mcpConnectionScopes, mcpConnections } from "../../db/schema";
import { getDbClient } from "../../platform/db";
import { withRls } from "../../platform/rls";
import { AppError, throwIfNotFound } from "../../platform/errors";
import { apiValidator } from "../../platform/validation";
import { isZone } from "@cadence/domain/time";
import { syncUserZone } from "../../platform/user-zone";
import {
    approveConnectRequest,
    declineConnectUrl,
    liveConnectionIds,
    readConnectRequest,
    revokeConnection,
} from "./oauth";

const FRESH_MS = 10 * 60_000;

const requestParam = mcpRequestParamSchema;
const idParam = uuidParamSchema;

export const connectionRoutes = new Hono<AppEnv>()
    .post(
        "/requests/:request/approve",
        apiValidator("param", requestParam),
        apiValidator("json", approveMcpConnectSchema),
        async (c) => {
            const { request } = c.req.valid("param");
            const { scopes, timezone } = c.req.valid("json");
            if (!isZone(timezone)) throw new AppError(400, "VALIDATION_ERROR", "Unknown time zone");
            const userId = c.get("userId");
            const redirectTo = await approveConnectRequest(c.env, userId, request, [...new Set(scopes)]);
            await withRls(getDbClient(c.env), userId, (tx) => syncUserZone(tx, userId, timezone));
            return c.json({ data: { redirectTo } }, 201);
        },
    )
    .post("/requests/:request/decline", apiValidator("param", requestParam), async (c) => {
        const { request } = c.req.valid("param");
        return c.json({ data: { redirectTo: declineConnectUrl(c.env, request) } }, 200);
    })

    .get("/requests/:request", apiValidator("param", requestParam), async (c) => {
        const view = await readConnectRequest(c.env, c.req.valid("param").request);
        throwIfNotFound(view, "Connection request");
        c.header("Cache-Control", "no-store");
        return c.json({ data: view }, 200);
    })
    .get("/", async (c) => {
        const userId = c.get("userId");
        const [rows, live] = await Promise.all([
            withRls(getDbClient(c.env), userId, async (tx) => {
                const conns = await tx
                    .select()
                    .from(mcpConnections)
                    .where(and(eq(mcpConnections.userId, userId), isNull(mcpConnections.revokedAt)))
                    .orderBy(desc(mcpConnections.createdAt));
                if (conns.length === 0) return [];
                const scopeRows = await tx
                    .select()
                    .from(mcpConnectionScopes)
                    .where(
                        inArray(
                            mcpConnectionScopes.connectionId,
                            conns.map((conn) => conn.id),
                        ),
                    );
                const byConn = new Map<string, string[]>();
                for (const sr of scopeRows) {
                    const list = byConn.get(sr.connectionId) ?? [];
                    list.push(sr.scope);
                    byConn.set(sr.connectionId, list);
                }
                return conns.map((conn) => ({ ...conn, scopes: byConn.get(conn.id) ?? [] }));
            }),
            liveConnectionIds(c.env, userId),
        ]);
        const working = rows.filter(
            (row) => !live || live.has(row.id) || Date.now() - Date.parse(row.createdAt) < FRESH_MS,
        );
        const data: McpConnection[] = working.map((row) => ({
            id: row.id,
            clientName: row.clientName,
            createdAt: row.createdAt,
            lastUsedAt: row.lastUsedAt,
            scopes: row.scopes.filter((s) => mcpScopeSchema.safeParse(s).success) as McpConnection["scopes"],
            redirectHost: new URL(row.redirectUri).hostname,
        }));
        c.header("Cache-Control", "private, max-age=0, stale-while-revalidate=5");
        return c.json({ data }, 200);
    })

    .delete("/:id", apiValidator("param", idParam), async (c) => {
        const revoked = await revokeConnection(c.env, c.get("userId"), c.req.valid("param").id);
        throwIfNotFound(revoked || null, "Connection");
        return c.json({ data: { disconnected: true } }, 200);
    });
