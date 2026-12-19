import {
    pgTable,
    uuid,
    text,
    boolean,
    doublePrecision,
    integer,
    smallint,
    jsonb,
    index,
    uniqueIndex,
    unique,
    primaryKey,
    foreignKey,
    check,
    pgPolicy,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { id, createdAt, updatedAt, nowTimestamp, timestamptz, rlsUserId, ownerAccess } from "./columns";
import {
    confidenceTierEnum,
    sourceSurfaceEnum,
    focusViewSourceEnum,
    focusDueWindowEnum,
    focusSortModeEnum,
    deviceKindEnum,
    dataExportStatusEnum,
    taskStateEnum,
    ownerId,
    tasks,
    habits,
    personalEvents,
    projects,
    tags,
} from "./core";
import type { FocusViewColor, FocusViewIcon } from "@cadence/contracts/settings";

export const usageEvents = pgTable(
    "usage_events",
    {
        id: id(),
        userId: ownerId(),
        event: text("event").notNull(),
        surface: text("surface"),
        objectType: text("object_type"),
        inputMethod: text("input_method"),
        outcome: text("outcome"),
        route: text("route"),
        taskId: uuid("task_id"),
        createdAt: createdAt(),
    },
    (table) => ({
        userCreatedIdx: index("usage_events_user_created_idx").on(table.userId, table.createdAt),
        ...ownerAccess("usage_events"),
    }),
).enableRLS();

export const notificationState = pgTable(
    "notification_state",
    {
        id: id(),
        userId: ownerId(),
        taskId: uuid("task_id").references(() => tasks.id, { onDelete: "cascade" }),
        habitId: uuid("habit_id").references(() => habits.id, { onDelete: "cascade" }),
        eventId: uuid("event_id").references(() => personalEvents.id, { onDelete: "cascade" }),
        objectType: text("object_type")
            .generatedAlwaysAs(
                sql`CASE WHEN task_id IS NOT NULL THEN 'task' WHEN habit_id IS NOT NULL THEN 'habit' ELSE 'event' END`,
            )
            .notNull(),
        objectId: uuid("object_id")
            .generatedAlwaysAs(sql`COALESCE(task_id, habit_id, event_id)`)
            .notNull(),
        triggerId: text("trigger_id").notNull(),
        firstPresentedAt: timestamptz("first_presented_at"),
        lastPresentedAt: timestamptz("last_presented_at"),
        dismissedAt: timestamptz("dismissed_at"),
        deferredUntil: timestamptz("deferred_until"),
        actionTaken: text("action_taken"),
        presentationCount: integer("presentation_count").default(0).notNull(),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (table) => ({
        userObjectTriggerIdx: uniqueIndex("notification_state_user_object_trigger_unique").on(
            table.userId,
            table.objectId,
            table.triggerId,
        ),
        taskIdx: index("notification_state_task_idx")
            .on(table.taskId)
            .where(sql`${table.taskId} IS NOT NULL`),
        habitIdx: index("notification_state_habit_idx")
            .on(table.habitId)
            .where(sql`${table.habitId} IS NOT NULL`),
        eventIdx: index("notification_state_event_idx")
            .on(table.eventId)
            .where(sql`${table.eventId} IS NOT NULL`),
        oneTargetCheck: check(
            "notification_state_one_target_check",
            sql`num_nonnulls(task_id, habit_id, event_id) = 1`,
        ),
        countCheck: check("notification_state_count_check", sql`presentation_count >= 0`),
        rlsPolicy: pgPolicy("notification_state_owner_access", {
            as: "permissive",
            for: "all",
            using: sql`(user_id = ${rlsUserId})`,
            withCheck: sql`(user_id = ${rlsUserId} AND (task_id IS NULL OR task_id IN (SELECT id FROM tasks)) AND (habit_id IS NULL OR habit_id IN (SELECT id FROM habits)) AND (event_id IS NULL OR event_id IN (SELECT id FROM personal_events)))`,
        }),
    }),
).enableRLS();

export const devices = pgTable(
    "devices",
    {
        id: id(),
        userId: ownerId(),
        installId: text("install_id").notNull(),
        kind: deviceKindEnum("kind").notNull(),
        label: text("label").notNull(),
        enabled: boolean("enabled").default(true).notNull(),
        endpoint: text("endpoint"),
        p256dh: text("p256dh"),
        auth: text("auth"),
        lastSeenAt: timestamptz("last_seen_at"),
        lastSuccessAt: timestamptz("last_success_at"),
        failureCount: integer("failure_count").default(0).notNull(),
        createdAt: createdAt(),
    },
    (table) => ({
        idUserUnique: unique("devices_id_user_unique").on(table.id, table.userId),
        userInstallIdx: uniqueIndex("devices_user_install_unique").on(table.userId, table.installId),
        endpointIdx: uniqueIndex("devices_endpoint_unique")
            .on(table.endpoint)
            .where(sql`${table.endpoint} IS NOT NULL`),
        pushTripletCheck: check(
            "devices_push_triplet_check",
            sql`(endpoint IS NULL AND p256dh IS NULL AND auth IS NULL) OR (endpoint IS NOT NULL AND p256dh IS NOT NULL AND auth IS NOT NULL)`,
        ),
        failureCountCheck: check("devices_failure_count_check", sql`failure_count >= 0`),
        ...ownerAccess("devices"),
    }),
).enableRLS();

export const mutationDedup = pgTable(
    "mutation_dedup",
    {
        id: id(),
        userId: ownerId(),
        clientMutationId: text("client_mutation_id").notNull(),
        resultId: uuid("result_id").notNull(),
        result: jsonb("result"),
        createdAt: createdAt(),
    },
    (table) => ({
        dedupIdx: uniqueIndex("mutation_dedup_user_mutation_idx").on(table.userId, table.clientMutationId),
        ...ownerAccess("mutation_dedup"),
    }),
).enableRLS();

export const taskNlpMetadata = pgTable(
    "task_nlp_metadata",
    {
        id: id(),
        taskId: uuid("task_id").notNull(),
        userId: ownerId(),
        parserVersion: text("parser_version").default("2.0.0").notNull(),
        sourceSurface: sourceSurfaceEnum("source_surface").default("quick_add").notNull(),
        rawInput: text("raw_input").notNull(),
        cleanedTitle: text("cleaned_title").notNull(),
        parseResult: jsonb("parse_result").$type<Record<string, unknown>>().default({}).notNull(),
        confidenceTier: confidenceTierEnum("confidence_tier").default("medium").notNull(),
        createdAt: createdAt(),
    },
    (table) => ({
        taskUserFk: foreignKey({
            name: "task_nlp_metadata_task_user_fk",
            columns: [table.taskId, table.userId],
            foreignColumns: [tasks.id, tasks.userId],
        }).onDelete("cascade"),
        taskIdIdx: uniqueIndex("task_nlp_metadata_task_id_unique").on(table.taskId),
        userIdIdx: index("task_nlp_metadata_user_id_idx").on(table.userId),
        parseResultCheck: check("task_nlp_metadata_parse_result_check", sql`jsonb_typeof(parse_result) = 'object'`),
        ...ownerAccess("task_nlp_metadata"),
    }),
).enableRLS();

export const savedFocusViews = pgTable(
    "saved_focus_views",
    {
        id: id(),
        userId: ownerId(),
        name: text("name").notNull(),
        needsDate: boolean("needs_date").default(false).notNull(),
        needsProject: boolean("needs_project").default(false).notNull(),
        priorityMin: smallint("priority_min"),
        effortMin: smallint("effort_min"),
        effortMax: smallint("effort_max"),
        durationMaxMinutes: integer("duration_max_minutes"),
        dueWindow: focusDueWindowEnum("due_window"),
        waitingOnly: boolean("waiting_only").default(false).notNull(),
        missingStructureOnly: boolean("missing_structure_only").default(false).notNull(),
        sortMode: focusSortModeEnum("sort_mode").default("smart").notNull(),
        isPinned: boolean("is_pinned").default(false).notNull(),
        source: focusViewSourceEnum("source").default("preset").notNull(),
        orderIndex: doublePrecision("order_index").default(0).notNull(),
        presetKey: text("preset_key"),
        icon: text("icon").$type<FocusViewIcon>(),
        color: text("color").$type<FocusViewColor>(),
        isHidden: boolean("is_hidden").default(false).notNull(),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (table) => ({
        idUserUnique: unique("saved_focus_views_id_user_unique").on(table.id, table.userId),
        userIdIdx: index("saved_focus_views_user_id_idx").on(table.userId),
        presetKeyIdx: uniqueIndex("saved_focus_views_user_preset_key_idx").on(table.userId, table.presetKey),
        priorityMinCheck: check(
            "saved_focus_views_priority_min_check",
            sql`priority_min IS NULL OR priority_min BETWEEN 0 AND 4`,
        ),
        effortMinCheck: check(
            "saved_focus_views_effort_min_check",
            sql`effort_min IS NULL OR effort_min BETWEEN 1 AND 3`,
        ),
        effortMaxCheck: check(
            "saved_focus_views_effort_max_check",
            sql`effort_max IS NULL OR effort_max BETWEEN 1 AND 3`,
        ),
        effortRangeCheck: check(
            "saved_focus_views_effort_range_check",
            sql`effort_min IS NULL OR effort_max IS NULL OR effort_min <= effort_max`,
        ),
        durationMaxCheck: check(
            "saved_focus_views_duration_max_check",
            sql`duration_max_minutes IS NULL OR duration_max_minutes >= 1`,
        ),
        presetKeyCheck: check(
            "saved_focus_views_preset_key_check",
            sql`(source = 'preset') = (preset_key IS NOT NULL)`,
        ),
        ...ownerAccess("saved_focus_views"),
    }),
).enableRLS();

export const savedFocusViewStates = pgTable(
    "saved_focus_view_states",
    {
        focusViewId: uuid("focus_view_id")
            .references(() => savedFocusViews.id, { onDelete: "cascade" })
            .notNull(),
        state: taskStateEnum("state").notNull(),
    },
    (table) => ({
        pk: primaryKey({ columns: [table.focusViewId, table.state] }),
        rlsPolicy: pgPolicy("saved_focus_view_states_access", {
            as: "permissive",
            for: "all",
            using: sql`focus_view_id IN (SELECT id FROM saved_focus_views)`,
            withCheck: sql`focus_view_id IN (SELECT id FROM saved_focus_views)`,
        }),
    }),
).enableRLS();

export const savedFocusViewProjects = pgTable(
    "saved_focus_view_projects",
    {
        focusViewId: uuid("focus_view_id").notNull(),
        userId: ownerId(),
        projectId: uuid("project_id").notNull(),
    },
    (table) => ({
        pk: primaryKey({ columns: [table.focusViewId, table.projectId] }),
        viewUserFk: foreignKey({
            name: "saved_focus_view_projects_view_user_fk",
            columns: [table.focusViewId, table.userId],
            foreignColumns: [savedFocusViews.id, savedFocusViews.userId],
        }).onDelete("cascade"),
        projectUserFk: foreignKey({
            name: "saved_focus_view_projects_project_user_fk",
            columns: [table.projectId, table.userId],
            foreignColumns: [projects.id, projects.userId],
        }).onDelete("cascade"),
        ...ownerAccess("saved_focus_view_projects"),
    }),
).enableRLS();

export const savedFocusViewTags = pgTable(
    "saved_focus_view_tags",
    {
        focusViewId: uuid("focus_view_id").notNull(),
        userId: ownerId(),
        tagId: uuid("tag_id").notNull(),
    },
    (table) => ({
        pk: primaryKey({ columns: [table.focusViewId, table.tagId] }),
        viewUserFk: foreignKey({
            name: "saved_focus_view_tags_view_user_fk",
            columns: [table.focusViewId, table.userId],
            foreignColumns: [savedFocusViews.id, savedFocusViews.userId],
        }).onDelete("cascade"),
        tagUserFk: foreignKey({
            name: "saved_focus_view_tags_tag_user_fk",
            columns: [table.tagId, table.userId],
            foreignColumns: [tags.id, tags.userId],
        }).onDelete("cascade"),
        ...ownerAccess("saved_focus_view_tags"),
    }),
).enableRLS();

export const dataExports = pgTable(
    "data_exports",
    {
        id: id(),
        userId: ownerId(),
        email: text("email").notNull(),
        status: dataExportStatusEnum("status").default("pending").notNull(),
        bytes: integer("bytes"),
        requestedAt: nowTimestamp("requested_at"),
        completedAt: timestamptz("completed_at"),
    },
    (table) => ({
        userRequestedIdx: index("data_exports_user_requested_idx").on(table.userId, table.requestedAt),
        completedCheck: check("data_exports_completed_check", sql`(status = 'pending') = (completed_at IS NULL)`),
        bytesCheck: check("data_exports_bytes_check", sql`bytes IS NULL OR bytes >= 0`),
        ...ownerAccess("data_exports"),
    }),
).enableRLS();
