import {
    pgTable,
    uuid,
    text,
    boolean,
    real,
    doublePrecision,
    date,
    integer,
    smallint,
    numeric,
    pgEnum,
    jsonb,
    index,
    uniqueIndex,
    unique,
    primaryKey,
    foreignKey,
    check,
    pgPolicy,
} from "drizzle-orm/pg-core";
import { userSettingsSchema, type UserSettings } from "@cadence/contracts/settings";
import { relations, sql } from "drizzle-orm";
import {
    id,
    createdAt,
    updatedAt,
    nowTimestamp,
    timestamptz,
    rlsUserId,
    ownerAccess,
    linkedUrlCheck,
    memberTablePolicies,
    sharedRowPolicies,
    memberView,
    memberEdit,
    memberEventView,
    memberEventEdit,
    memberRoutineView,
    memberRoutineEdit,
} from "./columns";

export { userSettingsSchema as UserSettingsSchema, type UserSettings };

export const taskStateEnum = pgEnum("task_state", ["ACTIVE", "WAITING", "COMPLETE", "ARCHIVED"]);
export const taskInteractionModeEnum = pgEnum("task_interaction_mode", ["task", "timetable"]);
export const memoryKindEnum = pgEnum("memory_kind", [
    "preference",
    "quirk",
    "life",
    "constraint",
    "pattern",
    "duration",
    "assist",
]);
export const memorySourceEnum = pgEnum("memory_source", ["explicit", "chat", "note", "activity", "backfill"]);
export const memoryConfidenceEnum = pgEnum("memory_confidence", ["stated", "observed", "inferred"]);
export const memoryStatusEnum = pgEnum("memory_status", ["active", "forgotten"]);
export const memorySignalKindEnum = pgEnum("memory_signal_kind", ["reschedule", "complete", "routine"]);
export const derivedSignalKindEnum = pgEnum("derived_signal_kind", ["reschedule", "complete", "routine", "slot"]);
export const habitStatusEnum = pgEnum("habit_status", ["COMPLETED", "SKIPPED", "PENDING"]);
export const routineScheduleModeEnum = pgEnum("routine_schedule_mode", ["simple", "steps", "times"]);
export const weekdayCodeEnum = pgEnum("weekday_code", ["MO", "TU", "WE", "TH", "FR", "SA", "SU"]);
export const routineMarkStatusEnum = pgEnum("routine_mark_status", ["COMPLETED", "SKIPPED"]);
export const timeOfDayEnum = pgEnum("time_of_day", ["early", "morning", "afternoon", "evening", "late"]);
export const mcpScopeEnum = pgEnum("mcp_scope", ["cadence:read", "cadence:capture", "cadence:write"]);
export const focusDueWindowEnum = pgEnum("focus_due_window", ["overdue", "today", "this_week", "this_month"]);
export const focusSortModeEnum = pgEnum("focus_sort_mode", ["smart", "priority", "manual"]);
export const deviceKindEnum = pgEnum("device_kind", ["phone", "computer", "desktop-app"]);
export const aiStreamStatusEnum = pgEnum("ai_stream_status", ["complete", "failed", "aborted"]);
export const planningKindEnum = pgEnum("planning_kind", ["slot", "steps", "later"]);
export const planningOutcomeEnum = pgEnum("planning_outcome", ["chosen", "declined"]);
export const dataExportStatusEnum = pgEnum("data_export_status", ["pending", "sent", "failed"]);
export const assistAvoidKindEnum = pgEnum("assist_avoid_kind", ["steps", "later"]);
export const captureKindEnum = pgEnum("capture_kind", ["task", "thought", "reference", "unknown"]);
export const captureStatusEnum = pgEnum("capture_status", ["clarifying", "placed", "kept", "discarded"]);
export const analysisStatusEnum = pgEnum("analysis_status", ["pending", "parsed", "reviewed", "applied", "dismissed"]);
export const confidenceTierEnum = pgEnum("confidence_tier", ["high", "medium", "low"]);
export const sourceSurfaceEnum = pgEnum("source_surface", [
    "inline_add",
    "quick_add",
    "holding_capture",
    "holding_clarify",
    "clarify_sheet",
    "task_edit_title",
    "task_edit_note",
    "focus_view_composer",
    "inbox_card",
    "inbox",
]);
export const shareRoleEnum = pgEnum("share_role", ["view", "edit"]);
export const routineShareModeEnum = pgEnum("routine_share_mode", ["together", "turns"]);
export const focusViewSourceEnum = pgEnum("focus_view_source", ["preset", "composed", "manual"]);

export const aiMessageRoleEnum = pgEnum("ai_message_role", ["user", "assistant", "system"]);
export const aiMessageStatusEnum = pgEnum("ai_message_status", ["streaming", "complete", "failed", "aborted"]);

export const users = pgTable(
    "users",
    {
        id: uuid("id").primaryKey(),
        settings: jsonb("settings")
            .$type<UserSettings>()
            .default({
                tasks: {
                    defaultDueDate: null,
                    hideTrash: false,
                    hideCompleted: false,
                    quickAdd: {
                        preset: "planner",
                        style: "label",
                        actions: ["date", "priority", "project"],
                    },
                },
                dateTime: { weekStart: "Sunday", timezone: "device", timeDisplay: "12h" },
                calendar: {
                    clutter: {
                        showAllDay: true,
                        showTimedTasks: true,
                        showHabitAnchors: true,
                    },
                    holidays: {
                        enabled: true,
                    },
                },
                notifications: {
                    email: true,
                    browser: false,
                    taskReminders: true,
                    habitReminders: true,
                    dueDateAlerts: true,
                },
                shortcuts: {},
            })
            .notNull(),
        timeZone: text("time_zone").default("UTC").notNull(),
        image: text("image"),
        createdAt: createdAt(),
    },
    () => ownerAccess("users", sql`(id = ${rlsUserId})`),
).enableRLS();

export const ownerId = () =>
    uuid("user_id")
        .references(() => users.id, { onDelete: "cascade" })
        .notNull();

export const createdBy = () =>
    uuid("created_by")
        .references(() => users.id, { onDelete: "set null" })
        .default(sql`(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid`);

export const updatedBy = () => uuid("updated_by").references(() => users.id, { onDelete: "set null" });

export const userMetrics = pgTable(
    "user_metrics",
    {
        id: id(),
        userId: ownerId(),
        rescheduleVelocity: real("reschedule_velocity").default(0).notNull(),
        currentBurnoutIndex: integer("current_burnout_index"),
        completionRatio: real("completion_ratio").default(0).notNull(),
        overdueCarryLoad: integer("overdue_carry_load").default(0).notNull(),
        habitAdherenceRate: real("habit_adherence_rate").default(0).notNull(),
        scheduleDensity: real("schedule_density").default(0).notNull(),
        lastCalculatedAt: nowTimestamp("last_calculated_at"),
    },
    (table) => ({
        userIdIdx: uniqueIndex("user_metrics_user_id_unique").on(table.userId),
        ...ownerAccess("user_metrics"),
    }),
).enableRLS();

const memberOwned = sql`(project_id IN ${memberEdit} AND user_id = (SELECT p.user_id FROM projects p WHERE p.id = project_id))`;

const sameOwnerAs = (name: string, owner: ReturnType<typeof sql>) => ({
    [`${name}SameOwnerInsert`]: pgPolicy(`${name}_same_owner_insert`, {
        as: "restrictive",
        for: "insert",
        withCheck: owner,
    }),
    [`${name}SameOwnerUpdate`]: pgPolicy(`${name}_same_owner_update`, {
        as: "restrictive",
        for: "update",
        using: sql`true`,
        withCheck: owner,
    }),
});
const sameOwnerAsList = sql`(project_id IS NULL OR user_id = (SELECT p.user_id FROM projects p WHERE p.id = project_id))`;
const sameOwnerAsTask = sql`(user_id = (SELECT t.user_id FROM tasks t WHERE t.id = task_id))`;

const listChildPolicies = (name: string) => ({
    ...ownerAccess(name),
    ...sameOwnerAs(name, sameOwnerAsList),
    memberRead: pgPolicy(`${name}_member_read`, {
        as: "permissive",
        for: "select",
        using: sql`project_id IN ${memberView}`,
    }),
    memberInsert: pgPolicy(`${name}_member_insert`, {
        as: "permissive",
        for: "insert",
        withCheck: memberOwned,
    }),
    memberUpdate: pgPolicy(`${name}_member_update`, {
        as: "permissive",
        for: "update",
        using: sql`project_id IN ${memberEdit}`,
        withCheck: memberOwned,
    }),
});

export const taskSections = pgTable(
    "task_sections",
    {
        id: id(),
        userId: ownerId(),
        projectId: uuid("project_id"),
        name: text("name").notNull(),
        orderIndex: doublePrecision("order_index").notNull(),
        createdBy: createdBy(),
        createdAt: createdAt(),
    },
    (table) => ({
        idUserUnique: unique("task_sections_id_user_unique").on(table.id, table.userId),
        idProjectUserUnique: unique("task_sections_id_project_user_unique").on(table.id, table.projectId, table.userId),
        projectUserFk: foreignKey({
            name: "task_sections_project_user_fk",
            columns: [table.projectId, table.userId],
            foreignColumns: [projects.id, projects.userId],
        })
            .onUpdate("cascade")
            .onDelete("cascade"),
        userIdIdx: index("task_sections_user_id_idx").on(table.userId),
        projectIdIdx: index("task_sections_project_id_idx").on(table.projectId),
        ...listChildPolicies("task_sections"),
    }),
).enableRLS();

export const projects = pgTable(
    "projects",
    {
        id: id(),
        userId: ownerId(),
        name: text("name").notNull(),
        colorAccent: text("color_accent").default("luminous-amber"),
        emoji: text("emoji"),
        createdAt: createdAt(),
    },
    (table) => ({
        idUserUnique: unique("projects_id_user_unique").on(table.id, table.userId),
        userIdIdx: index("projects_user_id_idx").on(table.userId),
        ...ownerAccess("projects"),
        memberRead: pgPolicy("projects_member_read", {
            as: "permissive",
            for: "select",
            using: sql`id IN ${memberView}`,
        }),
    }),
).enableRLS();

export const listMembers = pgTable(
    "list_members",
    {
        listId: uuid("list_id")
            .references(() => projects.id, { onDelete: "cascade" })
            .notNull(),
        userId: uuid("user_id")
            .references(() => users.id, { onDelete: "cascade" })
            .notNull(),
        role: shareRoleEnum("role").default("view").notNull(),
        invitedBy: uuid("invited_by").references(() => users.id, { onDelete: "set null" }),
        joinedAt: createdAt(),
    },
    (table) => ({
        pk: primaryKey({ columns: [table.listId, table.userId] }),
        userIdIdx: index("list_members_user_id_idx").on(table.userId),
        ...memberTablePolicies("list_members", "list_id", "projects", memberView),
    }),
).enableRLS();

export const personalEvents = pgTable(
    "personal_events",
    {
        id: id(),
        userId: ownerId(),
        label: text("label").notNull(),
        monthDay: text("month_day").notNull(),
        emoji: text("emoji"),
        notify: boolean("notify").notNull().default(true),
        startedOn: date("started_on", { mode: "string" }),
        color: text("color"),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (table) => ({
        userIdIdx: index("personal_events_user_id_idx").on(table.userId),
        labelLen: check("personal_events_label_len", sql`char_length(${table.label}) BETWEEN 1 AND 80`),
        monthDayFormat: check(
            "personal_events_month_day",
            sql`${table.monthDay} ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' AND ((substring(${table.monthDay}, 1, 2) IN ('01','03','05','07','08','10','12')) OR (substring(${table.monthDay}, 1, 2) IN ('04','06','09','11') AND substring(${table.monthDay}, 4, 2)::int <= 30) OR (substring(${table.monthDay}, 1, 2) = '02' AND substring(${table.monthDay}, 4, 2)::int <= 29))`,
        ),
        emojiLen: check("personal_events_emoji_len", sql`${table.emoji} IS NULL OR char_length(${table.emoji}) <= 4`),
        ...sharedRowPolicies("personal_events", memberEventView, memberEventEdit),
    }),
).enableRLS();

export const eventMembers = pgTable(
    "event_members",
    {
        eventId: uuid("event_id")
            .references(() => personalEvents.id, { onDelete: "cascade" })
            .notNull(),
        userId: uuid("user_id")
            .references(() => users.id, { onDelete: "cascade" })
            .notNull(),
        role: shareRoleEnum("role").default("edit").notNull(),
        invitedBy: uuid("invited_by").references(() => users.id, { onDelete: "set null" }),
        notify: boolean("notify").default(true).notNull(),
        joinedAt: nowTimestamp("joined_at"),
    },
    (table) => ({
        pk: primaryKey({ columns: [table.eventId, table.userId] }),
        userIdIdx: index("event_members_user_id_idx").on(table.userId),
        ...memberTablePolicies("event_members", "event_id", "personal_events", memberEventView),
    }),
).enableRLS();

export const shareInvites = pgTable(
    "share_invites",
    {
        id: id(),
        tokenHash: text("token_hash").notNull().unique(),
        role: shareRoleEnum("role").default("view").notNull(),
        listId: uuid("list_id").references(() => projects.id, { onDelete: "cascade" }),
        eventId: uuid("event_id").references(() => personalEvents.id, { onDelete: "cascade" }),
        routineId: uuid("routine_id").references(() => habits.id, { onDelete: "cascade" }),
        createdBy: uuid("created_by")
            .references(() => users.id, { onDelete: "cascade" })
            .notNull(),
        expiresAt: timestamptz("expires_at").notNull(),
        createdAt: createdAt(),
    },
    (table) => ({
        listIdIdx: index("share_invites_list_id_idx").on(table.listId),
        eventIdIdx: index("share_invites_event_id_idx").on(table.eventId),
        routineIdIdx: index("share_invites_routine_id_idx").on(table.routineId),
        oneTarget: check("share_invites_one_target", sql`num_nonnulls(list_id, event_id, routine_id) = 1`),
        expiresCheck: check("share_invites_expires_check", sql`expires_at > created_at`),
        ownerAccess: pgPolicy("share_invites_owner_access", {
            as: "permissive",
            for: "all",
            using: sql`(list_id IN (SELECT id FROM projects WHERE user_id = ${rlsUserId}) OR event_id IN (SELECT id FROM personal_events WHERE user_id = ${rlsUserId}) OR routine_id IN (SELECT id FROM habits WHERE user_id = ${rlsUserId}))`,
            withCheck: sql`(created_by = ${rlsUserId} AND (list_id IN (SELECT id FROM projects WHERE user_id = ${rlsUserId}) OR event_id IN (SELECT id FROM personal_events WHERE user_id = ${rlsUserId}) OR routine_id IN (SELECT id FROM habits WHERE user_id = ${rlsUserId})))`,
        }),
    }),
).enableRLS();

export const tasks = pgTable(
    "tasks",
    {
        origin: text("origin", { enum: ["thought"] }),
        id: id(),
        userId: ownerId(),
        projectId: uuid("project_id"),
        sectionId: uuid("section_id"),

        title: text("title").notNull(),
        state: taskStateEnum("state").default("ACTIVE").notNull(),

        orderIndex: doublePrecision("order_index").notNull(),

        dueDate: date("due_on", { mode: "string" }),
        endDate: date("end_on", { mode: "string" }),
        scheduledStart: timestamptz("scheduled_start"),
        scheduledEnd: timestamptz("scheduled_end"),
        zone: text("zone"),
        durationEstimate: integer("duration_estimate"),

        priority: integer("priority").default(0).notNull(),

        isPinned: boolean("is_pinned").default(false).notNull(),

        reminderAt: timestamptz("reminder_at"),
        reminderSilenced: boolean("reminder_silenced").default(false).notNull(),

        recurrenceRule: text("recurrence_rule"),
        interactionMode: taskInteractionModeEnum("interaction_mode").default("task").notNull(),

        waitingOn: text("waiting_on"),
        waitingReminder: timestamptz("waiting_reminder"),
        effort: integer("effort"),
        effortOrigin: text("effort_origin"),
        effortChosenAt: timestamptz("effort_chosen_at"),
        effortGuess: integer("effort_guess"),
        effortGuessSource: text("effort_guess_source"),
        notBefore: date("hidden_until", { mode: "string" }),
        linkedAppId: text("linked_app_id"),
        linkedUrl: text("linked_url"),
        completedAt: timestamptz("completed_at"),

        takenBy: uuid("taken_by").references(() => users.id, { onDelete: "set null" }),

        createdBy: createdBy(),
        updatedBy: updatedBy(),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (table) => ({
        idUserUnique: unique("tasks_id_user_unique").on(table.id, table.userId),
        projectUserFk: foreignKey({
            name: "tasks_project_user_fk",
            columns: [table.projectId, table.userId],
            foreignColumns: [projects.id, projects.userId],
        })
            .onUpdate("cascade")
            .onDelete("set null"),
        sectionUserFk: foreignKey({
            name: "tasks_section_user_fk",
            columns: [table.sectionId, table.userId],
            foreignColumns: [taskSections.id, taskSections.userId],
        })
            .onUpdate("cascade")
            .onDelete("set null"),
        sectionProjectUserFk: foreignKey({
            name: "tasks_section_project_user_fk",
            columns: [table.sectionId, table.projectId, table.userId],
            foreignColumns: [taskSections.id, taskSections.projectId, taskSections.userId],
        })
            .onUpdate("cascade")
            .onDelete("set null"),
        userListIdx: index("tasks_user_list_idx").on(
            table.userId,
            table.state,
            table.isPinned.desc().nullsFirst(),
            table.orderIndex,
        ),
        userUpdatedIdx: index("tasks_user_updated_idx").on(table.userId, table.state, table.updatedAt, table.id),
        userDueIdx: index("tasks_user_due_idx").on(table.userId, table.dueDate),
        userStartIdx: index("tasks_user_start_idx").on(table.userId, table.scheduledStart),
        userSeriesIdx: index("tasks_user_series_idx")
            .on(table.userId)
            .where(sql`${table.recurrenceRule} IS NOT NULL`),
        overdueIdx: index("tasks_overdue_idx")
            .on(table.dueDate)
            .where(sql`${table.state} = 'ACTIVE'`),
        projectIdIdx: index("tasks_project_id_idx").on(table.projectId),
        sectionIdIdx: index("tasks_section_id_idx").on(table.sectionId),
        linkedUrlCheck: linkedUrlCheck("tasks"),
        completedAtCheck: check("tasks_completed_at_check", sql`(state = 'COMPLETE') = (completed_at IS NOT NULL)`),
        scheduledOrderCheck: check(
            "tasks_scheduled_order_check",
            sql`scheduled_end IS NULL OR scheduled_end >= scheduled_start`,
        ),
        priorityCheck: check("tasks_priority_check", sql`priority BETWEEN 0 AND 4`),
        durationEstimateCheck: check(
            "tasks_duration_estimate_check",
            sql`duration_estimate IS NULL OR duration_estimate BETWEEN 1 AND 10080`,
        ),
        takenRequiresProjectCheck: check(
            "tasks_taken_requires_project_check",
            sql`taken_by IS NULL OR project_id IS NOT NULL`,
        ),
        waitingReminderCheck: check(
            "tasks_waiting_reminder_check",
            sql`waiting_reminder IS NULL OR waiting_on IS NOT NULL`,
        ),
        effortCheck: check("tasks_effort_check", sql`effort IS NULL OR effort BETWEEN 1 AND 3`),
        effortOriginCheck: check(
            "tasks_effort_origin_check",
            sql`effort_origin IS NULL OR (effort IS NOT NULL AND effort_origin IN ('manual', 'accepted'))`,
        ),
        effortChosenAtCheck: check(
            "tasks_effort_chosen_at_check",
            sql`(effort_origin IS NULL) = (effort_chosen_at IS NULL)`,
        ),
        effortGuessCheck: check("tasks_effort_guess_check", sql`effort_guess IS NULL OR effort_guess BETWEEN 1 AND 3`),
        effortGuessSourceCheck: check(
            "tasks_effort_guess_source_check",
            sql`effort_guess_source IS NULL OR effort_guess_source IN ('model', 'dismissed')`,
        ),
        effortGuessPairCheck: check(
            "tasks_effort_guess_pair_check",
            sql`(effort_guess IS NULL AND (effort_guess_source IS NULL OR effort_guess_source = 'dismissed')) OR (effort_guess IS NOT NULL AND effort_guess_source = 'model')`,
        ),
        userEffortIdx: index("tasks_user_effort_idx")
            .on(table.userId, table.effortChosenAt.desc())
            .where(sql`${table.effortOrigin} IS NOT NULL`),
        timedHasZoneCheck: check("tasks_timed_zone_check", sql`scheduled_start IS NULL OR zone IS NOT NULL`),
        noEndWithoutStartCheck: check(
            "tasks_end_needs_start_check",
            sql`scheduled_start IS NOT NULL OR scheduled_end IS NULL`,
        ),
        endOnCheck: check("tasks_end_on_check", sql`end_on IS NULL OR (due_on IS NOT NULL AND end_on >= due_on)`),
        timedNoEndOnCheck: check("tasks_timed_end_on_check", sql`scheduled_start IS NULL OR end_on IS NULL`),
        ...listChildPolicies("tasks"),
    }),
).enableRLS();

export const taskPersonal = pgTable(
    "task_personal",
    {
        taskId: uuid("task_id")
            .references(() => tasks.id, { onDelete: "cascade" })
            .notNull(),
        userId: ownerId(),
        reminderAt: timestamptz("reminder_at"),
        reminderSilenced: boolean("reminder_silenced").default(false).notNull(),
        createdAt: createdAt(),
    },
    (table) => ({
        pk: primaryKey({ columns: [table.taskId, table.userId] }),
        userIdIdx: index("task_personal_user_id_idx").on(table.userId),
        rlsPolicy: pgPolicy("task_personal_access", {
            as: "permissive",
            for: "all",
            using: sql`(user_id = ${rlsUserId} AND task_id IN (SELECT id FROM tasks))`,
            withCheck: sql`(user_id = ${rlsUserId} AND task_id IN (SELECT id FROM tasks))`,
        }),
    }),
).enableRLS();

export const tags = pgTable(
    "tags",
    {
        id: id(),
        userId: ownerId(),
        name: text("name").notNull(),
        color: text("color").default("default"),
        sortOrder: doublePrecision("sort_order").notNull().default(0),
        createdAt: createdAt(),
    },
    (table) => ({
        idUserUnique: unique("tags_id_user_unique").on(table.id, table.userId),
        userNameUnique: uniqueIndex("tags_user_name_unique").on(table.userId, sql`lower(${table.name})`),
        ...ownerAccess("tags"),
    }),
).enableRLS();

export const taskTags = pgTable(
    "task_tags",
    {
        id: id(),
        taskId: uuid("task_id")
            .references(() => tasks.id, { onDelete: "cascade" })
            .notNull(),
        tagId: uuid("tag_id")
            .references(() => tags.id, { onDelete: "cascade" })
            .notNull(),
    },
    (table) => ({
        uniquePair: uniqueIndex("task_tags_unique_pair").on(table.taskId, table.tagId),
        tagIdIdx: index("task_tags_tag_id_idx").on(table.tagId),
        rlsPolicy: pgPolicy("task_tags_owner_access", {
            as: "permissive",
            for: "all",
            using: sql`(EXISTS (SELECT 1 FROM tasks WHERE tasks.id = task_tags.task_id AND tasks.user_id = ${rlsUserId}) AND tag_id IN (SELECT id FROM tags WHERE user_id = ${rlsUserId}))`,
            withCheck: sql`(EXISTS (SELECT 1 FROM tasks WHERE tasks.id = task_tags.task_id AND tasks.user_id = ${rlsUserId}) AND tag_id IN (SELECT id FROM tags WHERE user_id = ${rlsUserId}))`,
        }),
        memberAccess: pgPolicy("task_tags_member_access", {
            as: "permissive",
            for: "all",
            using: sql`(tag_id IN (SELECT id FROM tags WHERE user_id = ${rlsUserId}) AND task_id IN (SELECT id FROM tasks))`,
            withCheck: sql`(tag_id IN (SELECT id FROM tags WHERE user_id = ${rlsUserId}) AND task_id IN (SELECT id FROM tasks))`,
        }),
    }),
).enableRLS();

export const tasksRelations = relations(tasks, ({ many }) => ({
    tags: many(taskTags),
}));

export const taskTagsRelations = relations(taskTags, ({ one }) => ({
    task: one(tasks, {
        fields: [taskTags.taskId],
        references: [tasks.id],
    }),
    tag: one(tags, {
        fields: [taskTags.tagId],
        references: [tags.id],
    }),
}));

export const inboxSections = pgTable(
    "inbox_sections",
    {
        id: id(),
        userId: ownerId(),
        name: text("name").notNull(),
        orderIndex: integer("order_index").notNull().default(0),
        createdAt: createdAt(),
    },
    (table) => ({
        idUserUnique: unique("inbox_sections_id_user_unique").on(table.id, table.userId),
        userIdIdx: index("inbox_sections_user_id_idx").on(table.userId),
        ...ownerAccess("inbox_sections"),
    }),
).enableRLS();

export const inboxItems = pgTable(
    "inbox_items",
    {
        id: id(),
        userId: ownerId(),
        sectionId: uuid("section_id"),
        orderIndex: integer("order_index").notNull().default(0),
        rawText: text("raw_text").notNull(),
        captureKind: captureKindEnum("capture_kind").default("unknown").notNull(),
        captureStatus: captureStatusEnum("capture_status").default("clarifying").notNull(),
        placedTaskId: uuid("placed_task_id").references(() => tasks.id, { onDelete: "set null" }),
        sourceSurface: sourceSurfaceEnum("source_surface").default("inbox"),
        createdAt: createdAt(),
    },
    (table) => ({
        idUserUnique: unique("inbox_items_id_user_unique").on(table.id, table.userId),
        sectionUserFk: foreignKey({
            name: "inbox_items_section_user_fk",
            columns: [table.sectionId, table.userId],
            foreignColumns: [inboxSections.id, inboxSections.userId],
        }).onDelete("set null"),
        placedStatusCheck: check(
            "inbox_items_placed_status_check",
            sql`placed_task_id IS NULL OR capture_status = 'placed'`,
        ),
        userIdIdx: index("inbox_items_user_id_idx").on(table.userId),
        sectionIdIdx: index("inbox_items_section_id_idx").on(table.sectionId),
        placedTaskIdx: index("inbox_items_placed_task_id_idx")
            .on(table.placedTaskId)
            .where(sql`${table.placedTaskId} IS NOT NULL`),
        ownerAccess: pgPolicy("inbox_items_owner_access", {
            as: "permissive",
            for: "all",
            using: sql`(user_id = ${rlsUserId})`,
            withCheck: sql`(user_id = ${rlsUserId} AND (placed_task_id IS NULL OR placed_task_id IN (SELECT id FROM tasks)))`,
        }),
    }),
).enableRLS();

export const inboxItemSuggestions = pgTable(
    "inbox_item_suggestions",
    {
        inboxItemId: uuid("inbox_item_id").primaryKey(),
        userId: ownerId(),
        projectId: uuid("project_id"),
        sectionId: uuid("section_id"),
        placementModel: text("placement_model"),
        placementProbability: real("placement_probability"),
        placementCostUsd: numeric("placement_cost_usd", { precision: 12, scale: 8 }),
        placementMs: integer("placement_ms"),
        priority: smallint("priority"),
        priorityModel: text("priority_model"),
        priorityProbability: real("priority_probability"),
        effort: smallint("effort"),
        effortModel: text("effort_model"),
        effortProbability: real("effort_probability"),
        overrideTitle: text("override_title"),
        overrideProjectId: uuid("override_project_id"),
        overrideSectionId: uuid("override_section_id"),
    },
    (table) => ({
        itemUserFk: foreignKey({
            name: "inbox_item_suggestions_item_user_fk",
            columns: [table.inboxItemId, table.userId],
            foreignColumns: [inboxItems.id, inboxItems.userId],
        }).onDelete("cascade"),
        projectUserFk: foreignKey({
            name: "inbox_item_suggestions_project_user_fk",
            columns: [table.projectId, table.userId],
            foreignColumns: [projects.id, projects.userId],
        })
            .onUpdate("cascade")
            .onDelete("set null"),
        sectionProjectUserFk: foreignKey({
            name: "inbox_item_suggestions_section_project_user_fk",
            columns: [table.sectionId, table.projectId, table.userId],
            foreignColumns: [taskSections.id, taskSections.projectId, taskSections.userId],
        })
            .onUpdate("cascade")
            .onDelete("set null"),
        overrideProjectUserFk: foreignKey({
            name: "inbox_item_suggestions_override_project_user_fk",
            columns: [table.overrideProjectId, table.userId],
            foreignColumns: [projects.id, projects.userId],
        })
            .onUpdate("cascade")
            .onDelete("set null"),
        overrideSectionProjectUserFk: foreignKey({
            name: "inbox_item_suggestions_override_section_project_user_fk",
            columns: [table.overrideSectionId, table.overrideProjectId, table.userId],
            foreignColumns: [taskSections.id, taskSections.projectId, taskSections.userId],
        })
            .onUpdate("cascade")
            .onDelete("set null"),
        placementProbCheck: check(
            "inbox_item_suggestions_placement_prob_check",
            sql`placement_probability IS NULL OR (placement_probability >= 0 AND placement_probability <= 1)`,
        ),
        placementCostCheck: check(
            "inbox_item_suggestions_placement_cost_check",
            sql`placement_cost_usd IS NULL OR placement_cost_usd >= 0`,
        ),
        placementMsCheck: check(
            "inbox_item_suggestions_placement_ms_check",
            sql`placement_ms IS NULL OR placement_ms >= 0`,
        ),
        priorityCheck: check(
            "inbox_item_suggestions_priority_check",
            sql`priority IS NULL OR priority BETWEEN 1 AND 4`,
        ),
        priorityProbCheck: check(
            "inbox_item_suggestions_priority_prob_check",
            sql`priority_probability IS NULL OR (priority_probability >= 0 AND priority_probability <= 1)`,
        ),
        effortCheck: check("inbox_item_suggestions_effort_check", sql`effort IS NULL OR effort BETWEEN 1 AND 3`),
        effortProbCheck: check(
            "inbox_item_suggestions_effort_prob_check",
            sql`effort_probability IS NULL OR (effort_probability >= 0 AND effort_probability <= 1)`,
        ),
        userIdIdx: index("inbox_item_suggestions_user_idx").on(table.userId),
        ...ownerAccess("inbox_item_suggestions"),
    }),
).enableRLS();

export const inboxItemOverrideTags = pgTable(
    "inbox_item_override_tags",
    {
        inboxItemId: uuid("inbox_item_id").notNull(),
        userId: ownerId(),
        tagId: uuid("tag_id").notNull(),
    },
    (table) => ({
        pk: primaryKey({ columns: [table.inboxItemId, table.tagId] }),
        itemUserFk: foreignKey({
            name: "inbox_item_override_tags_item_user_fk",
            columns: [table.inboxItemId, table.userId],
            foreignColumns: [inboxItems.id, inboxItems.userId],
        }).onDelete("cascade"),
        tagUserFk: foreignKey({
            name: "inbox_item_override_tags_tag_user_fk",
            columns: [table.tagId, table.userId],
            foreignColumns: [tags.id, tags.userId],
        }).onDelete("cascade"),
        ...ownerAccess("inbox_item_override_tags"),
    }),
).enableRLS();

export const inboxItemDismissedEntities = pgTable(
    "inbox_item_dismissed_entities",
    {
        inboxItemId: uuid("inbox_item_id")
            .references(() => inboxItems.id, { onDelete: "cascade" })
            .notNull(),
        entityId: text("entity_id").notNull(),
    },
    (table) => ({
        pk: primaryKey({ columns: [table.inboxItemId, table.entityId] }),
        rlsPolicy: pgPolicy("inbox_item_dismissed_entities_access", {
            as: "permissive",
            for: "all",
            using: sql`inbox_item_id IN (SELECT id FROM inbox_items)`,
            withCheck: sql`inbox_item_id IN (SELECT id FROM inbox_items)`,
        }),
    }),
).enableRLS();

export const habits = pgTable(
    "habits",
    {
        id: id(),
        userId: ownerId(),

        title: text("title").notNull(),
        description: text("description"),

        recurrenceRule: text("recurrence_rule").notNull(),
        scheduleMode: routineScheduleModeEnum("schedule_mode").default("simple").notNull(),
        targetTime: text("target_time"),

        emoji: text("emoji"),

        reminderEnabled: boolean("reminder_enabled").default(false).notNull(),

        projectId: uuid("project_id"),

        sortOrder: doublePrecision("sort_order").default(0).notNull(),

        pausedUntil: date("paused_until", { mode: "string" }),

        colorAccent: text("color_accent").default("lantern").notNull(),

        archived: boolean("archived").default(false).notNull(),

        notes: text("notes"),

        linkedAppId: text("linked_app_id"),
        linkedUrl: text("linked_url"),

        shareMode: routineShareModeEnum("share_mode"),
        turnsFrom: date("turns_from", { mode: "string" }),

        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (table) => ({
        idUserUnique: unique("habits_id_user_unique").on(table.id, table.userId),
        idModeUnique: unique("habits_id_mode_unique").on(table.id, table.scheduleMode),
        projectUserFk: foreignKey({
            name: "habits_project_user_fk",
            columns: [table.projectId, table.userId],
            foreignColumns: [projects.id, projects.userId],
        }).onDelete("set null"),
        userIdIdx: index("habits_user_id_idx").on(table.userId),
        projectIdIdx: index("habits_project_id_idx").on(table.projectId),
        linkedUrlCheck: linkedUrlCheck("habits"),
        targetTimeFormatCheck: check(
            "habits_target_time_format_check",
            sql`target_time IS NULL OR target_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`,
        ),
        timesNoTargetTimeCheck: check(
            "habits_times_no_target_time_check",
            sql`schedule_mode <> 'times' OR target_time IS NULL`,
        ),
        turnsFromCheck: check("habits_turns_from_check", sql`(share_mode = 'turns') = (turns_from IS NOT NULL)`),
        ...sharedRowPolicies("habits", memberRoutineView, memberRoutineEdit),
    }),
).enableRLS();

const habitReadPolicy = (name: string) => ({
    readPolicy: pgPolicy(`${name}_read`, {
        as: "permissive",
        for: "select",
        using: sql`habit_id IN (SELECT id FROM habits)`,
    }),
});

const habitWritePolicy = (name: string) => ({
    writePolicy: pgPolicy(`${name}_write`, {
        as: "permissive",
        for: "all",
        using: sql`(habit_id IN (SELECT id FROM habits WHERE user_id = ${rlsUserId}) OR habit_id IN ${memberRoutineEdit})`,
        withCheck: sql`(habit_id IN (SELECT id FROM habits WHERE user_id = ${rlsUserId}) OR habit_id IN ${memberRoutineEdit})`,
    }),
});

export const habitSteps = pgTable(
    "habit_steps",
    {
        habitId: uuid("habit_id").notNull(),
        scheduleMode: routineScheduleModeEnum("schedule_mode").default("steps").notNull(),
        stepKey: text("step_key").notNull(),
        title: text("title").notNull(),
        sortOrder: integer("sort_order").notNull(),
    },
    (table) => ({
        pk: primaryKey({ columns: [table.habitId, table.stepKey] }),
        orderUnique: unique("habit_steps_habit_order_unique").on(table.habitId, table.sortOrder),
        habitModeFk: foreignKey({
            name: "habit_steps_habit_mode_fk",
            columns: [table.habitId, table.scheduleMode],
            foreignColumns: [habits.id, habits.scheduleMode],
        }).onDelete("cascade"),
        modeCheck: check("habit_steps_mode_check", sql`schedule_mode = 'steps'`),
        keyLenCheck: check("habit_steps_key_len_check", sql`char_length(step_key) BETWEEN 1 AND 64`),
        titleLenCheck: check("habit_steps_title_len_check", sql`char_length(btrim(title)) BETWEEN 1 AND 200`),
        orderCheck: check("habit_steps_order_check", sql`sort_order >= 0`),
        ...habitReadPolicy("habit_steps"),
        ...habitWritePolicy("habit_steps"),
    }),
).enableRLS();

export const habitTimes = pgTable(
    "habit_times",
    {
        habitId: uuid("habit_id").notNull(),
        scheduleMode: routineScheduleModeEnum("schedule_mode").default("times").notNull(),
        wallTime: text("wall_time").notNull(),
    },
    (table) => ({
        pk: primaryKey({ columns: [table.habitId, table.wallTime] }),
        habitModeFk: foreignKey({
            name: "habit_times_habit_mode_fk",
            columns: [table.habitId, table.scheduleMode],
            foreignColumns: [habits.id, habits.scheduleMode],
        }).onDelete("cascade"),
        modeCheck: check("habit_times_mode_check", sql`schedule_mode = 'times'`),
        wallTimeCheck: check("habit_times_wall_time_check", sql`wall_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`),
        ...habitReadPolicy("habit_times"),
        ...habitWritePolicy("habit_times"),
    }),
).enableRLS();

export const habitWeekdayTimes = pgTable(
    "habit_weekday_times",
    {
        habitId: uuid("habit_id").notNull(),
        scheduleMode: routineScheduleModeEnum("schedule_mode").default("simple").notNull(),
        weekday: weekdayCodeEnum("weekday").notNull(),
        wallTime: text("wall_time"),
    },
    (table) => ({
        pk: primaryKey({ columns: [table.habitId, table.weekday] }),
        habitModeFk: foreignKey({
            name: "habit_weekday_times_habit_mode_fk",
            columns: [table.habitId, table.scheduleMode],
            foreignColumns: [habits.id, habits.scheduleMode],
        })
            .onUpdate("cascade")
            .onDelete("cascade"),
        modeCheck: check("habit_weekday_times_mode_check", sql`schedule_mode <> 'times'`),
        wallTimeCheck: check(
            "habit_weekday_times_wall_time_check",
            sql`wall_time IS NULL OR wall_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`,
        ),
        ...habitReadPolicy("habit_weekday_times"),
        ...habitWritePolicy("habit_weekday_times"),
    }),
).enableRLS();

export const habitTurnOrder = pgTable(
    "habit_turn_order",
    {
        habitId: uuid("habit_id")
            .references(() => habits.id, { onDelete: "cascade" })
            .notNull(),
        position: integer("position").notNull(),
        userId: uuid("user_id")
            .references(() => users.id, { onDelete: "cascade" })
            .notNull(),
    },
    (table) => ({
        pk: primaryKey({ columns: [table.habitId, table.position] }),
        habitUserUnique: unique("habit_turn_order_habit_user_unique").on(table.habitId, table.userId),
        userIdIdx: index("habit_turn_order_user_idx").on(table.userId),
        positionCheck: check("habit_turn_order_position_check", sql`position >= 0`),
        ...habitReadPolicy("habit_turn_order"),
        ...habitWritePolicy("habit_turn_order"),
    }),
).enableRLS();

export const routineMembers = pgTable(
    "routine_members",
    {
        habitId: uuid("habit_id")
            .references(() => habits.id, { onDelete: "cascade" })
            .notNull(),
        userId: uuid("user_id")
            .references(() => users.id, { onDelete: "cascade" })
            .notNull(),
        role: shareRoleEnum("role").notNull(),
        invitedBy: uuid("invited_by").references(() => users.id, { onDelete: "set null" }),
        reminderEnabled: boolean("reminder_enabled").default(false).notNull(),
        sortOrder: doublePrecision("sort_order").default(0).notNull(),
        pausedUntil: date("paused_until", { mode: "string" }),
        joinedAt: nowTimestamp("joined_at"),
    },
    (table) => ({
        pk: primaryKey({ columns: [table.habitId, table.userId] }),
        userIdIdx: index("routine_members_user_id_idx").on(table.userId),
        ...memberTablePolicies("routine_members", "habit_id", "habits", memberRoutineView),
    }),
).enableRLS();

export const routineCheers = pgTable(
    "routine_cheers",
    {
        id: id(),
        habitId: uuid("habit_id")
            .references(() => habits.id, { onDelete: "cascade" })
            .notNull(),
        fromUserId: uuid("from_user_id")
            .references(() => users.id, { onDelete: "cascade" })
            .notNull(),
        toUserId: uuid("to_user_id")
            .references(() => users.id, { onDelete: "cascade" })
            .notNull(),
        targetDate: date("target_date", { mode: "string" }).notNull(),
        createdAt: createdAt(),
    },
    (table) => ({
        once: uniqueIndex("routine_cheers_once").on(table.habitId, table.fromUserId, table.toUserId, table.targetDate),
        toUserIdx: index("routine_cheers_to_user_id_idx").on(table.toUserId),
        noSelfCheck: check("routine_cheers_no_self_check", sql`from_user_id <> to_user_id`),
        readPolicy: pgPolicy("routine_cheers_read", {
            as: "permissive",
            for: "select",
            using: sql`(from_user_id = ${rlsUserId} OR to_user_id = ${rlsUserId})`,
        }),
        insertPolicy: pgPolicy("routine_cheers_insert", {
            as: "permissive",
            for: "insert",
            withCheck: sql`(from_user_id = ${rlsUserId} AND habit_id IN (SELECT id FROM habits))`,
        }),
    }),
).enableRLS();

export const habitTags = pgTable(
    "habit_tags",
    {
        id: id(),
        habitId: uuid("habit_id").notNull(),
        tagId: uuid("tag_id").notNull(),
        userId: ownerId(),
    },
    (table) => ({
        habitUserFk: foreignKey({
            name: "habit_tags_habit_user_fk",
            columns: [table.habitId, table.userId],
            foreignColumns: [habits.id, habits.userId],
        }).onDelete("cascade"),
        tagUserFk: foreignKey({
            name: "habit_tags_tag_user_fk",
            columns: [table.tagId, table.userId],
            foreignColumns: [tags.id, tags.userId],
        }).onDelete("cascade"),
        uniquePair: uniqueIndex("habit_tags_unique_pair").on(table.habitId, table.tagId),
        tagIdIdx: index("habit_tags_tag_id_idx").on(table.tagId),
        userIdIdx: index("habit_tags_user_id_idx").on(table.userId),
        ...ownerAccess("habit_tags"),
    }),
).enableRLS();

export const habitLogs = pgTable(
    "habit_logs",
    {
        id: id(),
        habitId: uuid("habit_id")
            .references(() => habits.id, { onDelete: "cascade" })
            .notNull(),
        userId: ownerId(),

        status: habitStatusEnum("status").default("PENDING").notNull(),

        targetDate: date("target_date", { mode: "string" }).notNull(),
        completedAt: timestamptz("completed_at"),

        createdAt: createdAt(),
    },
    (table) => ({
        idHabitUnique: unique("habit_logs_id_habit_unique").on(table.id, table.habitId),
        habitUserDateUnique: uniqueIndex("habit_logs_habit_user_date_unique").on(
            table.habitId,
            table.userId,
            table.targetDate,
        ),
        userIdIdx: index("habit_logs_user_id_idx").on(table.userId),
        totalsCoveringIdx: index("habit_logs_totals_covering_idx").on(table.userId, table.habitId, table.status),
        completedAtCheck: check(
            "habit_logs_completed_at_check",
            sql`(status = 'COMPLETED') = (completed_at IS NOT NULL)`,
        ),
        ...ownerAccess("habit_logs"),
        memberRead: pgPolicy("habit_logs_member_read", {
            as: "permissive",
            for: "select",
            using: sql`(habit_id IN (SELECT id FROM habits WHERE user_id = ${rlsUserId}) OR habit_id IN ${memberRoutineView})`,
        }),
        ownerDelete: pgPolicy("habit_logs_owner_delete", {
            as: "permissive",
            for: "delete",
            using: sql`habit_id IN (SELECT id FROM habits WHERE user_id = ${rlsUserId})`,
        }),
        routineWriteInsert: pgPolicy("habit_logs_routine_write_insert", {
            as: "restrictive",
            for: "insert",
            withCheck: sql`(habit_id IN (SELECT id FROM habits WHERE user_id = ${rlsUserId}) OR habit_id IN ${memberRoutineEdit})`,
        }),
        routineWriteUpdate: pgPolicy("habit_logs_routine_write_update", {
            as: "restrictive",
            for: "update",
            using: sql`true`,
            withCheck: sql`(habit_id IN (SELECT id FROM habits WHERE user_id = ${rlsUserId}) OR habit_id IN ${memberRoutineEdit})`,
        }),
    }),
).enableRLS();

export const habitLogSteps = pgTable(
    "habit_log_steps",
    {
        habitLogId: uuid("habit_log_id").notNull(),
        habitId: uuid("habit_id").notNull(),
        stepKey: text("step_key").notNull(),
        status: routineMarkStatusEnum("status").notNull(),
    },
    (table) => ({
        pk: primaryKey({ columns: [table.habitLogId, table.stepKey] }),
        logHabitFk: foreignKey({
            name: "habit_log_steps_log_habit_fk",
            columns: [table.habitLogId, table.habitId],
            foreignColumns: [habitLogs.id, habitLogs.habitId],
        }).onDelete("cascade"),
        habitStepFk: foreignKey({
            name: "habit_log_steps_habit_step_fk",
            columns: [table.habitId, table.stepKey],
            foreignColumns: [habitSteps.habitId, habitSteps.stepKey],
        })
            .onUpdate("cascade")
            .onDelete("cascade"),
        readPolicy: pgPolicy("habit_log_steps_read", {
            as: "permissive",
            for: "select",
            using: sql`habit_log_id IN (SELECT id FROM habit_logs)`,
        }),
        writePolicy: pgPolicy("habit_log_steps_write", {
            as: "permissive",
            for: "all",
            using: sql`habit_log_id IN (SELECT id FROM habit_logs WHERE user_id = ${rlsUserId})`,
            withCheck: sql`habit_log_id IN (SELECT id FROM habit_logs WHERE user_id = ${rlsUserId})`,
        }),
    }),
).enableRLS();

export const habitLogTimeMarks = pgTable(
    "habit_log_time_marks",
    {
        habitLogId: uuid("habit_log_id").notNull(),
        habitId: uuid("habit_id").notNull(),
        wallTime: text("wall_time").notNull(),
        status: routineMarkStatusEnum("status").notNull(),
        markedAt: timestamptz("marked_at"),
    },
    (table) => ({
        pk: primaryKey({ columns: [table.habitLogId, table.wallTime] }),
        logHabitFk: foreignKey({
            name: "habit_log_time_marks_log_habit_fk",
            columns: [table.habitLogId, table.habitId],
            foreignColumns: [habitLogs.id, habitLogs.habitId],
        }).onDelete("cascade"),
        habitTimeFk: foreignKey({
            name: "habit_log_time_marks_habit_time_fk",
            columns: [table.habitId, table.wallTime],
            foreignColumns: [habitTimes.habitId, habitTimes.wallTime],
        })
            .onUpdate("cascade")
            .onDelete("cascade"),
        habitTimeIdx: index("habit_log_time_marks_habit_time_idx").on(table.habitId, table.wallTime),
        readPolicy: pgPolicy("habit_log_time_marks_read", {
            as: "permissive",
            for: "select",
            using: sql`habit_log_id IN (SELECT id FROM habit_logs)`,
        }),
        writePolicy: pgPolicy("habit_log_time_marks_write", {
            as: "permissive",
            for: "all",
            using: sql`habit_log_id IN (SELECT id FROM habit_logs WHERE user_id = ${rlsUserId})`,
            withCheck: sql`habit_log_id IN (SELECT id FROM habit_logs WHERE user_id = ${rlsUserId})`,
        }),
    }),
).enableRLS();

const taskInView = sql`task_id IN (SELECT id FROM tasks WHERE project_id IN ${memberView})`;
const taskInEdit = sql`task_id IN (SELECT id FROM tasks WHERE project_id IN ${memberEdit})`;
const taskOwnedEdit = sql`(task_id IN (SELECT id FROM tasks WHERE project_id IN ${memberEdit}) AND user_id = (SELECT t.user_id FROM tasks t WHERE t.id = task_id))`;

const taskChildPolicies = (name: string) => ({
    ...ownerAccess(name),
    ...sameOwnerAs(name, sameOwnerAsTask),
    memberRead: pgPolicy(`${name}_member_read`, { as: "permissive", for: "select", using: taskInView }),
    memberInsert: pgPolicy(`${name}_member_insert`, { as: "permissive", for: "insert", withCheck: taskOwnedEdit }),
    memberUpdate: pgPolicy(`${name}_member_update`, {
        as: "permissive",
        for: "update",
        using: taskInEdit,
        withCheck: taskOwnedEdit,
    }),
});

export const subtasks = pgTable(
    "subtasks",
    {
        id: id(),
        taskId: uuid("task_id").notNull(),
        userId: ownerId(),
        title: text("title").notNull(),
        isComplete: boolean("is_complete").default(false).notNull(),
        orderIndex: doublePrecision("order_index").notNull(),
        createdBy: createdBy(),
        createdAt: createdAt(),
    },
    (table) => ({
        taskUserFk: foreignKey({
            name: "subtasks_task_user_fk",
            columns: [table.taskId, table.userId],
            foreignColumns: [tasks.id, tasks.userId],
        })
            .onUpdate("cascade")
            .onDelete("cascade"),
        taskIdIdx: index("subtasks_task_id_idx").on(table.taskId),
        userIdIdx: index("subtasks_user_id_idx").on(table.userId),
        ...taskChildPolicies("subtasks"),
        memberDelete: pgPolicy("subtasks_member_delete", { as: "permissive", for: "delete", using: taskInEdit }),
    }),
).enableRLS();

export const taskNotes = pgTable(
    "task_notes",
    {
        id: id(),
        taskId: uuid("task_id").notNull(),
        userId: ownerId(),
        body: text("body").default("").notNull(),
        wordCount: integer("word_count")
            .generatedAlwaysAs(
                sql`CASE WHEN btrim(body, E' \t\n\r\f\v') = '' THEN 0 ELSE array_length(regexp_split_to_array(btrim(body, E' \t\n\r\f\v'), E'\\s+'), 1) END`,
            )
            .notNull(),
        version: integer("version").default(1).notNull(),
        updatedBy: updatedBy(),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (table) => ({
        taskUserUnique: unique("task_notes_task_user_unique").on(table.taskId, table.userId),
        taskUserFk: foreignKey({
            name: "task_notes_task_user_fk",
            columns: [table.taskId, table.userId],
            foreignColumns: [tasks.id, tasks.userId],
        })
            .onUpdate("cascade")
            .onDelete("cascade"),
        taskIdIdx: uniqueIndex("task_notes_task_id_idx").on(table.taskId),
        userIdIdx: index("task_notes_user_id_idx").on(table.userId),
        learnPendingIdx: index("task_notes_learn_pending_idx")
            .on(table.userId, table.updatedAt)
            .where(sql`word_count > 3`),
        versionCheck: check("task_notes_version_check", sql`version >= 1`),
        ...taskChildPolicies("task_notes"),
    }),
).enableRLS();

export const taskMetrics = pgTable(
    "task_metrics",
    {
        id: id(),
        taskId: uuid("task_id").notNull(),
        userId: ownerId(),
        rescheduleCount: integer("reschedule_count").default(0).notNull(),
        completedAt: timestamptz("completed_at"),
        lastRescheduledAt: timestamptz("last_rescheduled_at"),
        createdAt: createdAt(),
    },
    (table) => ({
        taskUserFk: foreignKey({
            name: "task_metrics_task_user_fk",
            columns: [table.taskId, table.userId],
            foreignColumns: [tasks.id, tasks.userId],
        }).onDelete("cascade"),
        userIdIdx: index("task_metrics_user_id_idx").on(table.userId),
        taskIdUnique: uniqueIndex("task_metrics_task_id_unique").on(table.taskId),
        countsCheck: check("task_metrics_counts_check", sql`reschedule_count >= 0`),
        ...ownerAccess("task_metrics"),
    }),
).enableRLS();
