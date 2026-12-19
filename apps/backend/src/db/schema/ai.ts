import {
    pgTable,
    uuid,
    text,
    customType,
    boolean,
    doublePrecision,
    date,
    integer,
    numeric,
    jsonb,
    halfvec,
    index,
    uniqueIndex,
    unique,
    primaryKey,
    foreignKey,
    check,
    pgPolicy,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { id, createdAt, updatedAt, nowTimestamp, timestamptz, ownerAccess } from "./columns";
import {
    memoryKindEnum,
    memorySourceEnum,
    memoryConfidenceEnum,
    memoryStatusEnum,
    memorySignalKindEnum,
    derivedSignalKindEnum,
    aiMessageRoleEnum,
    aiMessageStatusEnum,
    aiStreamStatusEnum,
    assistAvoidKindEnum,
    timeOfDayEnum,
    planningKindEnum,
    planningOutcomeEnum,
    mcpScopeEnum,
    ownerId,
    tasks,
    taskNotes,
    habits,
    projects,
} from "./core";

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

export const aiMemories = pgTable(
    "ai_memories",
    {
        id: id(),
        userId: ownerId(),
        kind: memoryKindEnum("kind").notNull(),
        content: text("content").notNull(),
        embedding: halfvec("embedding", { dimensions: 512 }),
        embeddingModel: text("embedding_model"),
        search: tsvector("search").generatedAlwaysAs(sql`to_tsvector('english', content)`),
        contentHash: text("content_hash"),
        saidOn: date("said_on", { mode: "string" }).notNull(),
        lastSeenOn: date("last_seen_on", { mode: "string" }).notNull(),
        seenCount: integer("seen_count").default(1).notNull(),
        validThrough: date("valid_through", { mode: "string" }),
        source: memorySourceEnum("source").notNull(),
        confidence: memoryConfidenceEnum("confidence").notNull(),
        sensitive: boolean("sensitive").default(false).notNull(),
        pinned: boolean("pinned").default(false).notNull(),
        status: memoryStatusEnum("status").default("active").notNull(),
        forgottenAt: timestamptz("forgotten_at"),
        scrubbedAt: timestamptz("scrubbed_at"),
        forgetLabel: text("forget_label"),
        derivedGroupKey: text("derived_group_key"),
        avoidOffer: assistAvoidKindEnum("avoid_offer"),
        whenAbout: text("when_about"),
        derivedSignalKind: derivedSignalKindEnum("derived_signal_kind"),
        derivedBucket: text("derived_bucket"),
        derivedNumerator: integer("derived_numerator"),
        derivedDenominator: integer("derived_denominator"),
        derivedSampleCount: integer("derived_sample_count"),
        derivedMedianMinutes: integer("derived_median_minutes"),
        derivedWindowFrom: date("derived_window_from", { mode: "string" }),
        derivedWindowTo: date("derived_window_to", { mode: "string" }),
        sourceConversationId: uuid("source_conversation_id"),
        sourceMessageId: text("source_message_id"),
        sourceNoteTaskId: uuid("source_note_task_id"),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (table) => ({
        sourceConvoUserFk: foreignKey({
            name: "ai_memories_source_convo_user_fk",
            columns: [table.sourceConversationId, table.userId],
            foreignColumns: [aiConversations.id, aiConversations.userId],
        }).onDelete("set null"),
        sourceMsgFk: foreignKey({
            name: "ai_memories_source_msg_fk",
            columns: [table.sourceMessageId, table.sourceConversationId, table.userId],
            foreignColumns: [aiMessages.id, aiMessages.conversationId, aiMessages.userId],
        }).onDelete("set null"),
        sourceNoteFk: foreignKey({
            name: "ai_memories_source_note_fk",
            columns: [table.sourceNoteTaskId, table.userId],
            foreignColumns: [taskNotes.taskId, taskNotes.userId],
        })
            .onUpdate("cascade")
            .onDelete("set null"),
        userStatusIdx: index("ai_memories_user_status_idx").on(table.userId, table.status),
        hashUnique: uniqueIndex("ai_memories_user_hash_unique")
            .on(table.userId, table.contentHash)
            .where(sql`${table.status} = 'active'`),
        sourceConversationIdx: index("ai_memories_source_conversation_id_idx")
            .on(table.sourceConversationId)
            .where(sql`${table.sourceConversationId} IS NOT NULL`),
        sourceNoteTaskIdx: index("ai_memories_source_note_task_idx")
            .on(table.sourceNoteTaskId)
            .where(sql`${table.sourceNoteTaskId} IS NOT NULL`),
        forgottenCheck: check("ai_memories_forgotten_check", sql`(status = 'forgotten') = (forgotten_at IS NOT NULL)`),
        scrubbedCheck: check("ai_memories_scrubbed_check", sql`scrubbed_at IS NULL OR status = 'forgotten'`),
        datesCheck: check("ai_memories_dates_check", sql`last_seen_on >= said_on AND seen_count >= 1`),
        embeddingPairCheck: check(
            "ai_memories_embedding_pair_check",
            sql`(embedding IS NULL) = (embedding_model IS NULL)`,
        ),
        sourceProvenanceCheck: check(
            "ai_memories_source_provenance_check",
            sql`NOT (source_message_id IS NOT NULL AND source_note_task_id IS NOT NULL) AND (source_message_id IS NULL OR source_conversation_id IS NOT NULL)`,
        ),
        ...ownerAccess("ai_memories"),
    }),
).enableRLS();

export const aiMemoryWhenBuckets = pgTable(
    "ai_memory_when_buckets",
    {
        memoryId: uuid("memory_id")
            .references(() => aiMemories.id, { onDelete: "cascade" })
            .notNull(),
        bucket: timeOfDayEnum("bucket").notNull(),
    },
    (table) => ({
        pk: primaryKey({ columns: [table.memoryId, table.bucket] }),
        rlsPolicy: pgPolicy("ai_memory_when_buckets_access", {
            as: "permissive",
            for: "all",
            using: sql`memory_id IN (SELECT id FROM ai_memories)`,
            withCheck: sql`memory_id IN (SELECT id FROM ai_memories)`,
        }),
    }),
).enableRLS();

export const aiMemorySignals = pgTable(
    "ai_memory_signals",
    {
        id: id(),
        userId: ownerId(),
        kind: memorySignalKindEnum("kind").notNull(),
        on: date("on", { mode: "string" }).notNull(),
        bucket: text("bucket").notNull(),
        subject: text("subject"),
        taskId: uuid("task_id"),
        createdAt: createdAt(),
    },
    (table) => ({
        taskUserFk: foreignKey({
            name: "ai_memory_signals_task_user_fk",
            columns: [table.taskId, table.userId],
            foreignColumns: [tasks.id, tasks.userId],
        }).onDelete("set null"),
        userKindIdx: index("ai_memory_signals_user_kind_idx").on(table.userId, table.kind, table.on),
        ...ownerAccess("ai_memory_signals"),
    }),
).enableRLS();

export const durationReports = pgTable(
    "duration_reports",
    {
        id: id(),
        userId: ownerId(),
        taskId: uuid("task_id"),
        completedAt: timestamptz("completed_at"),
        habitId: uuid("habit_id"),
        targetDate: date("target_date", { mode: "string" }),
        wallTime: text("wall_time"),
        lowMinutes: integer("low_minutes").notNull(),
        highMinutes: integer("high_minutes").notNull(),
        anchored: boolean("anchored").default(false).notNull(),
        title: text("title").notNull(),
        projectId: uuid("project_id"),
        groupKey: text("group_key").notNull(),
        saidOn: date("said_on", { mode: "string" }).notNull(),
        forgottenAt: timestamptz("forgotten_at"),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (table) => ({
        taskUserFk: foreignKey({
            name: "duration_reports_task_user_fk",
            columns: [table.taskId, table.userId],
            foreignColumns: [tasks.id, tasks.userId],
        }).onDelete("cascade"),
        habitUserFk: foreignKey({
            name: "duration_reports_habit_user_fk",
            columns: [table.habitId, table.userId],
            foreignColumns: [habits.id, habits.userId],
        }).onDelete("cascade"),
        projectUserFk: foreignKey({
            name: "duration_reports_project_user_fk",
            columns: [table.projectId, table.userId],
            foreignColumns: [projects.id, projects.userId],
        })
            .onUpdate("cascade")
            .onDelete("set null"),
        completionUnique: unique("duration_reports_task_completed_unique").on(table.taskId, table.completedAt),
        occurrenceUnique: uniqueIndex("duration_reports_habit_occurrence_unique").on(
            table.habitId,
            table.targetDate,
            sql`coalesce(${table.wallTime}, '')`,
        ),
        userSaidIdx: index("duration_reports_user_said_idx").on(table.userId, table.saidOn.desc()),
        userGroupIdx: index("duration_reports_user_group_idx").on(table.userId, table.groupKey),
        lowCheck: check("duration_reports_low_check", sql`low_minutes BETWEEN 1 AND 1440`),
        highCheck: check("duration_reports_high_check", sql`high_minutes BETWEEN low_minutes AND 1440`),
        titleCheck: check("duration_reports_title_check", sql`char_length(btrim(title)) > 0`),
        subjectCheck: check(
            "duration_reports_subject_check",
            sql`(task_id IS NOT NULL AND completed_at IS NOT NULL AND habit_id IS NULL AND target_date IS NULL) OR (habit_id IS NOT NULL AND target_date IS NOT NULL AND task_id IS NULL AND completed_at IS NULL)`,
        ),
        ...ownerAccess("duration_reports"),
    }),
).enableRLS();

export const planningRecords = pgTable(
    "planning_records",
    {
        id: id(),
        userId: ownerId(),
        taskId: uuid("task_id").notNull(),
        kind: planningKindEnum("kind").notNull(),
        projectId: uuid("project_id"),
        suggested: boolean("suggested").notNull(),
        outcome: planningOutcomeEnum("outcome").notNull(),
        fingerprint: text("fingerprint"),
        saidOn: date("said_on", { mode: "string" }).notNull(),
        forgottenAt: timestamptz("forgotten_at"),
        createdAt: createdAt(),
    },
    (table) => ({
        taskUserFk: foreignKey({
            name: "planning_records_task_user_fk",
            columns: [table.taskId, table.userId],
            foreignColumns: [tasks.id, tasks.userId],
        }).onDelete("cascade"),
        projectUserFk: foreignKey({
            name: "planning_records_project_user_fk",
            columns: [table.projectId, table.userId],
            foreignColumns: [projects.id, projects.userId],
        })
            .onUpdate("cascade")
            .onDelete("set null"),
        userKindIdx: index("planning_records_user_kind_idx").on(table.userId, table.kind, table.saidOn.desc()),
        taskIdx: index("planning_records_task_idx").on(table.taskId),
        ...ownerAccess("planning_records"),
    }),
).enableRLS();

export const planningRecordFeasibleBuckets = pgTable(
    "planning_record_feasible_buckets",
    {
        planningRecordId: uuid("planning_record_id")
            .references(() => planningRecords.id, { onDelete: "cascade" })
            .notNull(),
        bucket: timeOfDayEnum("bucket").notNull(),
        isChosen: boolean("is_chosen").default(false).notNull(),
    },
    (table) => ({
        pk: primaryKey({ columns: [table.planningRecordId, table.bucket] }),
        oneChosenIdx: uniqueIndex("planning_record_one_chosen_idx")
            .on(table.planningRecordId)
            .where(sql`${table.isChosen}`),
        rlsPolicy: pgPolicy("planning_record_feasible_buckets_access", {
            as: "permissive",
            for: "all",
            using: sql`planning_record_id IN (SELECT id FROM planning_records)`,
            withCheck: sql`planning_record_id IN (SELECT id FROM planning_records)`,
        }),
    }),
).enableRLS();

export const aiMemoryNotes = pgTable(
    "ai_memory_notes",
    {
        userId: ownerId(),
        taskId: uuid("task_id").notNull(),
        readAt: nowTimestamp("read_at"),
    },
    (table) => ({
        pk: primaryKey({ columns: [table.userId, table.taskId] }),
        taskUserFk: foreignKey({
            name: "ai_memory_notes_task_user_fk",
            columns: [table.taskId, table.userId],
            foreignColumns: [tasks.id, tasks.userId],
        }).onDelete("cascade"),
        ...ownerAccess("ai_memory_notes"),
    }),
).enableRLS();

export const aiMemoryNoteLines = pgTable(
    "ai_memory_note_lines",
    {
        userId: ownerId(),
        taskId: uuid("task_id").notNull(),
        lineHash: text("line_hash").notNull(),
    },
    (table) => ({
        pk: primaryKey({ columns: [table.userId, table.taskId, table.lineHash] }),
        noteFk: foreignKey({
            name: "ai_memory_note_lines_note_fk",
            columns: [table.userId, table.taskId],
            foreignColumns: [aiMemoryNotes.userId, aiMemoryNotes.taskId],
        }).onDelete("cascade"),
        ...ownerAccess("ai_memory_note_lines"),
    }),
).enableRLS();

export const aiConversations = pgTable(
    "ai_conversations",
    {
        id: id(),
        userId: ownerId(),
        title: text("title"),
        model: text("model"),
        lastMessageAt: timestamptz("last_message_at"),
        archived: boolean("archived").default(false).notNull(),
        learn: boolean("learn").default(true).notNull(),
        memoryCursor: timestamptz("memory_cursor"),
        isDraft: boolean("is_draft").default(false).notNull(),
        activeStreamId: text("active_stream_id"),
        lastStreamId: text("last_stream_id"),
        lastStreamStatus: aiStreamStatusEnum("last_stream_status"),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (table) => ({
        idUserUnique: unique("ai_conversations_id_user_unique").on(table.id, table.userId),
        userRecentIdx: index("ai_conversations_user_recent_idx").on(table.userId, table.lastMessageAt),
        streamPairCheck: check(
            "ai_conversations_stream_pair_check",
            sql`(last_stream_id IS NULL) = (last_stream_status IS NULL)`,
        ),
        ...ownerAccess("ai_conversations"),
    }),
).enableRLS();

export const aiMessages = pgTable(
    "ai_messages",
    {
        id: text("id").primaryKey(),
        conversationId: uuid("conversation_id").notNull(),
        userId: ownerId(),
        role: aiMessageRoleEnum("role").notNull(),
        parts: jsonb("parts").$type<unknown[]>().notNull(),
        status: aiMessageStatusEnum("status").default("complete").notNull(),
        orderIndex: doublePrecision("order_index").notNull(),
        searchText: text("search_text"),
        clientMessageId: text("client_message_id"),
        turnContext: text("turn_context"),
        model: text("model"),
        servedModel: text("served_model"),
        promptHash: text("prompt_hash"),
        inputTokens: integer("input_tokens"),
        outputTokens: integer("output_tokens"),
        totalTokens: integer("total_tokens"),
        reasoningTokens: integer("reasoning_tokens"),
        cachedInputTokens: integer("cached_input_tokens"),
        costUsd: numeric("cost_usd", { precision: 12, scale: 8 }),
        titleModel: text("title_model"),
        titleServedModel: text("title_served_model"),
        titleInputTokens: integer("title_input_tokens"),
        titleOutputTokens: integer("title_output_tokens"),
        titleCostUsd: numeric("title_cost_usd", { precision: 12, scale: 8 }),
        createdAt: createdAt(),
    },
    (table) => ({
        idConvoUserUnique: unique("ai_messages_id_convo_user_unique").on(table.id, table.conversationId, table.userId),
        convoUserFk: foreignKey({
            name: "ai_messages_convo_user_fk",
            columns: [table.conversationId, table.userId],
            foreignColumns: [aiConversations.id, aiConversations.userId],
        }).onDelete("cascade"),
        convoOrderIdx: index("ai_messages_convo_order_idx").on(table.conversationId, table.orderIndex),
        userIdIdx: index("ai_messages_user_id_idx").on(table.userId),
        searchIdx: index("ai_messages_search_idx").using(
            "gin",
            sql`to_tsvector('english', coalesce(${table.searchText}, ''))`,
        ),
        partsArrayCheck: check("ai_messages_parts_array_check", sql`jsonb_typeof(parts) = 'array'`),
        tokensCheck: check(
            "ai_messages_tokens_check",
            sql`(input_tokens IS NULL OR input_tokens >= 0) AND (output_tokens IS NULL OR output_tokens >= 0) AND (total_tokens IS NULL OR total_tokens >= 0) AND (reasoning_tokens IS NULL OR reasoning_tokens >= 0) AND (cached_input_tokens IS NULL OR cached_input_tokens >= 0) AND (title_input_tokens IS NULL OR title_input_tokens >= 0) AND (title_output_tokens IS NULL OR title_output_tokens >= 0)`,
        ),
        costCheck: check(
            "ai_messages_cost_check",
            sql`(cost_usd IS NULL OR cost_usd >= 0) AND (title_cost_usd IS NULL OR title_cost_usd >= 0)`,
        ),
        ...ownerAccess("ai_messages"),
    }),
).enableRLS();

export const aiImages = pgTable(
    "ai_images",
    {
        id: id(),
        userId: ownerId(),
        conversationId: uuid("conversation_id").notNull(),
        contentHash: text("content_hash").notNull(),
        bytes: integer("bytes").notNull(),
        mediaType: text("media_type", { enum: ["image/webp", "application/pdf"] })
            .default("image/webp")
            .notNull(),
        pages: integer("pages"),
        width: integer("width"),
        height: integer("height"),
        createdAt: createdAt(),
        sentAt: timestamptz("sent_at"),
        lastUsedAt: nowTimestamp("last_used_at"),
        diagnosticsSharedAt: timestamptz("diagnostics_shared_at"),
    },
    (table) => ({
        convoUserFk: foreignKey({
            name: "ai_images_convo_user_fk",
            columns: [table.conversationId, table.userId],
            foreignColumns: [aiConversations.id, aiConversations.userId],
        }).onDelete("cascade"),
        mediaTypeCheck: check(
            "ai_images_media_type_check",
            sql`${table.mediaType} in ('image/webp','application/pdf')`,
        ),
        bytesCheck: check("ai_images_bytes_check", sql`bytes > 0`),
        webpDimsCheck: check(
            "ai_images_webp_dims_check",
            sql`(media_type = 'image/webp' AND pages IS NULL AND width > 0 AND height > 0) OR (media_type = 'application/pdf' AND width IS NULL AND height IS NULL AND (pages IS NULL OR pages BETWEEN 1 AND 30))`,
        ),
        dedupUnique: uniqueIndex("ai_images_user_convo_hash_unique").on(
            table.userId,
            table.conversationId,
            table.contentHash,
        ),
        ...ownerAccess("ai_images"),
    }),
).enableRLS();

export const mcpConnections = pgTable(
    "mcp_connections",
    {
        id: id(),
        userId: ownerId(),
        clientId: text("client_id").notNull(),
        clientName: text("client_name").notNull(),
        redirectUri: text("redirect_uri").notNull(),
        createdAt: createdAt(),
        lastUsedAt: timestamptz("last_used_at"),
        revokedAt: timestamptz("revoked_at"),
    },
    (table) => ({
        userIdIdx: index("mcp_connections_user_id_idx").on(table.userId),
        revokedCheck: check("mcp_connections_revoked_check", sql`revoked_at IS NULL OR revoked_at >= created_at`),
        ...ownerAccess("mcp_connections"),
    }),
).enableRLS();

export const mcpConnectionScopes = pgTable(
    "mcp_connection_scopes",
    {
        connectionId: uuid("connection_id")
            .references(() => mcpConnections.id, { onDelete: "cascade" })
            .notNull(),
        scope: mcpScopeEnum("scope").notNull(),
    },
    (table) => ({
        pk: primaryKey({ columns: [table.connectionId, table.scope] }),
        rlsPolicy: pgPolicy("mcp_connection_scopes_access", {
            as: "permissive",
            for: "all",
            using: sql`connection_id IN (SELECT id FROM mcp_connections)`,
            withCheck: sql`connection_id IN (SELECT id FROM mcp_connections)`,
        }),
    }),
).enableRLS();
