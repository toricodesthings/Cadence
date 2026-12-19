-- 0001_normalize_schema: strict 1NF/3NF normalization, composite tenant-safe FKs,
-- derived column cleanup, coupled-state CHECKs, dead table/column removal, and RPC hardening.

-- ============================================================================
-- PHASE 0: PRE-FLIGHT SANITIZATION (LIVE-DATA SAFETY)
-- ============================================================================

-- 0.1 Migrate any non-empty legacy tasks.content into task_notes.body before dropping tasks.content
INSERT INTO "task_notes" ("task_id", "user_id", "body", "version")
SELECT t."id", t."user_id", t."content", 1
FROM "tasks" t
WHERE t."content" IS NOT NULL AND btrim(t."content", E' \t\n\r\f\v') <> ''
ON CONFLICT ("task_id") DO UPDATE
SET "body" = EXCLUDED."body"
WHERE btrim("task_notes"."body", E' \t\n\r\f\v') = '';--> statement-breakpoint

-- 0.2 Clean cross-tenant or orphaned references before adding composite FKs
UPDATE "task_sections" s SET "project_id" = NULL
WHERE s."project_id" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "projects" p WHERE p."id" = s."project_id" AND p."user_id" = s."user_id");--> statement-breakpoint

UPDATE "tasks" t SET "project_id" = NULL
WHERE t."project_id" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "projects" p WHERE p."id" = t."project_id" AND p."user_id" = t."user_id");--> statement-breakpoint

UPDATE "tasks" t SET "section_id" = NULL
WHERE t."section_id" IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM "task_sections" s
      WHERE s."id" = t."section_id"
        AND s."user_id" = t."user_id"
        AND s."project_id" IS NOT DISTINCT FROM t."project_id"
  );--> statement-breakpoint

UPDATE "tasks" SET "scheduled_end" = "scheduled_start"
WHERE "scheduled_end" IS NOT NULL AND "scheduled_start" IS NOT NULL AND "scheduled_end" < "scheduled_start";--> statement-breakpoint

UPDATE "tasks" SET "priority" = LEAST(GREATEST("priority", 0), 4)
WHERE "priority" < 0 OR "priority" > 4;--> statement-breakpoint

UPDATE "tasks" SET "duration_estimate" = NULL
WHERE "duration_estimate" IS NOT NULL AND ("duration_estimate" < 1 OR "duration_estimate" > 10080);--> statement-breakpoint

UPDATE "tasks" SET "taken_by" = NULL
WHERE "taken_by" IS NOT NULL AND (
    "project_id" IS NULL
    OR (
        "taken_by" <> "user_id"
        AND NOT EXISTS (
            SELECT 1 FROM "list_members" m
            WHERE m."list_id" = "tasks"."project_id" AND m."user_id" = "tasks"."taken_by" AND m."role" = 'edit'
        )
    )
);--> statement-breakpoint

UPDATE "tasks" SET "waiting_reminder" = NULL
WHERE "waiting_reminder" IS NOT NULL AND "waiting_on" IS NULL;--> statement-breakpoint

UPDATE "tasks" SET "effort_chosen_at" = COALESCE("effort_chosen_at", "updated_at")
WHERE "effort_origin" IS NOT NULL AND "effort_chosen_at" IS NULL;--> statement-breakpoint

UPDATE "tasks" SET "effort_chosen_at" = NULL
WHERE "effort_origin" IS NULL AND "effort_chosen_at" IS NOT NULL;--> statement-breakpoint

UPDATE "tasks" SET "effort_guess_source" = 'model'
WHERE "effort_guess" IS NOT NULL AND "effort_guess_source" IS DISTINCT FROM 'model';--> statement-breakpoint

UPDATE "tasks" SET "effort_guess_source" = NULL
WHERE "effort_guess" IS NULL AND "effort_guess_source" = 'model';--> statement-breakpoint

DELETE FROM "subtasks" st
WHERE NOT EXISTS (SELECT 1 FROM "tasks" t WHERE t."id" = st."task_id" AND t."user_id" = st."user_id");--> statement-breakpoint

DELETE FROM "task_notes" n
WHERE NOT EXISTS (SELECT 1 FROM "tasks" t WHERE t."id" = n."task_id" AND t."user_id" = n."user_id");--> statement-breakpoint

UPDATE "task_notes" SET "version" = 1 WHERE "version" < 1;--> statement-breakpoint

DELETE FROM "task_metrics" tm
WHERE NOT EXISTS (SELECT 1 FROM "tasks" t WHERE t."id" = tm."task_id" AND t."user_id" = tm."user_id");--> statement-breakpoint

UPDATE "task_metrics" SET "reschedule_count" = 0 WHERE "reschedule_count" < 0;--> statement-breakpoint

DELETE FROM "task_nlp_metadata" m
WHERE NOT EXISTS (SELECT 1 FROM "tasks" t WHERE t."id" = m."task_id" AND t."user_id" = m."user_id");--> statement-breakpoint

UPDATE "task_nlp_metadata" SET "parse_result" = '{}'::jsonb
WHERE jsonb_typeof("parse_result") IS DISTINCT FROM 'object';--> statement-breakpoint

UPDATE "habits" h SET "project_id" = NULL
WHERE h."project_id" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "projects" p WHERE p."id" = h."project_id" AND p."user_id" = h."user_id");--> statement-breakpoint

UPDATE "habits" SET "target_time" = NULL
WHERE "target_time" IS NOT NULL AND "target_time" !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$';--> statement-breakpoint

UPDATE "habits" SET "turns_from" = CURRENT_DATE
WHERE "share_mode" = 'turns' AND "turns_from" IS NULL;--> statement-breakpoint

UPDATE "habits" SET "turns_from" = NULL
WHERE "share_mode" IS DISTINCT FROM 'turns' AND "turns_from" IS NOT NULL;--> statement-breakpoint

DELETE FROM "habit_tags" ht
WHERE NOT EXISTS (SELECT 1 FROM "habits" h WHERE h."id" = ht."habit_id" AND h."user_id" = ht."user_id")
   OR NOT EXISTS (SELECT 1 FROM "tags" t WHERE t."id" = ht."tag_id" AND t."user_id" = ht."user_id");--> statement-breakpoint

UPDATE "habit_logs"
SET "completed_at" = CASE WHEN "status" = 'COMPLETED' THEN COALESCE("completed_at", "resolved_at", "created_at") ELSE NULL END
WHERE ("status" = 'COMPLETED') <> ("completed_at" IS NOT NULL);--> statement-breakpoint

DELETE FROM "routine_cheers" WHERE "from_user_id" = "to_user_id";--> statement-breakpoint

DELETE FROM "list_members" lm
USING "projects" p WHERE lm."list_id" = p."id" AND lm."user_id" = p."user_id";--> statement-breakpoint

DELETE FROM "event_members" em
USING "personal_events" e WHERE em."event_id" = e."id" AND em."user_id" = e."user_id";--> statement-breakpoint

DELETE FROM "routine_members" rm
USING "habits" h WHERE rm."habit_id" = h."id" AND rm."user_id" = h."user_id";--> statement-breakpoint

UPDATE "inbox_items" i SET "section_id" = NULL
WHERE i."section_id" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "inbox_sections" s WHERE s."id" = i."section_id" AND s."user_id" = i."user_id");--> statement-breakpoint

UPDATE "inbox_items" i SET "placed_task_id" = NULL
WHERE i."placed_task_id" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "tasks" t WHERE t."id" = i."placed_task_id");--> statement-breakpoint

UPDATE "inbox_items" SET "placed_task_id" = NULL
WHERE "placed_task_id" IS NOT NULL AND "capture_status" <> 'placed';--> statement-breakpoint

DELETE FROM "share_invites" WHERE "expires_at" <= "created_at";--> statement-breakpoint

DELETE FROM "personal_events"
WHERE NOT (
    (substring("month_day", 1, 2) IN ('01','03','05','07','08','10','12'))
    OR (substring("month_day", 1, 2) IN ('04','06','09','11') AND substring("month_day", 4, 2)::int <= 30)
    OR (substring("month_day", 1, 2) = '02' AND substring("month_day", 4, 2)::int <= 29)
);--> statement-breakpoint

DELETE FROM "ai_messages" m
WHERE NOT EXISTS (SELECT 1 FROM "ai_conversations" c WHERE c."id" = m."conversation_id" AND c."user_id" = m."user_id");--> statement-breakpoint

UPDATE "ai_messages" SET "parts" = '[]'::jsonb
WHERE jsonb_typeof("parts") IS DISTINCT FROM 'array';--> statement-breakpoint

UPDATE "ai_conversations" SET "last_stream_id" = NULL, "last_stream_status" = NULL
WHERE ("last_stream_id" IS NULL) <> ("last_stream_status" IS NULL)
   OR ("last_stream_status" IS NOT NULL AND "last_stream_status" NOT IN ('complete', 'failed', 'aborted'));--> statement-breakpoint

DELETE FROM "ai_images" WHERE "bytes" <= 0;--> statement-breakpoint

DELETE FROM "ai_images" img
WHERE ("sent_at" IS NULL AND "created_at" < now() - interval '24 hours'
       AND NOT EXISTS (SELECT 1 FROM "ai_conversations" c WHERE c."id" = img."conversation_id"))
   OR EXISTS (SELECT 1 FROM "ai_conversations" c WHERE c."id" = img."conversation_id" AND c."user_id" <> img."user_id");--> statement-breakpoint

UPDATE "ai_images" SET "pages" = NULL, "width" = 1, "height" = 1
WHERE "media_type" = 'image/webp' AND ("pages" IS NOT NULL OR "width" IS NULL OR "width" <= 0 OR "height" IS NULL OR "height" <= 0);--> statement-breakpoint

UPDATE "ai_images" SET "width" = NULL, "height" = NULL,
    "pages" = CASE WHEN "pages" IS NOT NULL AND ("pages" < 1 OR "pages" > 30) THEN NULL ELSE "pages" END
WHERE "media_type" = 'application/pdf' AND ("width" IS NOT NULL OR "height" IS NOT NULL OR "pages" < 1 OR "pages" > 30);--> statement-breakpoint

DELETE FROM "ai_memory_notes" n
WHERE NOT EXISTS (SELECT 1 FROM "tasks" t WHERE t."id" = n."task_id" AND t."user_id" = n."user_id");--> statement-breakpoint

UPDATE "ai_memory_signals" s SET "task_id" = NULL
WHERE s."task_id" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "tasks" t WHERE t."id" = s."task_id" AND t."user_id" = s."user_id");--> statement-breakpoint

DELETE FROM "ai_memory_signals" WHERE "kind"::text = 'duration';--> statement-breakpoint

DELETE FROM "duration_reports" d
WHERE (d."task_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "tasks" t WHERE t."id" = d."task_id" AND t."user_id" = d."user_id"))
   OR (d."habit_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "habits" h WHERE h."id" = d."habit_id" AND h."user_id" = d."user_id"))
   OR char_length(btrim(d."title")) = 0;--> statement-breakpoint

UPDATE "duration_reports" d SET "project_id" = NULL
WHERE d."project_id" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "projects" p WHERE p."id" = d."project_id" AND p."user_id" = d."user_id");--> statement-breakpoint

DELETE FROM "planning_records" pr
WHERE pr."task_id" IS NULL
   OR NOT EXISTS (SELECT 1 FROM "tasks" t WHERE t."id" = pr."task_id" AND t."user_id" = pr."user_id");--> statement-breakpoint

UPDATE "planning_records" pr SET "project_id" = NULL
WHERE pr."project_id" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "projects" p WHERE p."id" = pr."project_id" AND p."user_id" = pr."user_id");--> statement-breakpoint

UPDATE "ai_memories" m SET "source_conversation_id" = NULL, "source_message_id" = NULL
WHERE m."source_conversation_id" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "ai_conversations" c WHERE c."id" = m."source_conversation_id" AND c."user_id" = m."user_id");--> statement-breakpoint

UPDATE "ai_memories" SET "forgotten_at" = CASE WHEN "status" = 'forgotten' THEN COALESCE("forgotten_at", "updated_at") ELSE NULL END
WHERE ("status" = 'forgotten') <> ("forgotten_at" IS NOT NULL);--> statement-breakpoint

UPDATE "ai_memories" SET "last_seen_on" = "said_on" WHERE "last_seen_on" < "said_on";--> statement-breakpoint
UPDATE "ai_memories" SET "seen_count" = 1 WHERE "seen_count" < 1;--> statement-breakpoint

UPDATE "ai_memories" SET "embedding" = NULL, "embedding_model" = NULL
WHERE ("embedding" IS NULL) <> ("embedding_model" IS NULL);--> statement-breakpoint

DELETE FROM "mutation_dedup" WHERE "result_id" IS NULL;--> statement-breakpoint

UPDATE "devices" SET "endpoint" = NULL, "p256dh" = NULL, "auth" = NULL
WHERE NOT (
    ("endpoint" IS NULL AND "p256dh" IS NULL AND "auth" IS NULL)
    OR ("endpoint" IS NOT NULL AND "p256dh" IS NOT NULL AND "auth" IS NOT NULL)
);--> statement-breakpoint

UPDATE "devices" SET "failure_count" = 0 WHERE "failure_count" < 0;--> statement-breakpoint
UPDATE "devices" SET "kind" = 'computer' WHERE "kind" NOT IN ('phone', 'computer', 'desktop-app');--> statement-breakpoint

UPDATE "data_exports"
SET "completed_at" = CASE WHEN "status" = 'pending' THEN NULL ELSE COALESCE("completed_at", "requested_at") END
WHERE ("status" = 'pending') <> ("completed_at" IS NULL);--> statement-breakpoint

UPDATE "data_exports" SET "bytes" = NULL WHERE "bytes" IS NOT NULL AND "bytes" < 0;--> statement-breakpoint

DELETE FROM "notification_state" ns
WHERE ns."object_type" NOT IN ('task', 'habit', 'event')
   OR (ns."object_type" = 'task' AND NOT EXISTS (SELECT 1 FROM "tasks" t WHERE t."id" = ns."object_id"))
   OR (ns."object_type" = 'habit' AND NOT EXISTS (SELECT 1 FROM "habits" h WHERE h."id" = ns."object_id"))
   OR (ns."object_type" = 'event' AND NOT EXISTS (SELECT 1 FROM "personal_events" e WHERE e."id" = ns."object_id"));--> statement-breakpoint

UPDATE "notification_state" SET "presentation_count" = 0 WHERE "presentation_count" < 0;--> statement-breakpoint

UPDATE "saved_focus_views" SET "preset_key" = "id"::text
WHERE "source" = 'preset' AND "preset_key" IS NULL;--> statement-breakpoint

UPDATE "saved_focus_views" SET "preset_key" = NULL
WHERE "source" <> 'preset' AND "preset_key" IS NOT NULL;--> statement-breakpoint

UPDATE "mcp_connections" SET "revoked_at" = "created_at"
WHERE "revoked_at" IS NOT NULL AND "revoked_at" < "created_at";--> statement-breakpoint

-- ============================================================================
-- PHASE 1: ENUMS & PARENT COMPOSITE UNIQUE KEYS
-- ============================================================================

CREATE TYPE "public"."ai_stream_status" AS ENUM('complete', 'failed', 'aborted');--> statement-breakpoint
CREATE TYPE "public"."assist_avoid_kind" AS ENUM('steps', 'later');--> statement-breakpoint
CREATE TYPE "public"."data_export_status" AS ENUM('pending', 'sent', 'failed');--> statement-breakpoint
CREATE TYPE "public"."derived_signal_kind" AS ENUM('reschedule', 'complete', 'routine', 'slot');--> statement-breakpoint
CREATE TYPE "public"."device_kind" AS ENUM('phone', 'computer', 'desktop-app');--> statement-breakpoint
CREATE TYPE "public"."focus_due_window" AS ENUM('overdue', 'today', 'this_week', 'this_month');--> statement-breakpoint
CREATE TYPE "public"."focus_sort_mode" AS ENUM('smart', 'priority', 'manual');--> statement-breakpoint
CREATE TYPE "public"."mcp_scope" AS ENUM('cadence:read', 'cadence:capture', 'cadence:write');--> statement-breakpoint
CREATE TYPE "public"."planning_kind" AS ENUM('slot', 'steps', 'later');--> statement-breakpoint
CREATE TYPE "public"."planning_outcome" AS ENUM('chosen', 'declined');--> statement-breakpoint
CREATE TYPE "public"."routine_mark_status" AS ENUM('COMPLETED', 'SKIPPED');--> statement-breakpoint
CREATE TYPE "public"."routine_schedule_mode" AS ENUM('simple', 'steps', 'times');--> statement-breakpoint
CREATE TYPE "public"."time_of_day" AS ENUM('early', 'morning', 'afternoon', 'evening', 'late');--> statement-breakpoint
CREATE TYPE "public"."weekday_code" AS ENUM('MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU');--> statement-breakpoint

ALTER TABLE "ai_memory_signals" ALTER COLUMN "kind" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."memory_signal_kind";--> statement-breakpoint
CREATE TYPE "public"."memory_signal_kind" AS ENUM('reschedule', 'complete', 'routine');--> statement-breakpoint
ALTER TABLE "ai_memory_signals" ALTER COLUMN "kind" SET DATA TYPE "public"."memory_signal_kind" USING "kind"::"public"."memory_signal_kind";--> statement-breakpoint

ALTER TABLE "projects" ADD CONSTRAINT "projects_id_user_unique" UNIQUE("id","user_id");--> statement-breakpoint
ALTER TABLE "task_sections" ADD CONSTRAINT "task_sections_id_user_unique" UNIQUE("id","user_id");--> statement-breakpoint
ALTER TABLE "task_sections" ADD CONSTRAINT "task_sections_id_project_user_unique" UNIQUE("id","project_id","user_id");--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_id_user_unique" UNIQUE("id","user_id");--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_id_user_unique" UNIQUE("id","user_id");--> statement-breakpoint
ALTER TABLE "task_notes" ADD CONSTRAINT "task_notes_task_user_unique" UNIQUE("task_id","user_id");--> statement-breakpoint
ALTER TABLE "inbox_sections" ADD CONSTRAINT "inbox_sections_id_user_unique" UNIQUE("id","user_id");--> statement-breakpoint
ALTER TABLE "inbox_items" ADD CONSTRAINT "inbox_items_id_user_unique" UNIQUE("id","user_id");--> statement-breakpoint
ALTER TABLE "habits" ADD CONSTRAINT "habits_id_user_unique" UNIQUE("id","user_id");--> statement-breakpoint
ALTER TABLE "habit_logs" ADD CONSTRAINT "habit_logs_id_habit_unique" UNIQUE("id","habit_id");--> statement-breakpoint
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_id_user_unique" UNIQUE("id","user_id");--> statement-breakpoint
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_id_convo_user_unique" UNIQUE("id","conversation_id","user_id");--> statement-breakpoint
ALTER TABLE "devices" ADD CONSTRAINT "devices_id_user_unique" UNIQUE("id","user_id");--> statement-breakpoint
ALTER TABLE "saved_focus_views" ADD CONSTRAINT "saved_focus_views_id_user_unique" UNIQUE("id","user_id");--> statement-breakpoint

-- ============================================================================
-- PHASE 2: ADD NEW SCALAR COLUMNS & BACKFILL BEFORE DROPPING OLD ONES
-- ============================================================================

-- 2.1 habits.schedule_mode + unique key for supertype/subtype FKs
ALTER TABLE "habits" ADD COLUMN "schedule_mode" "routine_schedule_mode" DEFAULT 'simple' NOT NULL;--> statement-breakpoint
UPDATE "habits" SET "schedule_mode" = CASE
    WHEN "times" IS NOT NULL AND jsonb_typeof("times") = 'array' AND jsonb_array_length("times") >= 2 THEN 'times'::"routine_schedule_mode"
    WHEN "steps" IS NOT NULL AND jsonb_typeof("steps") = 'array' AND jsonb_array_length("steps") >= 1 THEN 'steps'::"routine_schedule_mode"
    ELSE 'simple'::"routine_schedule_mode"
END;--> statement-breakpoint
ALTER TABLE "habits" ADD CONSTRAINT "habits_id_mode_unique" UNIQUE("id","schedule_mode");--> statement-breakpoint
UPDATE "habits" SET "target_time" = NULL WHERE "schedule_mode" = 'times';--> statement-breakpoint

-- 2.2 ai_conversations: draft flag, learn, memory_cursor, typed last_stream_status
ALTER TABLE "ai_conversations" ADD COLUMN "learn" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_conversations" ADD COLUMN "memory_cursor" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ai_conversations" ADD COLUMN "is_draft" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "ai_conversations" SET
    "learn" = COALESCE(("metadata" ->> 'learn')::boolean, true),
    "memory_cursor" = CASE
        WHEN "metadata" ->> 'memoryCursor' ~ '^\d{4}-\d{2}-\d{2}T' THEN ("metadata" ->> 'memoryCursor')::timestamptz
        ELSE NULL
    END;--> statement-breakpoint

-- Create draft conversations for any remaining active ai_images referencing a missing conversation
INSERT INTO "ai_conversations" ("id", "user_id", "is_draft")
SELECT DISTINCT img."conversation_id", img."user_id", true
FROM "ai_images" img
WHERE NOT EXISTS (SELECT 1 FROM "ai_conversations" c WHERE c."id" = img."conversation_id")
ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint

-- 2.3 ai_messages: typed metadata columns
ALTER TABLE "ai_messages" ADD COLUMN "client_message_id" text;--> statement-breakpoint
ALTER TABLE "ai_messages" ADD COLUMN "turn_context" text;--> statement-breakpoint
ALTER TABLE "ai_messages" ADD COLUMN "model" text;--> statement-breakpoint
ALTER TABLE "ai_messages" ADD COLUMN "served_model" text;--> statement-breakpoint
ALTER TABLE "ai_messages" ADD COLUMN "prompt_hash" text;--> statement-breakpoint
ALTER TABLE "ai_messages" ADD COLUMN "input_tokens" integer;--> statement-breakpoint
ALTER TABLE "ai_messages" ADD COLUMN "output_tokens" integer;--> statement-breakpoint
ALTER TABLE "ai_messages" ADD COLUMN "total_tokens" integer;--> statement-breakpoint
ALTER TABLE "ai_messages" ADD COLUMN "reasoning_tokens" integer;--> statement-breakpoint
ALTER TABLE "ai_messages" ADD COLUMN "cached_input_tokens" integer;--> statement-breakpoint
ALTER TABLE "ai_messages" ADD COLUMN "cost_usd" numeric(12, 8);--> statement-breakpoint
ALTER TABLE "ai_messages" ADD COLUMN "title_model" text;--> statement-breakpoint
ALTER TABLE "ai_messages" ADD COLUMN "title_served_model" text;--> statement-breakpoint
ALTER TABLE "ai_messages" ADD COLUMN "title_input_tokens" integer;--> statement-breakpoint
ALTER TABLE "ai_messages" ADD COLUMN "title_output_tokens" integer;--> statement-breakpoint
ALTER TABLE "ai_messages" ADD COLUMN "title_cost_usd" numeric(12, 8);--> statement-breakpoint

UPDATE "ai_messages" SET
    "client_message_id" = "metadata" ->> 'clientMessageId',
    "turn_context" = "metadata" ->> 'turnContext',
    "model" = "metadata" ->> 'model',
    "served_model" = "metadata" ->> 'servedModel',
    "prompt_hash" = "metadata" ->> 'promptHash',
    "input_tokens" = GREATEST(0, NULLIF("metadata" -> 'totalUsage' ->> 'inputTokens', '')::int),
    "output_tokens" = GREATEST(0, NULLIF("metadata" -> 'totalUsage' ->> 'outputTokens', '')::int),
    "total_tokens" = GREATEST(0, NULLIF("metadata" -> 'totalUsage' ->> 'totalTokens', '')::int),
    "reasoning_tokens" = GREATEST(0, NULLIF("metadata" -> 'totalUsage' ->> 'reasoningTokens', '')::int),
    "cached_input_tokens" = GREATEST(0, NULLIF("metadata" -> 'totalUsage' ->> 'cachedInputTokens', '')::int),
    "cost_usd" = GREATEST(0, NULLIF("metadata" ->> 'costUsd', '')::numeric),
    "title_model" = "metadata" -> 'titleSpend' ->> 'model',
    "title_served_model" = "metadata" -> 'titleSpend' ->> 'servedModel',
    "title_input_tokens" = GREATEST(0, NULLIF("metadata" -> 'titleSpend' ->> 'inputTokens', '')::int),
    "title_output_tokens" = GREATEST(0, NULLIF("metadata" -> 'titleSpend' ->> 'outputTokens', '')::int),
    "title_cost_usd" = GREATEST(0, NULLIF("metadata" -> 'titleSpend' ->> 'costUsd', '')::numeric);--> statement-breakpoint

-- 2.4 ai_memories: typed value columns + split polymorphic source_message_id
ALTER TABLE "ai_memories" ADD COLUMN "scrubbed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ai_memories" ADD COLUMN "forget_label" text;--> statement-breakpoint
ALTER TABLE "ai_memories" ADD COLUMN "derived_group_key" text;--> statement-breakpoint
ALTER TABLE "ai_memories" ADD COLUMN "avoid_offer" "assist_avoid_kind";--> statement-breakpoint
ALTER TABLE "ai_memories" ADD COLUMN "when_about" text;--> statement-breakpoint
ALTER TABLE "ai_memories" ADD COLUMN "derived_signal_kind" "derived_signal_kind";--> statement-breakpoint
ALTER TABLE "ai_memories" ADD COLUMN "derived_bucket" text;--> statement-breakpoint
ALTER TABLE "ai_memories" ADD COLUMN "derived_numerator" integer;--> statement-breakpoint
ALTER TABLE "ai_memories" ADD COLUMN "derived_denominator" integer;--> statement-breakpoint
ALTER TABLE "ai_memories" ADD COLUMN "derived_sample_count" integer;--> statement-breakpoint
ALTER TABLE "ai_memories" ADD COLUMN "derived_median_minutes" integer;--> statement-breakpoint
ALTER TABLE "ai_memories" ADD COLUMN "derived_window_from" date;--> statement-breakpoint
ALTER TABLE "ai_memories" ADD COLUMN "derived_window_to" date;--> statement-breakpoint
ALTER TABLE "ai_memories" ADD COLUMN "source_note_task_id" uuid;--> statement-breakpoint

UPDATE "ai_memories" m SET
    "source_note_task_id" = CASE
        WHEN m."source" = 'note' AND m."source_message_id" ~ '^[0-9a-f-]{36}$'
             AND EXISTS (SELECT 1 FROM "task_notes" n WHERE n."task_id" = m."source_message_id"::uuid AND n."user_id" = m."user_id")
        THEN m."source_message_id"::uuid ELSE NULL END,
    "source_message_id" = CASE
        WHEN m."source" IN ('chat', 'backfill') AND m."source_conversation_id" IS NOT NULL
             AND EXISTS (SELECT 1 FROM "ai_messages" msg WHERE msg."id" = m."source_message_id" AND msg."conversation_id" = m."source_conversation_id" AND msg."user_id" = m."user_id")
        THEN m."source_message_id" ELSE NULL END,
    "scrubbed_at" = CASE WHEN m."value" ->> 'scrubbed' = 'true' THEN COALESCE(m."forgotten_at", now()) ELSE NULL END,
    "forget_label" = m."value" ->> 'label',
    "derived_group_key" = m."value" ->> 'group',
    "avoid_offer" = CASE WHEN m."value" ->> 'avoid' IN ('steps', 'later') THEN (m."value" ->> 'avoid')::"assist_avoid_kind" ELSE NULL END,
    "when_about" = m."value" -> 'when' ->> 'about',
    "derived_signal_kind" = CASE WHEN m."value" ->> 'signal' IN ('reschedule', 'complete', 'routine', 'slot') THEN (m."value" ->> 'signal')::"derived_signal_kind" ELSE NULL END,
    "derived_bucket" = m."value" ->> 'bucket',
    "derived_numerator" = NULLIF(m."value" ->> 'numerator', '')::int,
    "derived_denominator" = NULLIF(m."value" ->> 'denominator', '')::int,
    "derived_sample_count" = NULLIF(m."value" ->> 'n', '')::int,
    "derived_median_minutes" = NULLIF(m."value" ->> 'medianMinutes', '')::int,
    "derived_window_from" = NULLIF(m."value" ->> 'from', '')::date,
    "derived_window_to" = NULLIF(m."value" ->> 'to', '')::date;--> statement-breakpoint

-- 2.5 notification_state: exclusive-arc typed FK columns
ALTER TABLE "notification_state" ADD COLUMN "task_id" uuid;--> statement-breakpoint
ALTER TABLE "notification_state" ADD COLUMN "habit_id" uuid;--> statement-breakpoint
ALTER TABLE "notification_state" ADD COLUMN "event_id" uuid;--> statement-breakpoint
UPDATE "notification_state" SET
    "task_id" = CASE WHEN "object_type" = 'task' THEN "object_id" ELSE NULL END,
    "habit_id" = CASE WHEN "object_type" = 'habit' THEN "object_id" ELSE NULL END,
    "event_id" = CASE WHEN "object_type" = 'event' THEN "object_id" ELSE NULL END;--> statement-breakpoint

-- 2.6 saved_focus_views: typed scalar columns
ALTER TABLE "saved_focus_views" ADD COLUMN "needs_date" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "saved_focus_views" ADD COLUMN "needs_project" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "saved_focus_views" ADD COLUMN "priority_min" smallint;--> statement-breakpoint
ALTER TABLE "saved_focus_views" ADD COLUMN "effort_min" smallint;--> statement-breakpoint
ALTER TABLE "saved_focus_views" ADD COLUMN "effort_max" smallint;--> statement-breakpoint
ALTER TABLE "saved_focus_views" ADD COLUMN "duration_max_minutes" integer;--> statement-breakpoint
ALTER TABLE "saved_focus_views" ADD COLUMN "due_window" "focus_due_window";--> statement-breakpoint
ALTER TABLE "saved_focus_views" ADD COLUMN "waiting_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "saved_focus_views" ADD COLUMN "missing_structure_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "saved_focus_views" ADD COLUMN "sort_mode" "focus_sort_mode" DEFAULT 'smart' NOT NULL;--> statement-breakpoint

UPDATE "saved_focus_views" SET
    "needs_date" = COALESCE(("definition" ->> 'needsDate')::boolean, false),
    "needs_project" = COALESCE(("definition" ->> 'needsProject')::boolean, false),
    "priority_min" = CASE WHEN ("definition" ->> 'priorityMin') ~ '^[0-4]$' THEN ("definition" ->> 'priorityMin')::smallint ELSE NULL END,
    "effort_min" = CASE WHEN ("definition" ->> 'effortMin') ~ '^[1-3]$' THEN ("definition" ->> 'effortMin')::smallint ELSE NULL END,
    "effort_max" = CASE WHEN ("definition" ->> 'effortMax') ~ '^[1-3]$' THEN ("definition" ->> 'effortMax')::smallint ELSE NULL END,
    "duration_max_minutes" = CASE WHEN ("definition" ->> 'durationMaxMinutes') ~ '^[1-9][0-9]*$' THEN ("definition" ->> 'durationMaxMinutes')::int ELSE NULL END,
    "due_window" = CASE WHEN ("definition" ->> 'dueWindow') IN ('overdue','today','this_week','this_month') THEN ("definition" ->> 'dueWindow')::"focus_due_window" ELSE NULL END,
    "waiting_only" = COALESCE(("definition" ->> 'waitingOnly')::boolean, false),
    "missing_structure_only" = COALESCE(("definition" ->> 'missingStructureOnly')::boolean, false),
    "sort_mode" = CASE WHEN ("definition" ->> 'sortMode') IN ('smart','priority','manual') THEN ("definition" ->> 'sortMode')::"focus_sort_mode" ELSE 'smart'::"focus_sort_mode" END;--> statement-breakpoint

UPDATE "saved_focus_views" SET "effort_min" = NULL, "effort_max" = NULL
WHERE "effort_min" IS NOT NULL AND "effort_max" IS NOT NULL AND "effort_min" > "effort_max";--> statement-breakpoint

-- 2.7 usage_events: typed 6-column vocabulary
ALTER TABLE "usage_events" ADD COLUMN "surface" text;--> statement-breakpoint
ALTER TABLE "usage_events" ADD COLUMN "object_type" text;--> statement-breakpoint
ALTER TABLE "usage_events" ADD COLUMN "input_method" text;--> statement-breakpoint
ALTER TABLE "usage_events" ADD COLUMN "outcome" text;--> statement-breakpoint
ALTER TABLE "usage_events" ADD COLUMN "route" text;--> statement-breakpoint
ALTER TABLE "usage_events" ADD COLUMN "task_id" uuid;--> statement-breakpoint

UPDATE "usage_events" SET
    "surface" = "metadata" ->> 'surface',
    "object_type" = "metadata" ->> 'object_type',
    "input_method" = "metadata" ->> 'input_method',
    "outcome" = "metadata" ->> 'outcome',
    "route" = "metadata" ->> 'route',
    "task_id" = CASE WHEN "metadata" ->> 'taskId' ~ '^[0-9a-f-]{36}$' THEN ("metadata" ->> 'taskId')::uuid ELSE NULL END;--> statement-breakpoint

-- ============================================================================
-- PHASE 3: CREATE 16 NORMALIZED CHILD TABLES + RLS + BACKFILL
-- ============================================================================

CREATE TABLE "habit_steps" (
	"habit_id" uuid NOT NULL,
	"schedule_mode" "routine_schedule_mode" DEFAULT 'steps' NOT NULL,
	"step_key" text NOT NULL,
	"title" text NOT NULL,
	"sort_order" integer NOT NULL,
	CONSTRAINT "habit_steps_habit_id_step_key_pk" PRIMARY KEY("habit_id","step_key"),
	CONSTRAINT "habit_steps_habit_order_unique" UNIQUE("habit_id","sort_order"),
	CONSTRAINT "habit_steps_habit_mode_fk" FOREIGN KEY ("habit_id","schedule_mode") REFERENCES "public"."habits"("id","schedule_mode") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "habit_steps_mode_check" CHECK (schedule_mode = 'steps'),
	CONSTRAINT "habit_steps_key_len_check" CHECK (char_length(step_key) BETWEEN 1 AND 64),
	CONSTRAINT "habit_steps_title_len_check" CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
	CONSTRAINT "habit_steps_order_check" CHECK (sort_order >= 0)
);--> statement-breakpoint
ALTER TABLE "habit_steps" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

CREATE TABLE "habit_times" (
	"habit_id" uuid NOT NULL,
	"schedule_mode" "routine_schedule_mode" DEFAULT 'times' NOT NULL,
	"wall_time" text NOT NULL,
	CONSTRAINT "habit_times_habit_id_wall_time_pk" PRIMARY KEY("habit_id","wall_time"),
	CONSTRAINT "habit_times_habit_mode_fk" FOREIGN KEY ("habit_id","schedule_mode") REFERENCES "public"."habits"("id","schedule_mode") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "habit_times_mode_check" CHECK (schedule_mode = 'times'),
	CONSTRAINT "habit_times_wall_time_check" CHECK (wall_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);--> statement-breakpoint
ALTER TABLE "habit_times" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

CREATE TABLE "habit_weekday_times" (
	"habit_id" uuid NOT NULL,
	"schedule_mode" "routine_schedule_mode" DEFAULT 'simple' NOT NULL,
	"weekday" "weekday_code" NOT NULL,
	"wall_time" text,
	CONSTRAINT "habit_weekday_times_habit_id_weekday_pk" PRIMARY KEY("habit_id","weekday"),
	CONSTRAINT "habit_weekday_times_habit_mode_fk" FOREIGN KEY ("habit_id","schedule_mode") REFERENCES "public"."habits"("id","schedule_mode") ON DELETE cascade ON UPDATE cascade,
	CONSTRAINT "habit_weekday_times_mode_check" CHECK (schedule_mode <> 'times'),
	CONSTRAINT "habit_weekday_times_wall_time_check" CHECK (wall_time IS NULL OR wall_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);--> statement-breakpoint
ALTER TABLE "habit_weekday_times" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

CREATE TABLE "habit_turn_order" (
	"habit_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"user_id" uuid NOT NULL,
	CONSTRAINT "habit_turn_order_habit_id_position_pk" PRIMARY KEY("habit_id","position"),
	CONSTRAINT "habit_turn_order_habit_user_unique" UNIQUE("habit_id","user_id"),
	CONSTRAINT "habit_turn_order_habit_id_habits_id_fk" FOREIGN KEY ("habit_id") REFERENCES "public"."habits"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "habit_turn_order_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "habit_turn_order_position_check" CHECK (position >= 0)
);--> statement-breakpoint
CREATE INDEX "habit_turn_order_user_idx" ON "habit_turn_order" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "habit_turn_order" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

CREATE TABLE "habit_log_steps" (
	"habit_log_id" uuid NOT NULL,
	"habit_id" uuid NOT NULL,
	"step_key" text NOT NULL,
	"status" "routine_mark_status" NOT NULL,
	CONSTRAINT "habit_log_steps_habit_log_id_step_key_pk" PRIMARY KEY("habit_log_id","step_key"),
	CONSTRAINT "habit_log_steps_log_habit_fk" FOREIGN KEY ("habit_log_id","habit_id") REFERENCES "public"."habit_logs"("id","habit_id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "habit_log_steps_habit_step_fk" FOREIGN KEY ("habit_id","step_key") REFERENCES "public"."habit_steps"("habit_id","step_key") ON DELETE cascade ON UPDATE cascade
);--> statement-breakpoint
ALTER TABLE "habit_log_steps" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

CREATE TABLE "habit_log_time_marks" (
	"habit_log_id" uuid NOT NULL,
	"habit_id" uuid NOT NULL,
	"wall_time" text NOT NULL,
	"status" "routine_mark_status" NOT NULL,
	"marked_at" timestamp with time zone,
	CONSTRAINT "habit_log_time_marks_habit_log_id_wall_time_pk" PRIMARY KEY("habit_log_id","wall_time"),
	CONSTRAINT "habit_log_time_marks_log_habit_fk" FOREIGN KEY ("habit_log_id","habit_id") REFERENCES "public"."habit_logs"("id","habit_id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "habit_log_time_marks_habit_time_fk" FOREIGN KEY ("habit_id","wall_time") REFERENCES "public"."habit_times"("habit_id","wall_time") ON DELETE cascade ON UPDATE cascade
);--> statement-breakpoint
CREATE INDEX "habit_log_time_marks_habit_time_idx" ON "habit_log_time_marks" USING btree ("habit_id","wall_time");--> statement-breakpoint
ALTER TABLE "habit_log_time_marks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

CREATE TABLE "inbox_item_suggestions" (
	"inbox_item_id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"project_id" uuid,
	"section_id" uuid,
	"placement_model" text,
	"placement_probability" real,
	"placement_cost_usd" numeric(12, 8),
	"placement_ms" integer,
	"priority" smallint,
	"priority_model" text,
	"priority_probability" real,
	"effort" smallint,
	"effort_model" text,
	"effort_probability" real,
	"override_title" text,
	"override_project_id" uuid,
	"override_section_id" uuid,
	CONSTRAINT "inbox_item_suggestions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "inbox_item_suggestions_item_user_fk" FOREIGN KEY ("inbox_item_id","user_id") REFERENCES "public"."inbox_items"("id","user_id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "inbox_item_suggestions_project_user_fk" FOREIGN KEY ("project_id","user_id") REFERENCES "public"."projects"("id","user_id") ON DELETE SET NULL ("project_id") ON UPDATE cascade,
	CONSTRAINT "inbox_item_suggestions_section_project_user_fk" FOREIGN KEY ("section_id","project_id","user_id") REFERENCES "public"."task_sections"("id","project_id","user_id") ON DELETE SET NULL ("section_id") ON UPDATE cascade,
	CONSTRAINT "inbox_item_suggestions_override_project_user_fk" FOREIGN KEY ("override_project_id","user_id") REFERENCES "public"."projects"("id","user_id") ON DELETE SET NULL ("override_project_id") ON UPDATE cascade,
	CONSTRAINT "inbox_item_suggestions_override_section_project_user_fk" FOREIGN KEY ("override_section_id","override_project_id","user_id") REFERENCES "public"."task_sections"("id","project_id","user_id") ON DELETE SET NULL ("override_section_id") ON UPDATE cascade,
	CONSTRAINT "inbox_item_suggestions_placement_prob_check" CHECK (placement_probability IS NULL OR (placement_probability >= 0 AND placement_probability <= 1)),
	CONSTRAINT "inbox_item_suggestions_placement_cost_check" CHECK (placement_cost_usd IS NULL OR placement_cost_usd >= 0),
	CONSTRAINT "inbox_item_suggestions_placement_ms_check" CHECK (placement_ms IS NULL OR placement_ms >= 0),
	CONSTRAINT "inbox_item_suggestions_priority_check" CHECK (priority IS NULL OR priority BETWEEN 1 AND 4),
	CONSTRAINT "inbox_item_suggestions_priority_prob_check" CHECK (priority_probability IS NULL OR (priority_probability >= 0 AND priority_probability <= 1)),
	CONSTRAINT "inbox_item_suggestions_effort_check" CHECK (effort IS NULL OR effort BETWEEN 1 AND 3),
	CONSTRAINT "inbox_item_suggestions_effort_prob_check" CHECK (effort_probability IS NULL OR (effort_probability >= 0 AND effort_probability <= 1))
);--> statement-breakpoint
CREATE INDEX "inbox_item_suggestions_user_idx" ON "inbox_item_suggestions" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "inbox_item_suggestions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

CREATE TABLE "inbox_item_override_tags" (
	"inbox_item_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	CONSTRAINT "inbox_item_override_tags_inbox_item_id_tag_id_pk" PRIMARY KEY("inbox_item_id","tag_id"),
	CONSTRAINT "inbox_item_override_tags_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "inbox_item_override_tags_item_user_fk" FOREIGN KEY ("inbox_item_id","user_id") REFERENCES "public"."inbox_items"("id","user_id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "inbox_item_override_tags_tag_user_fk" FOREIGN KEY ("tag_id","user_id") REFERENCES "public"."tags"("id","user_id") ON DELETE cascade ON UPDATE no action
);--> statement-breakpoint
ALTER TABLE "inbox_item_override_tags" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

CREATE TABLE "inbox_item_dismissed_entities" (
	"inbox_item_id" uuid NOT NULL,
	"entity_id" text NOT NULL,
	CONSTRAINT "inbox_item_dismissed_entities_inbox_item_id_entity_id_pk" PRIMARY KEY("inbox_item_id","entity_id"),
	CONSTRAINT "inbox_item_dismissed_entities_inbox_item_id_inbox_items_id_fk" FOREIGN KEY ("inbox_item_id") REFERENCES "public"."inbox_items"("id") ON DELETE cascade ON UPDATE no action
);--> statement-breakpoint
ALTER TABLE "inbox_item_dismissed_entities" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

CREATE TABLE "ai_memory_note_lines" (
	"user_id" uuid NOT NULL,
	"task_id" uuid NOT NULL,
	"line_hash" text NOT NULL,
	CONSTRAINT "ai_memory_note_lines_user_id_task_id_line_hash_pk" PRIMARY KEY("user_id","task_id","line_hash"),
	CONSTRAINT "ai_memory_note_lines_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "ai_memory_note_lines_note_fk" FOREIGN KEY ("user_id","task_id") REFERENCES "public"."ai_memory_notes"("user_id","task_id") ON DELETE cascade ON UPDATE no action
);--> statement-breakpoint
ALTER TABLE "ai_memory_note_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

CREATE TABLE "ai_memory_when_buckets" (
	"memory_id" uuid NOT NULL,
	"bucket" "time_of_day" NOT NULL,
	CONSTRAINT "ai_memory_when_buckets_memory_id_bucket_pk" PRIMARY KEY("memory_id","bucket"),
	CONSTRAINT "ai_memory_when_buckets_memory_id_ai_memories_id_fk" FOREIGN KEY ("memory_id") REFERENCES "public"."ai_memories"("id") ON DELETE cascade ON UPDATE no action
);--> statement-breakpoint
ALTER TABLE "ai_memory_when_buckets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

CREATE TABLE "mcp_connection_scopes" (
	"connection_id" uuid NOT NULL,
	"scope" "mcp_scope" NOT NULL,
	CONSTRAINT "mcp_connection_scopes_connection_id_scope_pk" PRIMARY KEY("connection_id","scope"),
	CONSTRAINT "mcp_connection_scopes_connection_id_mcp_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."mcp_connections"("id") ON DELETE cascade ON UPDATE no action
);--> statement-breakpoint
ALTER TABLE "mcp_connection_scopes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

CREATE TABLE "planning_record_feasible_buckets" (
	"planning_record_id" uuid NOT NULL,
	"bucket" "time_of_day" NOT NULL,
	"is_chosen" boolean DEFAULT false NOT NULL,
	CONSTRAINT "planning_record_feasible_buckets_planning_record_id_bucket_pk" PRIMARY KEY("planning_record_id","bucket"),
	CONSTRAINT "planning_record_feasible_buckets_planning_record_id_planning_records_id_fk" FOREIGN KEY ("planning_record_id") REFERENCES "public"."planning_records"("id") ON DELETE cascade ON UPDATE no action
);--> statement-breakpoint
CREATE UNIQUE INDEX "planning_record_one_chosen_idx" ON "planning_record_feasible_buckets" USING btree ("planning_record_id") WHERE "planning_record_feasible_buckets"."is_chosen";--> statement-breakpoint
ALTER TABLE "planning_record_feasible_buckets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

CREATE TABLE "saved_focus_view_states" (
	"focus_view_id" uuid NOT NULL,
	"state" "task_state" NOT NULL,
	CONSTRAINT "saved_focus_view_states_focus_view_id_state_pk" PRIMARY KEY("focus_view_id","state"),
	CONSTRAINT "saved_focus_view_states_focus_view_id_saved_focus_views_id_fk" FOREIGN KEY ("focus_view_id") REFERENCES "public"."saved_focus_views"("id") ON DELETE cascade ON UPDATE no action
);--> statement-breakpoint
ALTER TABLE "saved_focus_view_states" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

CREATE TABLE "saved_focus_view_projects" (
	"focus_view_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	CONSTRAINT "saved_focus_view_projects_focus_view_id_project_id_pk" PRIMARY KEY("focus_view_id","project_id"),
	CONSTRAINT "saved_focus_view_projects_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "saved_focus_view_projects_view_user_fk" FOREIGN KEY ("focus_view_id","user_id") REFERENCES "public"."saved_focus_views"("id","user_id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "saved_focus_view_projects_project_user_fk" FOREIGN KEY ("project_id","user_id") REFERENCES "public"."projects"("id","user_id") ON DELETE cascade ON UPDATE no action
);--> statement-breakpoint
ALTER TABLE "saved_focus_view_projects" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

CREATE TABLE "saved_focus_view_tags" (
	"focus_view_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	CONSTRAINT "saved_focus_view_tags_focus_view_id_tag_id_pk" PRIMARY KEY("focus_view_id","tag_id"),
	CONSTRAINT "saved_focus_view_tags_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "saved_focus_view_tags_view_user_fk" FOREIGN KEY ("focus_view_id","user_id") REFERENCES "public"."saved_focus_views"("id","user_id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "saved_focus_view_tags_tag_user_fk" FOREIGN KEY ("tag_id","user_id") REFERENCES "public"."tags"("id","user_id") ON DELETE cascade ON UPDATE no action
);--> statement-breakpoint
ALTER TABLE "saved_focus_view_tags" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

-- Backfill all 16 normalized child tables
INSERT INTO "habit_steps" ("habit_id", "step_key", "title", "sort_order")
SELECT h."id", elem ->> 'id', btrim(elem ->> 'title'), (ord - 1)::int
FROM "habits" h
CROSS JOIN LATERAL jsonb_array_elements(h."steps") WITH ORDINALITY AS t(elem, ord)
WHERE h."schedule_mode" = 'steps'
  AND char_length(COALESCE(elem ->> 'id', '')) BETWEEN 1 AND 64
  AND char_length(btrim(COALESCE(elem ->> 'title', ''))) BETWEEN 1 AND 200
ON CONFLICT DO NOTHING;--> statement-breakpoint

INSERT INTO "habit_times" ("habit_id", "wall_time")
SELECT h."id", t
FROM "habits" h
CROSS JOIN LATERAL jsonb_array_elements_text(h."times") AS t
WHERE h."schedule_mode" = 'times' AND t ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
ON CONFLICT DO NOTHING;--> statement-breakpoint

INSERT INTO "habit_weekday_times" ("habit_id", "schedule_mode", "weekday", "wall_time")
SELECT h."id", h."schedule_mode", kv.key::"weekday_code",
       CASE WHEN kv.value ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN kv.value ELSE NULL END
FROM "habits" h
CROSS JOIN LATERAL jsonb_each_text(h."target_times") AS kv
WHERE h."target_times" IS NOT NULL
  AND h."schedule_mode" <> 'times'
  AND kv.key IN ('MO','TU','WE','TH','FR','SA','SU')
ON CONFLICT DO NOTHING;--> statement-breakpoint

INSERT INTO "habit_turn_order" ("habit_id", "position", "user_id")
SELECT h."id", (ord - 1)::int, uid
FROM "habits" h
CROSS JOIN LATERAL unnest(h."turn_order") WITH ORDINALITY AS t(uid, ord)
WHERE h."share_mode" = 'turns'
  AND h."turn_order" IS NOT NULL
  AND (
      uid = h."user_id"
      OR EXISTS (SELECT 1 FROM "routine_members" m WHERE m."habit_id" = h."id" AND m."user_id" = uid AND m."role" = 'edit')
  )
ON CONFLICT DO NOTHING;--> statement-breakpoint

INSERT INTO "habit_log_steps" ("habit_log_id", "habit_id", "step_key", "status")
SELECT l."id", l."habit_id", kv.key, kv.value::"routine_mark_status"
FROM "habit_logs" l
CROSS JOIN LATERAL jsonb_each_text(l."step_status") AS kv
JOIN "habit_steps" s ON s."habit_id" = l."habit_id" AND s."step_key" = kv.key
WHERE l."step_status" IS NOT NULL AND kv.value IN ('COMPLETED', 'SKIPPED')
ON CONFLICT DO NOTHING;--> statement-breakpoint

INSERT INTO "habit_log_time_marks" ("habit_log_id", "habit_id", "wall_time", "status", "marked_at")
SELECT l."id", l."habit_id", kv.key, (kv.value ->> 'status')::"routine_mark_status",
       CASE WHEN kv.value ->> 'at' ~ '^\d{4}-\d{2}-\d{2}T' THEN (kv.value ->> 'at')::timestamptz ELSE NULL END
FROM "habit_logs" l
CROSS JOIN LATERAL jsonb_each(l."time_marks") AS kv
JOIN "habit_times" ht ON ht."habit_id" = l."habit_id" AND ht."wall_time" = kv.key
WHERE l."time_marks" IS NOT NULL AND (kv.value ->> 'status') IN ('COMPLETED', 'SKIPPED')
ON CONFLICT DO NOTHING;--> statement-breakpoint

INSERT INTO "inbox_item_suggestions" (
    "inbox_item_id", "user_id", "project_id", "section_id",
    "placement_model", "placement_probability", "placement_cost_usd", "placement_ms",
    "priority", "priority_model", "priority_probability",
    "effort", "effort_model", "effort_probability",
    "override_title", "override_project_id", "override_section_id"
)
SELECT i."id", i."user_id", p."id", s."id",
       i."analysis" -> 'suggestedPlacement' ->> 'model',
       LEAST(GREATEST(NULLIF(i."analysis" -> 'suggestedPlacement' ->> 'probability', '')::real, 0), 1),
       GREATEST(NULLIF(i."analysis" -> 'suggestedPlacement' ->> 'costUsd', '')::numeric, 0),
       GREATEST(NULLIF(i."analysis" -> 'suggestedPlacement' ->> 'ms', '')::int, 0),
       CASE WHEN (i."analysis" -> 'suggestedPriority' ->> 'priority') ~ '^[1-4]$' THEN (i."analysis" -> 'suggestedPriority' ->> 'priority')::smallint ELSE NULL END,
       i."analysis" -> 'suggestedPriority' ->> 'model',
       LEAST(GREATEST(NULLIF(i."analysis" -> 'suggestedPriority' ->> 'probability', '')::real, 0), 1),
       CASE WHEN (i."analysis" -> 'suggestedEffort' ->> 'effort') ~ '^[1-3]$' THEN (i."analysis" -> 'suggestedEffort' ->> 'effort')::smallint ELSE NULL END,
       i."analysis" -> 'suggestedEffort' ->> 'model',
       LEAST(GREATEST(NULLIF(i."analysis" -> 'suggestedEffort' ->> 'probability', '')::real, 0), 1),
       i."analysis" -> 'userOverrides' ->> 'title',
       op."id", os."id"
FROM "inbox_items" i
LEFT JOIN "projects" p ON p."id" = CASE WHEN (i."analysis" -> 'suggestedPlacement' ->> 'projectId') ~ '^[0-9a-f-]{36}$' THEN (i."analysis" -> 'suggestedPlacement' ->> 'projectId')::uuid ELSE NULL END AND p."user_id" = i."user_id"
LEFT JOIN "task_sections" s ON s."id" = CASE WHEN (i."analysis" -> 'suggestedPlacement' ->> 'sectionId') ~ '^[0-9a-f-]{36}$' THEN (i."analysis" -> 'suggestedPlacement' ->> 'sectionId')::uuid ELSE NULL END AND s."project_id" = p."id" AND s."user_id" = i."user_id"
LEFT JOIN "projects" op ON op."id" = CASE WHEN (i."analysis" -> 'userOverrides' ->> 'projectId') ~ '^[0-9a-f-]{36}$' THEN (i."analysis" -> 'userOverrides' ->> 'projectId')::uuid ELSE NULL END AND op."user_id" = i."user_id"
LEFT JOIN "task_sections" os ON os."id" = CASE WHEN (i."analysis" -> 'userOverrides' ->> 'sectionId') ~ '^[0-9a-f-]{36}$' THEN (i."analysis" -> 'userOverrides' ->> 'sectionId')::uuid ELSE NULL END AND os."project_id" = op."id" AND os."user_id" = i."user_id"
WHERE i."analysis" IS NOT NULL
  AND (
      i."analysis" ? 'suggestedPlacement'
      OR i."analysis" ? 'suggestedPriority'
      OR i."analysis" ? 'suggestedEffort'
      OR (i."analysis" -> 'userOverrides' ? 'title')
      OR (i."analysis" -> 'userOverrides' ? 'projectId')
      OR (i."analysis" -> 'userOverrides' ? 'sectionId')
  );--> statement-breakpoint

INSERT INTO "inbox_item_override_tags" ("inbox_item_id", "user_id", "tag_id")
SELECT i."id", i."user_id", t."id"
FROM "inbox_items" i
CROSS JOIN LATERAL jsonb_array_elements_text(i."analysis" -> 'userOverrides' -> 'tagIds') AS tid
JOIN "tags" t ON tid ~ '^[0-9a-f-]{36}$' AND t."id" = tid::uuid AND t."user_id" = i."user_id"
WHERE jsonb_typeof(i."analysis" -> 'userOverrides' -> 'tagIds') = 'array'
ON CONFLICT DO NOTHING;--> statement-breakpoint

INSERT INTO "inbox_item_dismissed_entities" ("inbox_item_id", "entity_id")
SELECT i."id", eid
FROM "inbox_items" i
CROSS JOIN LATERAL jsonb_array_elements_text(i."analysis" -> 'dismissedEntityIds') AS eid
WHERE jsonb_typeof(i."analysis" -> 'dismissedEntityIds') = 'array'
ON CONFLICT DO NOTHING;--> statement-breakpoint

INSERT INTO "ai_memory_when_buckets" ("memory_id", "bucket")
SELECT m."id", b::"time_of_day"
FROM "ai_memories" m
CROSS JOIN LATERAL jsonb_array_elements_text(m."value" -> 'when' -> 'buckets') AS b
WHERE jsonb_typeof(m."value" -> 'when' -> 'buckets') = 'array'
  AND b IN ('early','morning','afternoon','evening','late')
ON CONFLICT DO NOTHING;--> statement-breakpoint

INSERT INTO "ai_memory_note_lines" ("user_id", "task_id", "line_hash")
SELECT "user_id", "task_id", h
FROM "ai_memory_notes"
CROSS JOIN LATERAL unnest("line_hashes") AS h
ON CONFLICT DO NOTHING;--> statement-breakpoint

INSERT INTO "planning_record_feasible_buckets" ("planning_record_id", "bucket", "is_chosen")
SELECT pr."id", b::"time_of_day", (b = pr."chosen")
FROM "planning_records" pr
CROSS JOIN LATERAL unnest(pr."feasible") AS b
WHERE pr."kind" = 'slot'
  AND pr."feasible" IS NOT NULL
  AND b IN ('early','morning','afternoon','evening','late')
ON CONFLICT DO NOTHING;--> statement-breakpoint

INSERT INTO "mcp_connection_scopes" ("connection_id", "scope")
SELECT "id", s::"mcp_scope"
FROM "mcp_connections"
CROSS JOIN LATERAL unnest("scopes") AS s
WHERE s IN ('cadence:read', 'cadence:capture', 'cadence:write')
ON CONFLICT DO NOTHING;--> statement-breakpoint

INSERT INTO "saved_focus_view_states" ("focus_view_id", "state")
SELECT v."id", s::"task_state"
FROM "saved_focus_views" v
CROSS JOIN LATERAL jsonb_array_elements_text(COALESCE(v."definition" -> 'states', '["ACTIVE"]'::jsonb)) AS s
WHERE s IN ('ACTIVE', 'WAITING', 'COMPLETE', 'ARCHIVED')
ON CONFLICT DO NOTHING;--> statement-breakpoint

INSERT INTO "saved_focus_view_projects" ("focus_view_id", "user_id", "project_id")
SELECT v."id", v."user_id", p."id"
FROM "saved_focus_views" v
CROSS JOIN LATERAL jsonb_array_elements_text(v."definition" -> 'projectIds') AS pid
JOIN "projects" p ON pid ~ '^[0-9a-f-]{36}$' AND p."id" = pid::uuid AND p."user_id" = v."user_id"
WHERE jsonb_typeof(v."definition" -> 'projectIds') = 'array'
ON CONFLICT DO NOTHING;--> statement-breakpoint

INSERT INTO "saved_focus_view_tags" ("focus_view_id", "user_id", "tag_id")
SELECT v."id", v."user_id", t."id"
FROM "saved_focus_views" v
CROSS JOIN LATERAL jsonb_array_elements_text(v."definition" -> 'tagIds') AS tid
JOIN "tags" t ON tid ~ '^[0-9a-f-]{36}$' AND t."id" = tid::uuid AND t."user_id" = v."user_id"
WHERE jsonb_typeof(v."definition" -> 'tagIds') = 'array'
ON CONFLICT DO NOTHING;--> statement-breakpoint

-- ============================================================================
-- PHASE 4: DROP LEGACY TABLES, OBSOLETE RPCs, OLD FKs & DEAD/JSONB COLUMNS
-- ============================================================================

DROP POLICY "push_deliveries_owner_access" ON "push_deliveries" CASCADE;--> statement-breakpoint
DROP TABLE "push_deliveries" CASCADE;--> statement-breakpoint
DROP FUNCTION IF EXISTS "push_user_ids"();--> statement-breakpoint
DROP FUNCTION IF EXISTS "cadence_move_routine_time_marks"(uuid, text, text);--> statement-breakpoint
DROP FUNCTION IF EXISTS "cadence_set_routine_member_stats"(uuid, integer, integer, integer, integer);--> statement-breakpoint
DROP FUNCTION IF EXISTS "cadence_routine_invite_preview"(text);--> statement-breakpoint

ALTER TABLE "personal_events" DROP CONSTRAINT "personal_events_month_day";--> statement-breakpoint
ALTER TABLE "planning_records" DROP CONSTRAINT "planning_records_kind_check";--> statement-breakpoint
ALTER TABLE "planning_records" DROP CONSTRAINT "planning_records_outcome_check";--> statement-breakpoint
ALTER TABLE "data_exports" DROP CONSTRAINT "data_exports_status_check";--> statement-breakpoint
ALTER TABLE "habit_tags" DROP CONSTRAINT "habit_tags_habit_id_habits_id_fk";--> statement-breakpoint
ALTER TABLE "habit_tags" DROP CONSTRAINT "habit_tags_tag_id_tags_id_fk";--> statement-breakpoint
ALTER TABLE "habits" DROP CONSTRAINT "habits_project_id_projects_id_fk";--> statement-breakpoint
ALTER TABLE "inbox_items" DROP CONSTRAINT "inbox_items_section_id_inbox_sections_id_fk";--> statement-breakpoint
ALTER TABLE "subtasks" DROP CONSTRAINT "subtasks_task_id_tasks_id_fk";--> statement-breakpoint
ALTER TABLE "task_metrics" DROP CONSTRAINT "task_metrics_task_id_tasks_id_fk";--> statement-breakpoint
ALTER TABLE "task_notes" DROP CONSTRAINT "task_notes_task_id_tasks_id_fk";--> statement-breakpoint
ALTER TABLE "task_sections" DROP CONSTRAINT "task_sections_project_id_projects_id_fk";--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_project_id_projects_id_fk";--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_section_id_task_sections_id_fk";--> statement-breakpoint
ALTER TABLE "ai_memories" DROP CONSTRAINT "ai_memories_source_conversation_id_ai_conversations_id_fk";--> statement-breakpoint
ALTER TABLE "ai_memory_notes" DROP CONSTRAINT "ai_memory_notes_task_id_tasks_id_fk";--> statement-breakpoint
ALTER TABLE "ai_memory_signals" DROP CONSTRAINT "ai_memory_signals_task_id_tasks_id_fk";--> statement-breakpoint
ALTER TABLE "ai_memory_signals" DROP CONSTRAINT "ai_memory_signals_habit_id_habits_id_fk";--> statement-breakpoint
ALTER TABLE "ai_messages" DROP CONSTRAINT "ai_messages_conversation_id_ai_conversations_id_fk";--> statement-breakpoint
ALTER TABLE "duration_reports" DROP CONSTRAINT "duration_reports_task_id_tasks_id_fk";--> statement-breakpoint
ALTER TABLE "duration_reports" DROP CONSTRAINT "duration_reports_habit_id_habits_id_fk";--> statement-breakpoint
ALTER TABLE "planning_records" DROP CONSTRAINT "planning_records_task_id_tasks_id_fk";--> statement-breakpoint
ALTER TABLE "task_nlp_metadata" DROP CONSTRAINT "task_nlp_metadata_task_id_tasks_id_fk";--> statement-breakpoint

ALTER TABLE "habit_logs" DROP COLUMN "resolved_at", DROP COLUMN "step_status", DROP COLUMN "time_marks";--> statement-breakpoint
ALTER TABLE "habits" DROP COLUMN "target_times", DROP COLUMN "total_completions", DROP COLUMN "total_skips", DROP COLUMN "current_streak", DROP COLUMN "longest_streak", DROP COLUMN "steps", DROP COLUMN "times", DROP COLUMN "turn_order";--> statement-breakpoint
ALTER TABLE "routine_members" DROP COLUMN "current_streak", DROP COLUMN "longest_streak", DROP COLUMN "total_completions", DROP COLUMN "total_skips";--> statement-breakpoint
ALTER TABLE "inbox_items" DROP COLUMN "processed", DROP COLUMN "ai_suggestion", DROP COLUMN "analysis_status", DROP COLUMN "analysis_version", DROP COLUMN "analysis_summary", DROP COLUMN "analysis", DROP COLUMN "analysis_confidence_tier", DROP COLUMN "analysis_needs_review", DROP COLUMN "analysis_review_reason", DROP COLUMN "analysis_entity_count", DROP COLUMN "clarified_at", DROP COLUMN "applied_at";--> statement-breakpoint
ALTER TABLE "task_metrics" DROP COLUMN "delay_count", DROP COLUMN "created_to_done", DROP COLUMN "first_scheduled";--> statement-breakpoint
ALTER TABLE "task_notes" DROP COLUMN "excerpt", DROP COLUMN "heading_count", DROP COLUMN "word_count";--> statement-breakpoint
ALTER TABLE "tasks" DROP COLUMN "content", DROP COLUMN "timezone_locked", DROP COLUMN "effort_guess_at", DROP COLUMN "taken_at";--> statement-breakpoint
ALTER TABLE "ai_conversations" DROP COLUMN "metadata";--> statement-breakpoint
ALTER TABLE "ai_memories" DROP COLUMN "value";--> statement-breakpoint
ALTER TABLE "ai_memory_notes" DROP COLUMN "line_hashes";--> statement-breakpoint
ALTER TABLE "ai_memory_signals" DROP COLUMN "minutes", DROP COLUMN "habit_id";--> statement-breakpoint
ALTER TABLE "ai_messages" DROP COLUMN "metadata";--> statement-breakpoint
ALTER TABLE "mcp_connections" DROP COLUMN "scopes";--> statement-breakpoint
ALTER TABLE "planning_records" DROP COLUMN "chosen", DROP COLUMN "feasible";--> statement-breakpoint
ALTER TABLE "saved_focus_views" DROP COLUMN "definition";--> statement-breakpoint
ALTER TABLE "task_nlp_metadata"
    DROP COLUMN "resolved_due_date", DROP COLUMN "resolved_scheduled_start", DROP COLUMN "resolved_scheduled_end",
    DROP COLUMN "resolved_recurrence_rule", DROP COLUMN "resolved_project_id", DROP COLUMN "resolved_tag_ids",
    DROP COLUMN "resolved_priority", DROP COLUMN "resolved_duration_minutes", DROP COLUMN "resolved_waiting_on",
    DROP COLUMN "needs_review", DROP COLUMN "review_reason", DROP COLUMN "entity_count",
    DROP COLUMN "high_confidence_entity_count", DROP COLUMN "medium_confidence_entity_count",
    DROP COLUMN "low_confidence_entity_count", DROP COLUMN "is_current";--> statement-breakpoint
ALTER TABLE "usage_events" DROP COLUMN "metadata";--> statement-breakpoint

-- ============================================================================
-- PHASE 5: TYPE CONVERSIONS, GENERATED STORED COLUMNS, COMPOSITE FKs & CHECKs
-- ============================================================================

ALTER TABLE "task_notes" ADD COLUMN "word_count" integer GENERATED ALWAYS AS (CASE WHEN btrim(body, E' \t\n\r\f\v') = '' THEN 0 ELSE array_length(regexp_split_to_array(btrim(body, E' \t\n\r\f\v'), E'\\s+'), 1) END) STORED NOT NULL;--> statement-breakpoint

DROP INDEX "notification_state_user_object_trigger_unique";--> statement-breakpoint
ALTER TABLE "notification_state" DROP COLUMN "object_type", DROP COLUMN "object_id";--> statement-breakpoint
ALTER TABLE "notification_state" ADD COLUMN "object_type" text GENERATED ALWAYS AS (CASE WHEN task_id IS NOT NULL THEN 'task' WHEN habit_id IS NOT NULL THEN 'habit' ELSE 'event' END) STORED NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_state" ADD COLUMN "object_id" uuid GENERATED ALWAYS AS (COALESCE(task_id, habit_id, event_id)) STORED NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "notification_state_user_object_trigger_unique" ON "notification_state" USING btree ("user_id","object_id","trigger_id");--> statement-breakpoint

ALTER TABLE "ai_conversations" ALTER COLUMN "last_stream_status" SET DATA TYPE "public"."ai_stream_status" USING "last_stream_status"::"public"."ai_stream_status";--> statement-breakpoint
ALTER TABLE "planning_records" ALTER COLUMN "task_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "planning_records" ALTER COLUMN "kind" SET DATA TYPE "public"."planning_kind" USING "kind"::"public"."planning_kind";--> statement-breakpoint
ALTER TABLE "planning_records" ALTER COLUMN "outcome" SET DATA TYPE "public"."planning_outcome" USING "outcome"::"public"."planning_outcome";--> statement-breakpoint
ALTER TABLE "data_exports" ALTER COLUMN "status" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "data_exports" ALTER COLUMN "status" SET DATA TYPE "public"."data_export_status" USING "status"::"public"."data_export_status";--> statement-breakpoint
ALTER TABLE "data_exports" ALTER COLUMN "status" SET DEFAULT 'pending'::"public"."data_export_status";--> statement-breakpoint
ALTER TABLE "devices" ALTER COLUMN "kind" SET DATA TYPE "public"."device_kind" USING "kind"::"public"."device_kind";--> statement-breakpoint
ALTER TABLE "mutation_dedup" ALTER COLUMN "result_id" SET NOT NULL;--> statement-breakpoint

-- Composite FKs (with explicit column-specific ON DELETE SET NULL on nullable refs)
ALTER TABLE "task_sections" ADD CONSTRAINT "task_sections_project_user_fk" FOREIGN KEY ("project_id","user_id") REFERENCES "public"."projects"("id","user_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_project_user_fk" FOREIGN KEY ("project_id","user_id") REFERENCES "public"."projects"("id","user_id") ON DELETE SET NULL ("project_id") ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_section_user_fk" FOREIGN KEY ("section_id","user_id") REFERENCES "public"."task_sections"("id","user_id") ON DELETE SET NULL ("section_id") ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_section_project_user_fk" FOREIGN KEY ("section_id","project_id","user_id") REFERENCES "public"."task_sections"("id","project_id","user_id") ON DELETE SET NULL ("section_id") ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "subtasks" ADD CONSTRAINT "subtasks_task_user_fk" FOREIGN KEY ("task_id","user_id") REFERENCES "public"."tasks"("id","user_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "task_notes" ADD CONSTRAINT "task_notes_task_user_fk" FOREIGN KEY ("task_id","user_id") REFERENCES "public"."tasks"("id","user_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "task_metrics" ADD CONSTRAINT "task_metrics_task_user_fk" FOREIGN KEY ("task_id","user_id") REFERENCES "public"."tasks"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "habits" ADD CONSTRAINT "habits_project_user_fk" FOREIGN KEY ("project_id","user_id") REFERENCES "public"."projects"("id","user_id") ON DELETE SET NULL ("project_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "habit_tags" ADD CONSTRAINT "habit_tags_habit_user_fk" FOREIGN KEY ("habit_id","user_id") REFERENCES "public"."habits"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "habit_tags" ADD CONSTRAINT "habit_tags_tag_user_fk" FOREIGN KEY ("tag_id","user_id") REFERENCES "public"."tags"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_items" ADD CONSTRAINT "inbox_items_section_user_fk" FOREIGN KEY ("section_id","user_id") REFERENCES "public"."inbox_sections"("id","user_id") ON DELETE SET NULL ("section_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_images" ADD CONSTRAINT "ai_images_convo_user_fk" FOREIGN KEY ("conversation_id","user_id") REFERENCES "public"."ai_conversations"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_convo_user_fk" FOREIGN KEY ("conversation_id","user_id") REFERENCES "public"."ai_conversations"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_memories" ADD CONSTRAINT "ai_memories_source_convo_user_fk" FOREIGN KEY ("source_conversation_id","user_id") REFERENCES "public"."ai_conversations"("id","user_id") ON DELETE SET NULL ("source_conversation_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_memories" ADD CONSTRAINT "ai_memories_source_msg_fk" FOREIGN KEY ("source_message_id","source_conversation_id","user_id") REFERENCES "public"."ai_messages"("id","conversation_id","user_id") ON DELETE SET NULL ("source_message_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_memories" ADD CONSTRAINT "ai_memories_source_note_fk" FOREIGN KEY ("source_note_task_id","user_id") REFERENCES "public"."task_notes"("task_id","user_id") ON DELETE SET NULL ("source_note_task_id") ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "ai_memory_notes" ADD CONSTRAINT "ai_memory_notes_task_user_fk" FOREIGN KEY ("task_id","user_id") REFERENCES "public"."tasks"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_memory_signals" ADD CONSTRAINT "ai_memory_signals_task_user_fk" FOREIGN KEY ("task_id","user_id") REFERENCES "public"."tasks"("id","user_id") ON DELETE SET NULL ("task_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "duration_reports" ADD CONSTRAINT "duration_reports_task_user_fk" FOREIGN KEY ("task_id","user_id") REFERENCES "public"."tasks"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "duration_reports" ADD CONSTRAINT "duration_reports_habit_user_fk" FOREIGN KEY ("habit_id","user_id") REFERENCES "public"."habits"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "duration_reports" ADD CONSTRAINT "duration_reports_project_user_fk" FOREIGN KEY ("project_id","user_id") REFERENCES "public"."projects"("id","user_id") ON DELETE SET NULL ("project_id") ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "planning_records" ADD CONSTRAINT "planning_records_task_user_fk" FOREIGN KEY ("task_id","user_id") REFERENCES "public"."tasks"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planning_records" ADD CONSTRAINT "planning_records_project_user_fk" FOREIGN KEY ("project_id","user_id") REFERENCES "public"."projects"("id","user_id") ON DELETE SET NULL ("project_id") ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "notification_state" ADD CONSTRAINT "notification_state_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_state" ADD CONSTRAINT "notification_state_habit_id_habits_id_fk" FOREIGN KEY ("habit_id") REFERENCES "public"."habits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_state" ADD CONSTRAINT "notification_state_event_id_personal_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."personal_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_nlp_metadata" ADD CONSTRAINT "task_nlp_metadata_task_user_fk" FOREIGN KEY ("task_id","user_id") REFERENCES "public"."tasks"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

-- Indexes (including covering index for routine stats & streaks)
CREATE INDEX "habit_logs_totals_covering_idx" ON "habit_logs" USING btree ("user_id","habit_id","status");--> statement-breakpoint
CREATE INDEX "habit_logs_user_habit_date_status_idx" ON "habit_logs" USING btree ("user_id","habit_id","target_date" DESC) INCLUDE ("status");--> statement-breakpoint
CREATE INDEX "task_notes_learn_pending_idx" ON "task_notes" USING btree ("user_id","updated_at") WHERE word_count > 3;--> statement-breakpoint
CREATE INDEX "ai_memories_source_note_task_idx" ON "ai_memories" USING btree ("source_note_task_id") WHERE "ai_memories"."source_note_task_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "notification_state_task_idx" ON "notification_state" USING btree ("task_id") WHERE "notification_state"."task_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "notification_state_habit_idx" ON "notification_state" USING btree ("habit_id") WHERE "notification_state"."habit_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "notification_state_event_idx" ON "notification_state" USING btree ("event_id") WHERE "notification_state"."event_id" IS NOT NULL;--> statement-breakpoint

-- CHECK constraints
ALTER TABLE "habit_logs" ADD CONSTRAINT "habit_logs_completed_at_check" CHECK ((status = 'COMPLETED') = (completed_at IS NOT NULL));--> statement-breakpoint
ALTER TABLE "habits" ADD CONSTRAINT "habits_target_time_format_check" CHECK (target_time IS NULL OR target_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');--> statement-breakpoint
ALTER TABLE "habits" ADD CONSTRAINT "habits_times_no_target_time_check" CHECK (schedule_mode <> 'times' OR target_time IS NULL);--> statement-breakpoint
ALTER TABLE "habits" ADD CONSTRAINT "habits_turns_from_check" CHECK ((share_mode = 'turns') = (turns_from IS NOT NULL));--> statement-breakpoint
ALTER TABLE "inbox_items" ADD CONSTRAINT "inbox_items_placed_status_check" CHECK (placed_task_id IS NULL OR capture_status = 'placed');--> statement-breakpoint
ALTER TABLE "personal_events" ADD CONSTRAINT "personal_events_month_day" CHECK ("personal_events"."month_day" ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' AND ((substring("personal_events"."month_day", 1, 2) IN ('01','03','05','07','08','10','12')) OR (substring("personal_events"."month_day", 1, 2) IN ('04','06','09','11') AND substring("personal_events"."month_day", 4, 2)::int <= 30) OR (substring("personal_events"."month_day", 1, 2) = '02' AND substring("personal_events"."month_day", 4, 2)::int <= 29)));--> statement-breakpoint
ALTER TABLE "routine_cheers" ADD CONSTRAINT "routine_cheers_no_self_check" CHECK (from_user_id <> to_user_id);--> statement-breakpoint
ALTER TABLE "share_invites" ADD CONSTRAINT "share_invites_expires_check" CHECK (expires_at > created_at);--> statement-breakpoint
ALTER TABLE "task_metrics" ADD CONSTRAINT "task_metrics_counts_check" CHECK (reschedule_count >= 0);--> statement-breakpoint
ALTER TABLE "task_notes" ADD CONSTRAINT "task_notes_version_check" CHECK (version >= 1);--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_scheduled_order_check" CHECK (scheduled_end IS NULL OR scheduled_end >= scheduled_start);--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_priority_check" CHECK (priority BETWEEN 0 AND 4);--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_duration_estimate_check" CHECK (duration_estimate IS NULL OR duration_estimate BETWEEN 1 AND 10080);--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_taken_requires_project_check" CHECK (taken_by IS NULL OR project_id IS NOT NULL);--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_waiting_reminder_check" CHECK (waiting_reminder IS NULL OR waiting_on IS NOT NULL);--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_effort_chosen_at_check" CHECK ((effort_origin IS NULL) = (effort_chosen_at IS NULL));--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_effort_guess_pair_check" CHECK ((effort_guess IS NULL AND (effort_guess_source IS NULL OR effort_guess_source = 'dismissed')) OR (effort_guess IS NOT NULL AND effort_guess_source = 'model'));--> statement-breakpoint
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_stream_pair_check" CHECK ((last_stream_id IS NULL) = (last_stream_status IS NULL));--> statement-breakpoint
ALTER TABLE "ai_images" ADD CONSTRAINT "ai_images_bytes_check" CHECK (bytes > 0);--> statement-breakpoint
ALTER TABLE "ai_images" ADD CONSTRAINT "ai_images_webp_dims_check" CHECK ((media_type = 'image/webp' AND pages IS NULL AND width > 0 AND height > 0) OR (media_type = 'application/pdf' AND width IS NULL AND height IS NULL AND (pages IS NULL OR pages BETWEEN 1 AND 30)));--> statement-breakpoint
ALTER TABLE "ai_memories" ADD CONSTRAINT "ai_memories_forgotten_check" CHECK ((status = 'forgotten') = (forgotten_at IS NOT NULL));--> statement-breakpoint
ALTER TABLE "ai_memories" ADD CONSTRAINT "ai_memories_scrubbed_check" CHECK (scrubbed_at IS NULL OR status = 'forgotten');--> statement-breakpoint
ALTER TABLE "ai_memories" ADD CONSTRAINT "ai_memories_dates_check" CHECK (last_seen_on >= said_on AND seen_count >= 1);--> statement-breakpoint
ALTER TABLE "ai_memories" ADD CONSTRAINT "ai_memories_embedding_pair_check" CHECK ((embedding IS NULL) = (embedding_model IS NULL));--> statement-breakpoint
ALTER TABLE "ai_memories" ADD CONSTRAINT "ai_memories_source_provenance_check" CHECK (NOT (source_message_id IS NOT NULL AND source_note_task_id IS NOT NULL) AND (source_message_id IS NULL OR source_conversation_id IS NOT NULL));--> statement-breakpoint
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_parts_array_check" CHECK (jsonb_typeof(parts) = 'array');--> statement-breakpoint
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_tokens_check" CHECK ((input_tokens IS NULL OR input_tokens >= 0) AND (output_tokens IS NULL OR output_tokens >= 0) AND (total_tokens IS NULL OR total_tokens >= 0) AND (reasoning_tokens IS NULL OR reasoning_tokens >= 0) AND (cached_input_tokens IS NULL OR cached_input_tokens >= 0) AND (title_input_tokens IS NULL OR title_input_tokens >= 0) AND (title_output_tokens IS NULL OR title_output_tokens >= 0));--> statement-breakpoint
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_cost_check" CHECK ((cost_usd IS NULL OR cost_usd >= 0) AND (title_cost_usd IS NULL OR title_cost_usd >= 0));--> statement-breakpoint
ALTER TABLE "duration_reports" ADD CONSTRAINT "duration_reports_title_check" CHECK (char_length(btrim(title)) > 0);--> statement-breakpoint
ALTER TABLE "mcp_connections" ADD CONSTRAINT "mcp_connections_revoked_check" CHECK (revoked_at IS NULL OR revoked_at >= created_at);--> statement-breakpoint
ALTER TABLE "data_exports" ADD CONSTRAINT "data_exports_completed_check" CHECK ((status = 'pending') = (completed_at IS NULL));--> statement-breakpoint
ALTER TABLE "data_exports" ADD CONSTRAINT "data_exports_bytes_check" CHECK (bytes IS NULL OR bytes >= 0);--> statement-breakpoint
ALTER TABLE "devices" ADD CONSTRAINT "devices_push_triplet_check" CHECK ((endpoint IS NULL AND p256dh IS NULL AND auth IS NULL) OR (endpoint IS NOT NULL AND p256dh IS NOT NULL AND auth IS NOT NULL));--> statement-breakpoint
ALTER TABLE "devices" ADD CONSTRAINT "devices_failure_count_check" CHECK (failure_count >= 0);--> statement-breakpoint
ALTER TABLE "notification_state" ADD CONSTRAINT "notification_state_one_target_check" CHECK (num_nonnulls(task_id, habit_id, event_id) = 1);--> statement-breakpoint
ALTER TABLE "notification_state" ADD CONSTRAINT "notification_state_count_check" CHECK (presentation_count >= 0);--> statement-breakpoint
ALTER TABLE "saved_focus_views" ADD CONSTRAINT "saved_focus_views_priority_min_check" CHECK (priority_min IS NULL OR priority_min BETWEEN 0 AND 4);--> statement-breakpoint
ALTER TABLE "saved_focus_views" ADD CONSTRAINT "saved_focus_views_effort_min_check" CHECK (effort_min IS NULL OR effort_min BETWEEN 1 AND 3);--> statement-breakpoint
ALTER TABLE "saved_focus_views" ADD CONSTRAINT "saved_focus_views_effort_max_check" CHECK (effort_max IS NULL OR effort_max BETWEEN 1 AND 3);--> statement-breakpoint
ALTER TABLE "saved_focus_views" ADD CONSTRAINT "saved_focus_views_effort_range_check" CHECK (effort_min IS NULL OR effort_max IS NULL OR effort_min <= effort_max);--> statement-breakpoint
ALTER TABLE "saved_focus_views" ADD CONSTRAINT "saved_focus_views_duration_max_check" CHECK (duration_max_minutes IS NULL OR duration_max_minutes >= 1);--> statement-breakpoint
ALTER TABLE "saved_focus_views" ADD CONSTRAINT "saved_focus_views_preset_key_check" CHECK ((source = 'preset') = (preset_key IS NOT NULL));--> statement-breakpoint
ALTER TABLE "task_nlp_metadata" ADD CONSTRAINT "task_nlp_metadata_parse_result_check" CHECK (jsonb_typeof(parse_result) = 'object');--> statement-breakpoint

-- ============================================================================
-- PHASE 6: RLS POLICIES FOR NEW TABLES & UPDATED POLICIES
-- ============================================================================

CREATE POLICY "habit_log_steps_read" ON "habit_log_steps" AS PERMISSIVE FOR SELECT TO public USING (habit_log_id IN (SELECT id FROM habit_logs));--> statement-breakpoint
CREATE POLICY "habit_log_steps_write" ON "habit_log_steps" AS PERMISSIVE FOR ALL TO public USING (habit_log_id IN (SELECT id FROM habit_logs WHERE user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid))) WITH CHECK (habit_log_id IN (SELECT id FROM habit_logs WHERE user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid)));--> statement-breakpoint
CREATE POLICY "habit_log_time_marks_read" ON "habit_log_time_marks" AS PERMISSIVE FOR SELECT TO public USING (habit_log_id IN (SELECT id FROM habit_logs));--> statement-breakpoint
CREATE POLICY "habit_log_time_marks_write" ON "habit_log_time_marks" AS PERMISSIVE FOR ALL TO public USING (habit_log_id IN (SELECT id FROM habit_logs WHERE user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid))) WITH CHECK (habit_log_id IN (SELECT id FROM habit_logs WHERE user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid)));--> statement-breakpoint
CREATE POLICY "habit_steps_read" ON "habit_steps" AS PERMISSIVE FOR SELECT TO public USING (habit_id IN (SELECT id FROM habits));--> statement-breakpoint
CREATE POLICY "habit_steps_write" ON "habit_steps" AS PERMISSIVE FOR ALL TO public USING ((habit_id IN (SELECT id FROM habits WHERE user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid)) OR habit_id IN (select cadence_member_routines('edit'::share_role)))) WITH CHECK ((habit_id IN (SELECT id FROM habits WHERE user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid)) OR habit_id IN (select cadence_member_routines('edit'::share_role))));--> statement-breakpoint
CREATE POLICY "habit_times_read" ON "habit_times" AS PERMISSIVE FOR SELECT TO public USING (habit_id IN (SELECT id FROM habits));--> statement-breakpoint
CREATE POLICY "habit_times_write" ON "habit_times" AS PERMISSIVE FOR ALL TO public USING ((habit_id IN (SELECT id FROM habits WHERE user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid)) OR habit_id IN (select cadence_member_routines('edit'::share_role)))) WITH CHECK ((habit_id IN (SELECT id FROM habits WHERE user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid)) OR habit_id IN (select cadence_member_routines('edit'::share_role))));--> statement-breakpoint
CREATE POLICY "habit_turn_order_read" ON "habit_turn_order" AS PERMISSIVE FOR SELECT TO public USING (habit_id IN (SELECT id FROM habits));--> statement-breakpoint
CREATE POLICY "habit_turn_order_write" ON "habit_turn_order" AS PERMISSIVE FOR ALL TO public USING ((habit_id IN (SELECT id FROM habits WHERE user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid)) OR habit_id IN (select cadence_member_routines('edit'::share_role)))) WITH CHECK ((habit_id IN (SELECT id FROM habits WHERE user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid)) OR habit_id IN (select cadence_member_routines('edit'::share_role))));--> statement-breakpoint
DROP POLICY "inbox_items_owner_access" ON "inbox_items";--> statement-breakpoint
CREATE POLICY "inbox_items_owner_access" ON "inbox_items" AS PERMISSIVE FOR ALL TO public USING ((user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid))) WITH CHECK ((user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid) AND (placed_task_id IS NULL OR placed_task_id IN (SELECT id FROM tasks))));--> statement-breakpoint
CREATE POLICY "habit_weekday_times_read" ON "habit_weekday_times" AS PERMISSIVE FOR SELECT TO public USING (habit_id IN (SELECT id FROM habits));--> statement-breakpoint
CREATE POLICY "habit_weekday_times_write" ON "habit_weekday_times" AS PERMISSIVE FOR ALL TO public USING ((habit_id IN (SELECT id FROM habits WHERE user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid)) OR habit_id IN (select cadence_member_routines('edit'::share_role)))) WITH CHECK ((habit_id IN (SELECT id FROM habits WHERE user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid)) OR habit_id IN (select cadence_member_routines('edit'::share_role))));--> statement-breakpoint
CREATE POLICY "inbox_item_dismissed_entities_access" ON "inbox_item_dismissed_entities" AS PERMISSIVE FOR ALL TO public USING (inbox_item_id IN (SELECT id FROM inbox_items)) WITH CHECK (inbox_item_id IN (SELECT id FROM inbox_items));--> statement-breakpoint
CREATE POLICY "inbox_item_override_tags_owner_access" ON "inbox_item_override_tags" AS PERMISSIVE FOR ALL TO public USING ((user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid))) WITH CHECK ((user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid)));--> statement-breakpoint
CREATE POLICY "inbox_item_suggestions_owner_access" ON "inbox_item_suggestions" AS PERMISSIVE FOR ALL TO public USING ((user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid))) WITH CHECK ((user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid)));--> statement-breakpoint
CREATE POLICY "ai_memory_note_lines_owner_access" ON "ai_memory_note_lines" AS PERMISSIVE FOR ALL TO public USING ((user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid))) WITH CHECK ((user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid)));--> statement-breakpoint
CREATE POLICY "ai_memory_when_buckets_access" ON "ai_memory_when_buckets" AS PERMISSIVE FOR ALL TO public USING (memory_id IN (SELECT id FROM ai_memories)) WITH CHECK (memory_id IN (SELECT id FROM ai_memories));--> statement-breakpoint
CREATE POLICY "mcp_connection_scopes_access" ON "mcp_connection_scopes" AS PERMISSIVE FOR ALL TO public USING (connection_id IN (SELECT id FROM mcp_connections)) WITH CHECK (connection_id IN (SELECT id FROM mcp_connections));--> statement-breakpoint
CREATE POLICY "planning_record_feasible_buckets_access" ON "planning_record_feasible_buckets" AS PERMISSIVE FOR ALL TO public USING (planning_record_id IN (SELECT id FROM planning_records)) WITH CHECK (planning_record_id IN (SELECT id FROM planning_records));--> statement-breakpoint
CREATE POLICY "saved_focus_view_projects_owner_access" ON "saved_focus_view_projects" AS PERMISSIVE FOR ALL TO public USING ((user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid))) WITH CHECK ((user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid)));--> statement-breakpoint
CREATE POLICY "saved_focus_view_states_access" ON "saved_focus_view_states" AS PERMISSIVE FOR ALL TO public USING (focus_view_id IN (SELECT id FROM saved_focus_views)) WITH CHECK (focus_view_id IN (SELECT id FROM saved_focus_views));--> statement-breakpoint
CREATE POLICY "saved_focus_view_tags_owner_access" ON "saved_focus_view_tags" AS PERMISSIVE FOR ALL TO public USING ((user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid))) WITH CHECK ((user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid)));--> statement-breakpoint
ALTER POLICY "share_invites_owner_access" ON "share_invites" TO public USING ((list_id IN (SELECT id FROM projects WHERE user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid)) OR event_id IN (SELECT id FROM personal_events WHERE user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid)) OR routine_id IN (SELECT id FROM habits WHERE user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid)))) WITH CHECK ((created_by = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid) AND (list_id IN (SELECT id FROM projects WHERE user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid)) OR event_id IN (SELECT id FROM personal_events WHERE user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid)) OR routine_id IN (SELECT id FROM habits WHERE user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid)))));--> statement-breakpoint
ALTER POLICY "notification_state_owner_access" ON "notification_state" TO public USING ((user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid))) WITH CHECK ((user_id = (select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid) AND (task_id IS NULL OR task_id IN (SELECT id FROM tasks)) AND (habit_id IS NULL OR habit_id IN (SELECT id FROM habits)) AND (event_id IS NULL OR event_id IN (SELECT id FROM personal_events))));--> statement-breakpoint

-- ============================================================================
-- PHASE 7: TRIGGERS, INTEGRITY FUNCTIONS & HARDENED SECURITY DEFINER RPCs
-- ============================================================================

-- 7.1 tasks_set_completed_at: SECURITY DEFINER so guest un-completing deletes owner's duration_reports
CREATE OR REPLACE FUNCTION "tasks_set_completed_at"() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
    IF NEW.state = 'COMPLETE' THEN
        NEW.completed_at := CASE WHEN TG_OP = 'UPDATE' AND OLD.state = 'COMPLETE' THEN OLD.completed_at ELSE date_trunc('milliseconds', now()) END;
    ELSE
        IF TG_OP = 'UPDATE' AND OLD.state = 'COMPLETE' THEN
            DELETE FROM duration_reports WHERE task_id = OLD.id AND completed_at = OLD.completed_at;
        END IF;
        NEW.completed_at := NULL;
    END IF;
    RETURN NEW;
END $function$;--> statement-breakpoint

-- 7.2 Deferred constraint trigger closing MATCH SIMPLE (project_id IS NULL + project-scoped section_id) & taken_by membership
CREATE OR REPLACE FUNCTION "tasks_enforce_integrity"() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
    IF NEW.section_id IS NOT NULL AND NEW.project_id IS NULL THEN
        IF EXISTS (SELECT 1 FROM task_sections s WHERE s.id = NEW.section_id AND s.project_id IS NOT NULL) THEN
            RAISE EXCEPTION 'section belongs to a project, but task.project_id is NULL' USING ERRCODE = '23503';
        END IF;
    END IF;
    IF NEW.taken_by IS NOT NULL THEN
        IF NEW.taken_by <> NEW.user_id AND NOT EXISTS (
            SELECT 1 FROM list_members m WHERE m.list_id = NEW.project_id AND m.user_id = NEW.taken_by AND m.role = 'edit'
        ) THEN
            RAISE EXCEPTION 'taken_by user must be list owner or edit member' USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NULL;
END $function$;--> statement-breakpoint
CREATE CONSTRAINT TRIGGER "tasks_enforce_integrity_trg"
    AFTER INSERT OR UPDATE OF "project_id", "section_id", "taken_by", "user_id" ON "tasks"
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION "tasks_enforce_integrity"();--> statement-breakpoint

-- 7.3 Sync ai_conversations.last_message_at & flip is_draft = false on ai_messages changes
CREATE OR REPLACE FUNCTION "ai_messages_sync_last_message_at"() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_cid uuid;
BEGIN
    v_cid := COALESCE(NEW.conversation_id, OLD.conversation_id);
    UPDATE ai_conversations
    SET last_message_at = (SELECT max(created_at) FROM ai_messages WHERE conversation_id = v_cid),
        is_draft = CASE WHEN TG_OP = 'INSERT' THEN false ELSE is_draft END
    WHERE id = v_cid;
    RETURN NULL;
END $function$;--> statement-breakpoint
CREATE TRIGGER "ai_messages_sync_last_message_at_trg"
    AFTER INSERT OR UPDATE OF "created_at" OR DELETE ON "ai_messages"
    FOR EACH ROW EXECUTE FUNCTION "ai_messages_sync_last_message_at"();--> statement-breakpoint

-- 7.4 Prevent resource owner from also being inserted as a member
CREATE OR REPLACE FUNCTION "reject_owner_as_member"() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_owner uuid;
BEGIN
    IF TG_TABLE_NAME = 'list_members' THEN SELECT user_id INTO v_owner FROM projects WHERE id = NEW.list_id;
    ELSIF TG_TABLE_NAME = 'event_members' THEN SELECT user_id INTO v_owner FROM personal_events WHERE id = NEW.event_id;
    ELSIF TG_TABLE_NAME = 'routine_members' THEN SELECT user_id INTO v_owner FROM habits WHERE id = NEW.habit_id;
    END IF;
    IF v_owner = NEW.user_id THEN
        RAISE EXCEPTION 'owner cannot also be a member in %', TG_TABLE_NAME USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $function$;--> statement-breakpoint
CREATE TRIGGER "list_members_no_owner" BEFORE INSERT OR UPDATE ON "list_members" FOR EACH ROW EXECUTE FUNCTION "reject_owner_as_member"();--> statement-breakpoint
CREATE TRIGGER "event_members_no_owner" BEFORE INSERT OR UPDATE ON "event_members" FOR EACH ROW EXECUTE FUNCTION "reject_owner_as_member"();--> statement-breakpoint
CREATE TRIGGER "routine_members_no_owner" BEFORE INSERT OR UPDATE ON "routine_members" FOR EACH ROW EXECUTE FUNCTION "reject_owner_as_member"();--> statement-breakpoint

-- 7.5 Ensure turn_order users are owner or edit member of a turns-mode routine
CREATE OR REPLACE FUNCTION "habit_turn_order_check_member"() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM habits h WHERE h.id = NEW.habit_id AND h.share_mode = 'turns') THEN
        RAISE EXCEPTION 'turn_order requires share_mode = turns' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM habits h WHERE h.id = NEW.habit_id AND h.user_id = NEW.user_id
        UNION ALL
        SELECT 1 FROM routine_members m WHERE m.habit_id = NEW.habit_id AND m.user_id = NEW.user_id AND m.role = 'edit'
    ) THEN
        RAISE EXCEPTION 'turn_order user must be routine owner or edit member' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $function$;--> statement-breakpoint
CREATE TRIGGER "habit_turn_order_member_trg" BEFORE INSERT OR UPDATE ON "habit_turn_order" FOR EACH ROW EXECUTE FUNCTION "habit_turn_order_check_member"();--> statement-breakpoint

-- 7.6 Ensure routine cheer recipients are owner or edit member
CREATE OR REPLACE FUNCTION "routine_cheers_check_participants"() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM habits h WHERE h.id = NEW.habit_id AND h.user_id = NEW.to_user_id
        UNION ALL
        SELECT 1 FROM routine_members m WHERE m.habit_id = NEW.habit_id AND m.user_id = NEW.to_user_id AND m.role = 'edit'
    ) THEN
        RAISE EXCEPTION 'cheer recipient must be routine owner or edit member' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $function$;--> statement-breakpoint
CREATE TRIGGER "routine_cheers_participants_trg" BEFORE INSERT ON "routine_cheers" FOR EACH ROW EXECUTE FUNCTION "routine_cheers_check_participants"();--> statement-breakpoint

-- 7.7 memory_user_ids: typed columns only (cannot crash on malformed JSONB)
CREATE OR REPLACE FUNCTION "memory_user_ids"(at timestamp with time zone)
 RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
    SELECT u.id FROM users u
    WHERE EXISTS (
            SELECT 1 FROM ai_memories m
            WHERE m.user_id = u.id AND m.status = 'forgotten' AND m.forgotten_at <= at - interval '10 minutes'
              AND m.scrubbed_at IS NULL)
       OR (COALESCE(u.settings -> 'assistant' ->> 'memoryMode', 'basic') IN ('basic', 'full') AND EXISTS (
            SELECT 1 FROM ai_conversations c
            WHERE c.user_id = u.id AND c.learn = true
              AND c.last_message_at < at - interval '10 minutes'
              AND c.last_message_at > at - interval '3 days'
              AND (c.memory_cursor IS NULL OR c.memory_cursor < c.last_message_at)))
       OR (u.settings -> 'assistant' ->> 'memoryMode' = 'full' AND EXISTS (
            SELECT 1 FROM task_notes t
            WHERE t.user_id = u.id AND t.updated_at < at - interval '10 minutes' AND t.updated_at > at - interval '3 days'
              AND t.word_count > 3
              AND NOT EXISTS (SELECT 1 FROM ai_memory_notes n WHERE n.user_id = t.user_id AND n.task_id = t.task_id AND n.read_at >= t.updated_at)))
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "memory_user_ids"(timestamp with time zone) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "memory_user_ids"(timestamp with time zone) TO api_worker;--> statement-breakpoint

-- 7.8 cadence_routine_invite_preview: read times from normalized habit_times
CREATE FUNCTION "cadence_routine_invite_preview"(p_token_hash text)
 RETURNS TABLE(routine_id uuid, title text, emoji text, color_accent text, recurrence_rule text, target_time text, times text[], link_role text, share_mode text, owner_id uuid, owner_name text, owner_image text, people jsonb)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
    SELECT h.id, h.title, h.emoji, h.color_accent, h.recurrence_rule, h.target_time,
           (SELECT array_agg(ht.wall_time ORDER BY ht.wall_time) FROM habit_times ht WHERE ht.habit_id = h.id),
           i.role::text, h.share_mode::text, h.user_id, cu.settings -> 'profile' ->> 'name', cu.image,
           coalesce(
               (SELECT jsonb_agg(jsonb_build_object('name', cu2.settings -> 'profile' ->> 'name', 'image', cu2.image) ORDER BY m.joined_at)
                FROM routine_members m LEFT JOIN users cu2 ON cu2.id = m.user_id
                WHERE m.habit_id = h.id AND m.role = 'edit'),
               '[]'::jsonb
           )
    FROM share_invites i
    JOIN habits h ON h.id = i.routine_id
    LEFT JOIN users cu ON cu.id = h.user_id
    WHERE i.token_hash = p_token_hash AND i.expires_at > now()
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "cadence_routine_invite_preview"(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "cadence_routine_invite_preview"(text) TO api_worker;--> statement-breakpoint

-- 7.9 cadence_sync_routine_log_status: guarantee completed_at consistency
CREATE OR REPLACE FUNCTION "cadence_sync_routine_log_status"(p_log_id uuid, p_status habit_status, p_completed_at timestamp with time zone)
 RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $function$
    WITH upd AS (
        UPDATE habit_logs l
        SET status = p_status,
            completed_at = CASE WHEN p_status = 'COMPLETED' THEN COALESCE(p_completed_at, now()) ELSE NULL END
        WHERE l.id = p_log_id
          AND (
              l.habit_id IN (SELECT id FROM habits WHERE user_id = (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid)
              OR EXISTS (
                  SELECT 1 FROM routine_members m
                  WHERE m.habit_id = l.habit_id
                    AND m.user_id = (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
                    AND m.role = 'edit'
              )
          )
        RETURNING 1
    )
    SELECT EXISTS (SELECT 1 FROM upd)
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "cadence_sync_routine_log_status"(uuid, habit_status, timestamp with time zone) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "cadence_sync_routine_log_status"(uuid, habit_status, timestamp with time zone) TO api_worker;--> statement-breakpoint

-- 7.10 cadence_transfer_list: clean up ALL old-owner personal rows + diamond ON UPDATE CASCADE
CREATE OR REPLACE FUNCTION "cadence_transfer_list"(p_list uuid, p_to_user uuid)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
    v_caller uuid := (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid;
BEGIN
    IF v_caller IS NULL OR p_to_user IS NULL OR v_caller = p_to_user THEN RETURN false; END IF;
    IF NOT EXISTS (SELECT 1 FROM projects WHERE id = p_list AND user_id = v_caller) THEN RETURN false; END IF;
    IF NOT EXISTS (SELECT 1 FROM list_members WHERE list_id = p_list AND user_id = p_to_user) THEN RETURN false; END IF;

    INSERT INTO task_personal (task_id, user_id, reminder_at, reminder_silenced)
    SELECT id, v_caller, reminder_at, reminder_silenced
    FROM tasks WHERE project_id = p_list AND reminder_at IS NOT NULL
    ON CONFLICT (task_id, user_id) DO UPDATE SET reminder_at = EXCLUDED.reminder_at, reminder_silenced = EXCLUDED.reminder_silenced;

    UPDATE tasks SET reminder_at = NULL, reminder_silenced = false WHERE project_id = p_list;

    UPDATE tasks t SET reminder_at = tp.reminder_at, reminder_silenced = tp.reminder_silenced
    FROM task_personal tp WHERE tp.task_id = t.id AND tp.user_id = p_to_user AND t.project_id = p_list;

    DELETE FROM task_personal WHERE user_id = p_to_user AND task_id IN (SELECT id FROM tasks WHERE project_id = p_list);

    DELETE FROM task_metrics WHERE user_id = v_caller AND task_id IN (SELECT id FROM tasks WHERE project_id = p_list);
    DELETE FROM task_nlp_metadata WHERE user_id = v_caller AND task_id IN (SELECT id FROM tasks WHERE project_id = p_list);
    DELETE FROM ai_memory_notes WHERE user_id = v_caller AND task_id IN (SELECT id FROM tasks WHERE project_id = p_list);
    DELETE FROM duration_reports WHERE user_id = v_caller AND (project_id = p_list OR task_id IN (SELECT id FROM tasks WHERE project_id = p_list));
    DELETE FROM planning_records WHERE user_id = v_caller AND (project_id = p_list OR task_id IN (SELECT id FROM tasks WHERE project_id = p_list));
    UPDATE ai_memory_signals SET task_id = NULL WHERE user_id = v_caller AND task_id IN (SELECT id FROM tasks WHERE project_id = p_list);
    UPDATE habits SET project_id = NULL WHERE user_id = v_caller AND project_id = p_list;
    UPDATE inbox_items SET placed_task_id = NULL WHERE user_id = v_caller AND placed_task_id IN (SELECT id FROM tasks WHERE project_id = p_list);
    DELETE FROM saved_focus_view_projects WHERE user_id = v_caller AND project_id = p_list;

    DELETE FROM list_members WHERE list_id = p_list AND user_id = p_to_user;
    UPDATE projects SET user_id = p_to_user WHERE id = p_list;
    INSERT INTO list_members (list_id, user_id, role, invited_by) VALUES (p_list, v_caller, 'edit', p_to_user);
    DELETE FROM share_invites WHERE list_id = p_list;
    RETURN true;
END $function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "cadence_transfer_list"(uuid, uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "cadence_transfer_list"(uuid, uuid) TO api_worker;--> statement-breakpoint

-- 7.11 cadence_move_task_to_list: clean up ALL caller personal rows + composite FK ON UPDATE CASCADE
CREATE OR REPLACE FUNCTION "cadence_move_task_to_list"(p_task uuid, p_to_list uuid, p_to_section uuid DEFAULT NULL::uuid)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
    v_caller uuid := (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid;
    v_to_owner uuid;
BEGIN
    IF v_caller IS NULL OR p_task IS NULL OR p_to_list IS NULL THEN RETURN false; END IF;
    IF NOT EXISTS (SELECT 1 FROM tasks WHERE id = p_task AND user_id = v_caller) THEN RETURN false; END IF;
    SELECT user_id INTO v_to_owner FROM projects WHERE id = p_to_list;
    IF v_to_owner IS NULL THEN RETURN false; END IF;
    IF v_to_owner <> v_caller AND NOT EXISTS (SELECT 1 FROM list_members WHERE list_id = p_to_list AND user_id = v_caller AND role = 'edit') THEN RETURN false; END IF;
    IF p_to_section IS NOT NULL AND NOT EXISTS (SELECT 1 FROM task_sections WHERE id = p_to_section AND project_id = p_to_list) THEN RETURN false; END IF;

    IF v_to_owner <> v_caller THEN
        INSERT INTO task_personal (task_id, user_id, reminder_at, reminder_silenced)
        SELECT id, v_caller, reminder_at, reminder_silenced FROM tasks WHERE id = p_task AND reminder_at IS NOT NULL
        ON CONFLICT (task_id, user_id) DO UPDATE SET reminder_at = EXCLUDED.reminder_at, reminder_silenced = EXCLUDED.reminder_silenced;

        DELETE FROM task_metrics WHERE user_id = v_caller AND task_id = p_task;
        DELETE FROM task_nlp_metadata WHERE user_id = v_caller AND task_id = p_task;
        DELETE FROM ai_memory_notes WHERE user_id = v_caller AND task_id = p_task;
        DELETE FROM duration_reports WHERE user_id = v_caller AND task_id = p_task;
        DELETE FROM planning_records WHERE user_id = v_caller AND task_id = p_task;
        UPDATE ai_memory_signals SET task_id = NULL WHERE user_id = v_caller AND task_id = p_task;
        UPDATE inbox_items SET placed_task_id = NULL WHERE user_id = v_caller AND placed_task_id = p_task;

        UPDATE tasks
        SET user_id = v_to_owner, project_id = p_to_list, section_id = p_to_section,
            reminder_at = NULL, reminder_silenced = false, taken_by = NULL,
            created_by = COALESCE(created_by, v_caller), updated_by = v_caller, updated_at = NOW()
        WHERE id = p_task;
    ELSE
        UPDATE tasks SET project_id = p_to_list, section_id = p_to_section, updated_by = v_caller, updated_at = NOW() WHERE id = p_task;
    END IF;
    RETURN true;
END $function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "cadence_move_task_to_list"(uuid, uuid, uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "cadence_move_task_to_list"(uuid, uuid, uuid) TO api_worker;--> statement-breakpoint

-- 7.12 Clear source_message_id when ON DELETE SET NULL clears source_conversation_id
CREATE OR REPLACE FUNCTION "ai_memories_clear_message_on_convo_null"() RETURNS trigger
 LANGUAGE plpgsql AS $function$
BEGIN
    IF OLD.source_conversation_id IS NOT NULL AND NEW.source_conversation_id IS NULL AND NEW.source_message_id IS NOT DISTINCT FROM OLD.source_message_id THEN
        NEW.source_message_id := NULL;
    END IF;
    RETURN NEW;
END $function$;--> statement-breakpoint
CREATE TRIGGER "ai_memories_clear_message_on_convo_null_trg"
    BEFORE UPDATE OF "source_conversation_id" ON "ai_memories"
    FOR EACH ROW EXECUTE FUNCTION "ai_memories_clear_message_on_convo_null"();--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO api_worker;
