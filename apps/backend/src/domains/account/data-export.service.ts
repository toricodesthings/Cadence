import { and, eq, getTableColumns, getTableName, inArray, is, or } from "drizzle-orm";
import { PgTable, type PgColumn } from "drizzle-orm/pg-core";
import * as schema from "../../db/schema";
import {
    aiMemories,
    dataExports,
    habitLogs,
    habits,
    inboxItems,
    mcpConnections,
    planningRecords,
    savedFocusViews,
    tags,
} from "../../db/schema";
import { getDbClient } from "../../platform/db";
import { withRls } from "../../platform/rls";
import { hashIdentifier, issuesFromError, logger } from "../../platform/log";
import { todayIn } from "@cadence/domain/time";
import { userZone } from "../../platform/user-zone";
import type { Tx } from "../../types/db";
import type { Env } from "../../types/env";

const FROM = { email: "noreply@mail.cadenceapp.cloud", name: "Cadence" };

const TIME_NOTE =
    "Days (due_on, end_on, hidden_until, target_date…) are calendar days as YYYY-MM-DD with no time zone. Moments (scheduled_start, scheduled_end, created_at, …) are ISO 8601 in UTC (…Z); a timed task's zone column is the time zone it was planned in. users.time_zone is yours.";

const MAX_BYTES = 20 * 1024 * 1024;

const SKIPPED_TABLES = new Set(["mutation_dedup"]);

const HABIT_CHILDREN = new Set(["habit_steps", "habit_times", "habit_weekday_times", "habit_turn_order"]);
const HABIT_LOG_CHILDREN = new Set(["habit_log_steps", "habit_log_time_marks"]);

type OwnedTable =
    | typeof habits
    | typeof habitLogs
    | typeof inboxItems
    | typeof aiMemories
    | typeof planningRecords
    | typeof mcpConnections
    | typeof savedFocusViews
    | typeof tags;

function parentScopeFor(tx: Tx, name: string, all: Record<string, PgColumn>, userId: string) {
    const owned = (table: OwnedTable) => tx.select({ id: table.id }).from(table).where(eq(table.userId, userId));
    if (HABIT_CHILDREN.has(name)) return inArray(all.habitId, owned(habits));
    if (HABIT_LOG_CHILDREN.has(name)) return inArray(all.habitLogId, owned(habitLogs));
    if (name === "task_tags") return inArray(all.tagId, owned(tags));
    const lookup: Record<string, [PgColumn, OwnedTable]> = {
        inbox_item_dismissed_entities: [all.inboxItemId, inboxItems],
        ai_memory_when_buckets: [all.memoryId, aiMemories],
        planning_record_feasible_buckets: [all.planningRecordId, planningRecords],
        mcp_connection_scopes: [all.connectionId, mcpConnections],
        saved_focus_view_states: [all.focusViewId, savedFocusViews],
    };
    const entry = lookup[name];
    return entry ? inArray(entry[0], owned(entry[1])) : undefined;
}

function scopeForTable(tx: Tx, name: string, all: Record<string, PgColumn>, userId: string) {
    if ("userId" in all) return eq(all.userId, userId);
    if (name === "users") return eq(all.id, userId);
    if (name === "share_invites") return eq(all.createdBy, userId);
    if ("fromUserId" in all) return or(eq(all.fromUserId, userId), eq(all.toUserId, userId));
    return parentScopeFor(tx, name, all, userId);
}

export async function buildExport(tx: Tx, identity: { userId: string; email: string }): Promise<string> {
    const { userId } = identity;
    const data: Record<string, unknown[]> = {};
    for (const table of (Object.values(schema) as unknown[]).filter((value): value is PgTable => is(value, PgTable))) {
        const name = getTableName(table);
        if (SKIPPED_TABLES.has(name)) continue;
        const all = getTableColumns(table) as Record<string, PgColumn>;
        const columns = Object.fromEntries(
            Object.entries(all).filter(
                ([, column]) => !["PgVector", "PgHalfVector"].includes(column.columnType) && !column.generated,
            ),
        );
        const scope = scopeForTable(tx, name, all, userId);
        if (!scope) throw new Error(`data export doesn't know how to scope ${name}`);
        data[name] = await tx
            .select(columns as never)
            .from(table as never)
            .where(scope);
    }
    return JSON.stringify(
        {
            readme: TIME_NOTE,
            exportedAt: new Date().toISOString(),
            account: { id: userId, email: identity.email },
            data,
        },
        null,
        2,
    );
}

export async function deliverExport(
    env: Env,
    request: { id: string; userId: string; email: string },
    requestId: string,
): Promise<void> {
    const db = getDbClient(env);
    const { userId } = request;
    let bytes: number | null = null;
    let status: "sent" | "failed" = "failed";
    try {
        const { json, day } = await withRls(db, userId, async (tx) => ({
            json: await buildExport(tx, request),
            day: todayIn(await userZone(tx, userId)),
        }));
        bytes = new TextEncoder().encode(json).byteLength;
        if (bytes > MAX_BYTES) throw new Error(`export is ${bytes} bytes, over the ${MAX_BYTES} email limit`);
        await env.EMAIL!.send({
            from: FROM,
            to: request.email,
            subject: "Your Cadence data export",
            text: "Your Cadence data is attached as a JSON file. It holds your tasks, routines, lists, tags, captures, notes, settings, assistant conversations, and what the assistant remembers and has learned from your answers. Photos you uploaded (a background, images sent to the assistant) are not included.\n\nIf you didn't ask for this, secure your Mistwood account and reply to let us know.",
            html: "<p>Your Cadence data is attached as a JSON file. It holds your tasks, routines, lists, tags, captures, notes, settings, assistant conversations, and what the assistant remembers and has learned from your answers. Photos you uploaded (a background, images sent to the assistant) are not included.</p><p>If you didn't ask for this, secure your Mistwood account and reply to let us know.</p>",
            attachments: [
                {
                    content: json,
                    filename: `cadence-export-${day}.json`,
                    type: "application/json",
                    disposition: "attachment",
                },
            ],
        });
        status = "sent";
    } catch (error) {
        logger.error("auth", "data_export_failed", {
            requestId,
            userHash: await hashIdentifier(userId),
            issues: issuesFromError(error),
        });
    }
    try {
        await withRls(db, userId, (tx) =>
            tx
                .update(dataExports)
                .set({ status, bytes, completedAt: new Date().toISOString() })
                .where(and(eq(dataExports.id, request.id), eq(dataExports.userId, userId))),
        );
    } catch (error) {
        logger.error("auth", "data_export_record_failed", {
            requestId,
            userHash: await hashIdentifier(userId),
            issues: issuesFromError(error),
        });
    }
}
