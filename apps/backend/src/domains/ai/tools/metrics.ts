import { tool } from "ai";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDbClient } from "../../../platform/db";
import { withRls } from "../../../platform/rls";
import { userMetrics } from "../../../db/schema";
import { computeWorkloadSignals, signalsStale } from "../../../platform/metrics";
import type { Env } from "../../../types/env";
import type { AgentContext } from "./runtime";
import { safeExecute } from "./runtime";

export const metricTools = (env: Env, userId: string, _ctx?: AgentContext) => ({
    get_user_metrics: tool({
        description:
            "The user's workload signals: currentBurnoutIndex (1–100; null = not enough history: say unknown, never guess), " +
            "rescheduleVelocity (average reschedules of tasks moved in the last 14 days), completionRatio (tasks finished in the last 14 days ÷ those plus tasks overdue now; open undated tasks don't count, so 1 = nothing overdue), " +
            "overdueCarryLoad (open tasks dated before today), habitAdherenceRate (routine due days done, last 14 days, skips left out) and " +
            "scheduleDensity (timed minutes per day over the last 7 days, classes and other repeating blocks included). Recomputed when older than a day.",
        inputSchema: z.object({}),
        execute: async () =>
            safeExecute("get_user_metrics", userId, async () => {
                const db = getDbClient(env);
                const [stored] = await withRls(db, userId, (tx) =>
                    tx
                        .select({ at: userMetrics.lastCalculatedAt })
                        .from(userMetrics)
                        .where(eq(userMetrics.userId, userId))
                        .limit(1),
                );
                if (signalsStale(stored?.at)) await computeWorkloadSignals(db, userId).catch(() => undefined);
                const result = await withRls(db, userId, async (tx) => {
                    const [row] = await tx
                        .select({
                            rescheduleVelocity: userMetrics.rescheduleVelocity,
                            currentBurnoutIndex: userMetrics.currentBurnoutIndex,
                            completionRatio: userMetrics.completionRatio,
                            overdueCarryLoad: userMetrics.overdueCarryLoad,
                            habitAdherenceRate: userMetrics.habitAdherenceRate,
                            scheduleDensity: userMetrics.scheduleDensity,
                        })
                        .from(userMetrics)
                        .where(eq(userMetrics.userId, userId))
                        .limit(1);
                    return row;
                });
                return { metrics: result ?? null };
            }),
    }),
});
