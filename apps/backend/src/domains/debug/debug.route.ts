import { Hono } from "hono";
import type { AppContext, AppEnv } from "../../platform/types";
import { withCallerRls } from "../../platform/rls";
import { AppError } from "../../platform/errors";
import { isAdminUser } from "../../platform/auth";
import { seed } from "./scenarios";
import {
    aiConversations,
    aiImages,
    aiMemories,
    aiMemorySignals,
    aiMessages,
    habitLogs,
    habitTags,
    habits,
    inboxItems,
    inboxSections,
    mutationDedup,
    personalEvents,
    projects,
    savedFocusViews,
    subtasks,
    tags,
    taskMetrics,
    taskNlpMetadata,
    taskNotes,
    taskSections,
    tasks,
    usageEvents,
    userMetrics,
} from "../../db/schema";
import { eq } from "drizzle-orm";
import type { Tx } from "../../types/db";

const USER_TABLES = [
    savedFocusViews,
    usageEvents,
    mutationDedup,
    personalEvents,
    aiImages,
    aiMessages,
    aiMemories,
    aiMemorySignals,
    aiConversations,
    userMetrics,
    taskNlpMetadata,
    taskNotes,
    taskMetrics,
    subtasks,
    tasks,
    taskSections,
    habitTags,
    habitLogs,
    habits,
    inboxItems,
    inboxSections,
    tags,
    projects,
] as const;

function requireAdmin(c: AppContext) {
    const userId = c.get("userId");
    if (!isAdminUser(c.env, { userId })) throw new AppError(403, "FORBIDDEN", "Admin access required");
    return { userId };
}

async function clearUserData(tx: Tx, userId: string) {
    for (const table of USER_TABLES) await tx.delete(table).where(eq(table.userId, userId));
}

export const debugRoutes = new Hono<AppEnv>()
    .post("/clear", async (c) => {
        requireAdmin(c);
        await withCallerRls(c, (tx, userId) => clearUserData(tx, userId));
        return c.json({ data: { message: "Cleared all user data except the user profile." } });
    })
    .post("/seed", async (c) => {
        requireAdmin(c);
        try {
            await withCallerRls(c, async (tx, userId) => {
                await clearUserData(tx, userId);
                await seed(tx, userId);
            });
        } catch (err: unknown) {
            const cause = err instanceof Error && err.cause ? err.cause : null;
            const detail = cause instanceof Error ? cause.message : cause && JSON.stringify(cause);
            throw new AppError(
                500,
                "SEED_FAILED",
                `Seed failed: ${err instanceof Error ? err.message : String(err)}${detail ? ` — cause: ${detail}` : ""}`,
            );
        }
        return c.json({ data: { message: "Seeded workspace with the Active Power User scenario." } });
    })
    .get("/capabilities", async (c) => {
        const { userId } = requireAdmin(c);
        return c.json({ data: { canUseDeveloperTools: true, userId, email: null } });
    });
