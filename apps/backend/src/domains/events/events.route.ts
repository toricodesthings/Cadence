import { Hono, type Input } from "hono";
import type { AppContext } from "../../platform/types";
import { getDbClient } from "../../platform/db";
import { withRls } from "../../platform/rls";
import { usageEvents, users } from "../../db/schema";
import { eq } from "drizzle-orm";
import type { AppEnv } from "../../platform/types";
import { apiValidator } from "../../platform/validation";
import type { DbClient } from "../../platform/db";
import {
    trackEventSchema,
    trackBatchSchema,
    performanceBatchSchema,
    clientErrorBatchSchema,
} from "@cadence/contracts/events";
import { logger } from "../../platform/log";
import { getRequestId } from "../../platform/request-log";

async function isTrackingAllowed(
    db: DbClient,
    userId: string,
    setting: "usageDiagnostics" | "crashReports" = "usageDiagnostics",
): Promise<boolean> {
    const [user] = await withRls(db, userId, async (tx) =>
        tx.select({ settings: users.settings }).from(users).where(eq(users.id, userId)).limit(1),
    );

    if (!user?.settings) return false;
    return user.settings.privacy?.[setting] !== false;
}

async function recordUsage<P extends string, I extends Input>(
    c: AppContext<P, I>,
    events: { event: string; metadata?: Record<string, unknown> | null }[],
) {
    const userId = c.get("userId");
    const db = getDbClient(c.env);
    if (!(await isTrackingAllowed(db, userId))) {
        return c.json({ data: { tracked: false } }, 200);
    }

    c.executionCtx.waitUntil(
        withRls(db, userId, async (tx) => {
            await tx
                .insert(usageEvents)
                .values(events.map((e) => ({ userId, event: e.event, metadata: e.metadata ?? null })));
        }),
    );

    return c.json({ data: { tracked: true } }, 201);
}

async function logBatch<T extends Record<string, unknown>>(
    c: AppContext,
    setting: "usageDiagnostics" | "crashReports",
    items: T[],
    level: "error" | "info",
    event: string,
    extra: Record<string, unknown> = {},
) {
    if (!(await isTrackingAllowed(getDbClient(c.env), c.get("userId"), setting))) {
        return c.json({ data: { tracked: false } }, 200);
    }
    const requestId = getRequestId(c);
    for (const item of items)
        logger[level]("frontend", event, { ...item, origin: "frontend", schema: 1, ...extra, requestId });
    return c.json({ data: { tracked: true } }, 201);
}

export const eventRoutes = new Hono<AppEnv>()
    .post("/errors", apiValidator("json", clientErrorBatchSchema), (c) =>
        logBatch(c, "crashReports", c.req.valid("json").errors, "error", "frontend_error"),
    )
    .post("/performance", apiValidator("json", performanceBatchSchema), (c) =>
        logBatch(c, "usageDiagnostics", c.req.valid("json").samples, "info", "frontend_startup", { metric: "startup" }),
    )
    .post("/", apiValidator("json", trackEventSchema), async (c) => {
        const { event, metadata } = c.req.valid("json");
        return recordUsage(c, [{ event, metadata }]);
    })
    .post("/batch", apiValidator("json", trackBatchSchema), async (c) => {
        const { events } = c.req.valid("json");
        return recordUsage(c, events);
    });
