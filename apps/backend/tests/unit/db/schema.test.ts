import { expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const SRC_DIR = join(fileURLToPath(import.meta.url), "../../../../src");

const USER_SCOPED_TABLES = [
    "users",
    "userMetrics",
    "aiMemories",
    "aiMemoryWhenBuckets",
    "aiConversations",
    "aiMessages",
    "taskSections",
    "projects",
    "tasks",
    "personalEvents",
    "tags",
    "taskTags",
    "inboxItems",
    "inboxSections",
    "inboxItemSuggestions",
    "inboxItemOverrideTags",
    "inboxItemDismissedEntities",
    "habits",
    "habitSteps",
    "habitTimes",
    "habitWeekdayTimes",
    "habitTurnOrder",
    "habitTags",
    "habitLogs",
    "habitLogSteps",
    "habitLogTimeMarks",
    "subtasks",
    "taskNotes",
    "taskMetrics",
    "usageEvents",
    "notificationState",
    "mutationDedup",
    "taskNlpMetadata",
    "savedFocusViews",
    "savedFocusViewStates",
    "savedFocusViewProjects",
    "savedFocusViewTags",
    "aiImages",
    "mcpConnections",
    "mcpConnectionScopes",
    "dataExports",
    "aiMemorySignals",
    "aiMemoryNotes",
    "aiMemoryNoteLines",
    "durationReports",
    "planningRecords",
    "planningRecordFeasibleBuckets",
    "devices",
    "listMembers",
    "eventMembers",
    "routineMembers",
    "routineCheers",
    "shareInvites",
    "taskPersonal",
];

const ALLOWED_WITHOUT_USERID: Array<{ fragment: string; reason: string }> = [
    {
        fragment: "eq(taskTags.taskId",
        reason: "task_tags has no userId column; scoped by a task verified as owned earlier in the tx",
    },
    {
        fragment: "inArray(taskTags.taskId, taskIds",
        reason: "task_tags has no userId column; every id was verified owned by updateTask earlier in the tx",
    },
    { fragment: ".where(mine)", reason: "`mine` is and(eq(devices.id), eq(devices.userId)) built in the same loop" },
    {
        fragment: ".where(suggestedToday)",
        reason: "`suggestedToday` is built from eq(planningRecords.userId, userId) in the same tx",
    },
    {
        fragment: "eq(habitLogs.id, existing.id",
        reason: "`existing` was fetched via a userId-scoped select in the same tx",
    },
    {
        fragment: "eq(habitLogs.id, otherResolved.id",
        reason: "turns clear by the owner only; RLS habit_logs_owner_delete limits it to logs of routines they own",
    },
    { fragment: "eq(habits.id, habit.id", reason: "`habit` was fetched via a userId-scoped select in the same tx" },
    {
        fragment: "eq(habitTags.habitId, id",
        reason: "`id` is verified as an owned habit (update + throwIfNotFound) before tag sync",
    },
    {
        fragment: "eq(inboxItems.id, id",
        reason: "inbox item ownership verified earlier in the same tx (process route)",
    },
    {
        fragment: "eq(listMembers.listId, access.listId",
        reason: "stopSharing runs after requireOwner on the same list, and RLS lets only the owner delete other people's rows",
    },
    {
        fragment: "eq(eventMembers.eventId, access.eventId",
        reason: "stopSharing runs after requireOwner on the same event, and RLS lets only the owner delete other people's rows",
    },
    {
        fragment: "eq(routineMembers.habitId, access.habitId",
        reason: "stopSharing runs after requireOwner on the same routine, and RLS lets only the owner delete other people's rows",
    },
    {
        fragment: "eq(taskMetrics.id, existing[0].id",
        reason: "`existing` was fetched via a userId-scoped select in the same tx",
    },
    {
        fragment: "eq(habitSteps.habitId",
        reason: "habit_steps has no userId column; parent habit ownership is verified before syncing and RLS restricts access",
    },
    {
        fragment: "eq(habitTimes.habitId",
        reason: "habit_times has no userId column; parent habit ownership is verified before syncing and RLS restricts access",
    },
    {
        fragment: "eq(habitWeekdayTimes.habitId",
        reason: "habit_weekday_times has no userId column; parent habit ownership is verified before syncing and RLS restricts access",
    },
    {
        fragment: "eq(habitTurnOrder.habitId",
        reason: "habit_turn_order has no userId column; parent habit ownership is verified before syncing and RLS restricts access",
    },
    {
        fragment: "eq(habitLogSteps.habitLogId",
        reason: "habit_log_steps has no userId column; parent habit_log ownership is verified and RLS restricts access",
    },
    {
        fragment: "eq(habitLogTimeMarks.habitLogId",
        reason: "habit_log_time_marks has no userId column; parent habit_log ownership is verified and RLS restricts access",
    },
    {
        fragment: "eq(inboxItemDismissedEntities.inboxItemId",
        reason: "inbox_item_dismissed_entities has no userId column; parent inbox item ownership is verified and RLS restricts access",
    },
    {
        fragment: "eq(aiMemoryWhenBuckets.memoryId",
        reason: "ai_memory_when_buckets has no userId column; parent memory ownership is verified and RLS restricts access",
    },
    {
        fragment: "aiMemoryWhenBuckets.memoryId",
        reason: "ai_memory_when_buckets has no userId column; ids were returned by a userId-scoped UPDATE or verified owned in the same tx",
    },
    {
        fragment: "inbox_item_id IN (SELECT id FROM inbox_items)",
        reason: "inbox_item_dismissed_entities has no userId column; RLS restricts inbox_items subquery to the caller",
    },
    {
        fragment: "eq(savedFocusViewStates.focusViewId",
        reason: "saved_focus_view_states has no userId column; parent focus view ownership is verified and RLS restricts access",
    },
    {
        fragment: "eq(planningRecordFeasibleBuckets.planningRecordId",
        reason: "planning_record_feasible_buckets has no userId column; parent planning record ownership is verified and RLS restricts access",
    },
    {
        fragment: "eq(mcpConnectionScopes.connectionId",
        reason: "mcp_connection_scopes has no userId column; parent connection ownership is verified and RLS restricts access",
    },
];

function collectSourceFiles(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) return collectSourceFiles(full);
        return entry.name.endsWith(".ts") ? [full] : [];
    });
}

function statementFrom(source: string, opIndex: number): string {
    const rest = source.slice(opIndex);
    const ends = [rest.indexOf(".returning("), rest.indexOf(";")].filter((i) => i >= 0);
    return rest.slice(0, ends.length > 0 ? Math.min(...ends) : 1500);
}

const writeOp = new RegExp(`\\.(update|delete)\\(\\s*(${USER_SCOPED_TABLES.join("|")})\\s*\\)`, "g");

function findUnscopedWrites() {
    const writes: string[] = [];
    const violations: string[] = [];
    for (const file of collectSourceFiles(SRC_DIR)) {
        const source = readFileSync(file, "utf8");
        for (const match of source.matchAll(writeOp)) {
            const [, verb, table] = match;
            const where = `src/${relative(SRC_DIR, file)}:${source.slice(0, match.index).split("\n").length}`;
            const stmt = statementFrom(source, match.index!);
            writes.push(where);
            if (/userId/.test(stmt) || ALLOWED_WITHOUT_USERID.some((a) => stmt.includes(a.fragment))) continue;
            violations.push(`${where} ${verb}(${table}) has no userId predicate:\n${stmt.trim()}`);
        }
    }
    return { writes, violations };
}

it("every UPDATE/DELETE on a user-scoped table in src/ filters by userId", () => {
    const { writes, violations } = findUnscopedWrites();

    expect(writes.length).toBeGreaterThan(50);
    expect(
        violations,
        "Add eq(<table>.userId, userId) to the WHERE clause, or — if safe by construction — add an annotated entry to ALLOWED_WITHOUT_USERID.",
    ).toEqual([]);
});
