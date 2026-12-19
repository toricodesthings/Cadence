import { Hono } from "hono";
import type { AppContext, AppEnv } from "../../../platform/types";
import { z } from "zod";
import { eq } from "drizzle-orm";
import {
    clearMemoryQuerySchema,
    routineDurationKeySchema,
    routineDurationQuerySchema,
    routineDurationSchema,
    durationAskSchema,
    durationReportSchema,
    durationShownSchema,
    durationTaskSchema,
    memoryPageQuerySchema,
    setMemoryModeSchema,
    type MemoryPage,
} from "@cadence/contracts/memory";
import { uuidParamSchema } from "@cadence/contracts/common";
import { planningOfferOutcomeSchema } from "@cadence/contracts/planning";
import { aiMemories, aiMemorySignals, durationReports, planningRecords, users } from "../../../db/schema";
import { getDbClient } from "../../../platform/db";
import { withRls } from "../../../platform/rls";
import { withinDailyBudget } from "../../../platform/daily-budget";
import { AppError, throwIfNotFound } from "../../../platform/errors";
import { hashIdentifier } from "../../../platform/log";
import { apiValidator } from "../../../platform/validation";
import type { Tx } from "../../../types/db";
import type { Env } from "../../../types/env";
import { isLearning, memoryStateOf, updateAssistantSettings } from "./memory-mode";
import { catchUpOf, newBackfill, type Backfill } from "./backfill";
import {
    askDuration,
    deleteReport,
    deleteRoutineReport,
    durationEvidence,
    getReport,
    getRoutineReport,
    reportDuration,
    reportRoutine,
    spendDuration,
} from "./duration";
import { planningEvidence, planningOffers, recordOfferOutcome } from "./planning.service";
import { UNDO_WINDOW_MINUTES, deleteFact, forgetFact, listFacts, listForgotten, restoreFact } from "./memory-store";
import { scheduleScrub } from "./queue";

const MAX_REPORTS_PER_DAY = 200;

const undoQuerySchema = z.object({
    undo: z
        .enum(["true", "false"])
        .optional()
        .transform((v) => v === "true"),
});

async function readPage(tx: Tx, userId: string, cursor?: string): Promise<MemoryPage> {
    const [row] = await tx.select({ settings: users.settings }).from(users).where(eq(users.id, userId)).limit(1);
    const state = memoryStateOf(row?.settings);
    const choiceAt = row?.settings?.assistant?.memoryChoiceAt ?? null;
    const { facts, nextCursor } = await listFacts(tx, userId, cursor);
    return {
        mode: state.stored,
        choiceAt,
        inactive: !isLearning(state.mode),
        catchUp:
            state.mode === "full"
                ? catchUpOf(row?.settings?.assistant?.memoryBackfill as Backfill | null | undefined, new Date())
                : null,
        facts,
        nextCursor,
        forgotten: cursor ? [] : await listForgotten(tx, userId),
    };
}

function writeMode(
    tx: Tx,
    userId: string,
    mode: "off" | "basic" | "full" | null,
    chosen: boolean,
    extra: Record<string, unknown> = {},
) {
    const now = new Date();
    return updateAssistantSettings(tx, userId, (assistant, before) => ({
        patch: {
            memoryMode: mode ?? before.stored,
            ...(chosen && { memoryChoiceAt: now.toISOString() }),
            memoryEpoch: before.epoch + 1,
            memoryBackfill:
                (mode ?? before.mode) === "full"
                    ? before.mode === "full"
                        ? ((assistant.memoryBackfill as Backfill | null | undefined) ?? null)
                        : newBackfill(now)
                    : null,
            ...extra,
        },
        result: before,
    }));
}

async function withinReportBudget(env: Env, userId: string) {
    if (
        !(await withinDailyBudget(
            env,
            "duration-report",
            await hashIdentifier(userId),
            MAX_REPORTS_PER_DAY,
            new Date(),
            { failOpen: true },
        ))
    ) {
        throw new AppError(429, "TOO_MANY_REQUESTS", "Too many answers today");
    }
}

const run = <T>(c: AppContext, fn: (tx: Tx, userId: string) => Promise<T>) => {
    const userId = c.get("userId");
    return withRls(getDbClient(c.env), userId, (tx) => fn(tx, userId));
};

const CLEAR_TABLES = [aiMemories, aiMemorySignals, durationReports, planningRecords] as const;

export const memoryRoutes = new Hono<AppEnv>()
    .get("/", apiValidator("query", memoryPageQuerySchema), async (c) =>
        c.json({ data: await run(c, (tx, userId) => readPage(tx, userId, c.req.valid("query").cursor)) }),
    )
    .post("/mode", apiValidator("json", setMemoryModeSchema), async (c) =>
        c.json({
            data: await run(c, async (tx, userId) => {
                await writeMode(tx, userId, c.req.valid("json").mode, true);
                return readPage(tx, userId);
            }),
        }),
    )
    .post("/duration", apiValidator("json", durationReportSchema), async (c) => {
        await withinReportBudget(c.env, c.get("userId"));
        return c.json({ data: await run(c, (tx, userId) => reportDuration(tx, userId, c.req.valid("json"))) });
    })
    .post("/duration/routine", apiValidator("json", routineDurationSchema), async (c) => {
        await withinReportBudget(c.env, c.get("userId"));
        return c.json({ data: await run(c, (tx, userId) => reportRoutine(tx, userId, c.req.valid("json"))) });
    })
    .post("/planning/offer", apiValidator("json", planningOfferOutcomeSchema), async (c) => {
        await run(c, (tx, userId) => recordOfferOutcome(tx, userId, c.req.valid("json")));
        return c.json({ data: { ok: true } });
    })
    .post("/duration/ask", apiValidator("json", durationAskSchema), async (c) => {
        const asked = await run(c, (tx, userId) => askDuration(tx, userId, c.req.valid("json").taskId));
        return c.json({ data: asked ? { ask: true as const, ...asked } : { ask: false as const } });
    })
    .post("/duration/shown", apiValidator("json", durationShownSchema), async (c) => {
        await run(c, (tx, userId) => spendDuration(tx, userId, c.req.valid("json").token));
        return c.json({ data: { ok: true } });
    })
    .get("/duration/routine", apiValidator("query", routineDurationQuerySchema), async (c) =>
        c.json({ data: await run(c, (tx, userId) => getRoutineReport(tx, userId, c.req.valid("query"))) }),
    )
    .get("/duration", apiValidator("query", durationTaskSchema), async (c) => {
        const { taskId, completedAt } = c.req.valid("query");
        return c.json({ data: await run(c, (tx, userId) => getReport(tx, userId, taskId, completedAt)) });
    })
    .get("/planning/offers", async (c) => c.json({ data: await run(c, (tx, userId) => planningOffers(tx, userId)) }))
    .get("/planning-evidence", async (c) =>
        c.json({ data: await run(c, (tx, userId) => planningEvidence(tx, userId)) }),
    )
    .get("/duration-evidence", async (c) =>
        c.json({ data: await run(c, (tx, userId) => durationEvidence(tx, userId)) }),
    )
    .delete("/duration/routine", apiValidator("json", routineDurationKeySchema), async (c) => {
        await run(c, (tx, userId) => deleteRoutineReport(tx, userId, c.req.valid("json")));
        return c.json({ data: { ok: true } });
    })
    .delete("/duration", apiValidator("json", durationTaskSchema), async (c) => {
        const { taskId, completedAt } = c.req.valid("json");
        await run(c, (tx, userId) => deleteReport(tx, userId, taskId, completedAt));
        return c.json({ data: { ok: true } });
    })
    .delete("/", apiValidator("query", clearMemoryQuerySchema), async (c) => {
        const { turnOff } = c.req.valid("query");
        const page = await run(c, async (tx, userId) => {
            await writeMode(tx, userId, turnOff ? "off" : null, false, {
                memoryLearningNotBefore: new Date().toISOString(),
            });
            for (const table of CLEAR_TABLES) await tx.delete(table).where(eq(table.userId, userId));
            return readPage(tx, userId);
        });
        return c.json({ data: page });
    })
    .delete("/:id", apiValidator("param", uuidParamSchema), apiValidator("query", undoQuerySchema), async (c) => {
        const { id } = c.req.valid("param");
        const { undo } = c.req.valid("query");
        await run(c, async (tx, userId) => {
            const done = undo ? await deleteFact(tx, userId, id) : !!(await forgetFact(tx, userId, id));
            throwIfNotFound(done || null, "Memory");
        });
        if (!undo) c.executionCtx.waitUntil(scheduleScrub(c.env, c.get("userId"), UNDO_WINDOW_MINUTES));
        return c.json({ data: { id } });
    })
    .post("/:id/restore", apiValidator("param", uuidParamSchema), async (c) => {
        const fact = await run(c, (tx, userId) => restoreFact(tx, userId, c.req.valid("param").id));
        throwIfNotFound(fact, "Memory");
        return c.json({ data: fact });
    });
