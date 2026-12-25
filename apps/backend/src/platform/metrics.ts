import { eq, and, or, ne, lt, isNull, sql, inArray } from "drizzle-orm";
import { type DbClient } from "./db";
import { withRls } from "./rls";
import { tasks, taskMetrics } from "../db/schema";
import { startOfDay, type LocalDate, type Zone } from "@cadence/domain/time";
import { logger } from "./log";

export async function trackReschedules(db: DbClient, userId: string, rescheduled: { taskId: string }[]) {
    if (rescheduled.length === 0) return;
    await withRls(db, userId, async (tx) => {
        const owned = await tx
            .select({ id: tasks.id })
            .from(tasks)
            .where(
                and(
                    eq(tasks.userId, userId),
                    inArray(
                        tasks.id,
                        rescheduled.map((r) => r.taskId),
                    ),
                ),
            );
        if (owned.length === 0) return;
        await tx
            .insert(taskMetrics)
            .values(
                owned.map(({ id }) => ({
                    taskId: id,
                    userId,
                    rescheduleCount: 1,
                    lastRescheduledAt: new Date().toISOString(),
                })),
            )
            .onConflictDoUpdate({
                target: taskMetrics.taskId,
                set: {
                    rescheduleCount: sql`${taskMetrics.rescheduleCount} + 1`,
                    lastRescheduledAt: sql`excluded.last_rescheduled_at`,
                },
            });
    });
}

export function overdueOn(today: LocalDate, zone: Zone) {
    return and(
        isNull(tasks.recurrenceRule),
        ne(tasks.interactionMode, "timetable"),
        or(lt(tasks.dueDate, today), and(isNull(tasks.dueDate), lt(tasks.scheduledStart, startOfDay(today, zone)))),
    )!;
}

export async function trackBatchCompletion(db: DbClient, taskIds: string[], userId: string) {
    await withRls(db, userId, async (tx) => {
        const foundTasks = await tx
            .select({ id: tasks.id, createdAt: tasks.createdAt })
            .from(tasks)
            .where(and(eq(tasks.userId, userId), inArray(tasks.id, taskIds)));

        if (foundTasks.length === 0) return;

        const now = new Date().toISOString();
        await tx
            .insert(taskMetrics)
            .values(
                foundTasks.map((t) => ({
                    taskId: t.id,
                    userId,
                    completedAt: now,
                })),
            )
            .onConflictDoUpdate({
                target: taskMetrics.taskId,
                set: { completedAt: sql`excluded.completed_at` },
            });
    });
}

const asToken = (v: unknown) => (typeof v === "string" && /^[a-z0-9_]{1,40}$/.test(v) ? v : undefined);
const screenOf = (path: unknown) => (typeof path === "string" ? asToken(path.split("/")[1] || "capture") : undefined);

export function logUsage(
    events: { event: string; metadata?: Record<string, unknown> | null }[],
    origin: "frontend" | "backend",
) {
    for (const { event, metadata: meta } of events) {
        logger.info(origin === "frontend" ? "frontend" : "http", "usage_event", {
            origin,
            action: event,
            surface: asToken(meta?.surface),
            objectType: asToken(meta?.object_type),
            inputMethod: asToken(meta?.input_method),
            outcome: asToken(meta?.outcome),
            route: screenOf(meta?.route),
        });
    }
}
