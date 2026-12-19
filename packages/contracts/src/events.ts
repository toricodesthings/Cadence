import { z } from "zod";
import { errorCodeSchema, clientErrorCodeSchema } from "@cadence/contracts/common";

export const USAGE_EVENTS = [
    "capture.opened",
    "capture.submitted",
    "capture.clarify_opened",
    "capture.placed",
    "capture.discarded",
    "nlp.parse_completed",
    "nlp.entity_dismissed",
    "nlp.low_confidence_seen",
    "task.complete",
    "task.reschedule",
    "task.create",
    "task.reorder",
    "task.quick_action_used",
    "task.context_menu_opened",
    "task.context_menu_action",
    "habit.complete",
    "habit.skip",
    "habit.snooze",
    "habit.resume",
    "habit.pause",
    "habit.context_menu_opened",
    "habit.context_menu_action",
    "capture.context_menu_opened",
    "capture.context_menu_action",
    "inbox.capture",
    "inbox.process",
    "project.context_menu_opened",
    "project.context_menu_action",
    "schedule.open",
    "schedule.drag",
    "schedule.drop_completed",
    "schedule.quick_add_used",
    "schedule.context_menu_opened",
    "schedule.context_menu_action",
    "event.context_menu_opened",
    "event.context_menu_action",
    "shortcut.used",
    "command_palette.opened",
    "command_palette.result_opened",
    "reminder.presented",
    "reminder.deferred",
    "reminder.dismissed",
    "reminder.completed",
    "weekly_reset.started",
    "weekly_reset.abandoned",
    "weekly_reset.completed",
    "search.query",
    "export.request",
] as const;

export const TRACK_BATCH_MAX = 50;

export const usageEventMetadataSchema = z.object({
    surface: z.string().max(100).optional(),
    object_type: z.string().max(100).optional(),
    input_method: z.string().max(100).optional(),
    outcome: z.string().max(100).optional(),
    route: z.string().max(100).optional(),
    taskId: z.uuid().optional(),
});
export type UsageEventMetadata = z.infer<typeof usageEventMetadataSchema>;

export const trackEventSchema = z.object({
    event: z.enum(USAGE_EVENTS),
    metadata: usageEventMetadataSchema.optional(),
});

export const trackBatchSchema = z.object({
    events: z.array(trackEventSchema).min(1).max(TRACK_BATCH_MAX),
});

export type TrackEvent = z.infer<typeof trackEventSchema>;
export type UsageEvent = TrackEvent["event"];

export const STARTUP_PHASES = [
    "boot",
    "session",
    "restore",
    "jwt",
    "required_data",
    "chunks",
    "reveal",
    "visible_assets",
    "api",
    "api_body",
    "hydrate",
    "reveal_frame",
] as const;
export const STARTUP_ROUTES = [
    "capture",
    "today",
    "schedule",
    "routines",
    "list",
    "tag",
    "upcoming",
    "completed",
    "trash",
    "events",
    "browse",
    "weekly_reset",
    "other",
] as const;
export const PERFORMANCE_CACHE_CLASSES = ["warm", "cold", "provisional", "unknown"] as const;
export const PERFORMANCE_PLATFORMS = ["web", "desktop"] as const;
export const PERFORMANCE_VIEWPORTS = ["compact", "wide"] as const;
export const PERFORMANCE_CATEGORIES = [
    "workspace",
    "tasks",
    "projects",
    "tags",
    "inbox",
    "habits",
    "settings",
    "subtasks",
    "appearance",
    "other",
] as const;
export const PERFORMANCE_ENDPOINTS = [
    "workspace",
    "tasks_open",
    "tasks_capture",
    "tasks_schedule",
    "tasks_history",
    "tasks_batch",
    "task_detail",
    "settings",
    "notification_state",
    "focus_views",
    "inbox_clarifying",
    "inbox_kept",
    "habits_range",
    "habits",
    "projects",
    "tags",
    "subtasks",
    "appearance",
    "proxy",
    "debug_capabilities",
    "other",
] as const;
export const performanceSampleSchema = z
    .object({
        measurement_revision: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(1),
        build_id: z
            .string()
            .regex(/^[a-z0-9]{1,32}$/)
            .optional(),
        version: z
            .string()
            .regex(/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/)
            .max(40)
            .optional(),
        endpoint: z.enum(PERFORMANCE_ENDPOINTS).optional(),
        status: z.number().int().min(100).max(599).optional(),
        error_code: clientErrorCodeSchema.optional(),
        phase: z.enum(STARTUP_PHASES),
        route: z.enum(STARTUP_ROUTES),
        duration_ms: z.number().finite().min(0).max(600_000),
        elapsed_ms: z.number().finite().min(0).max(600_000),
        cache: z.enum(PERFORMANCE_CACHE_CLASSES),
        outcome: z.enum(["ready", "network_unavailable", "error", "timeout"]),
        platform: z.enum(PERFORMANCE_PLATFORMS),
        viewport: z.enum(PERFORMANCE_VIEWPORTS),
        category: z.enum(PERFORMANCE_CATEGORIES).default("workspace"),
        count: z.number().int().min(0).max(10_000).default(0),
        encoded_bytes: z.number().int().min(0).max(100_000_000).default(0),
        decoded_bytes: z.number().int().min(0).max(100_000_000).default(0),
    })
    .strict();
export const performanceBatchSchema = z
    .object({ samples: z.array(performanceSampleSchema).min(1).max(TRACK_BATCH_MAX) })
    .strict();
export type PerformanceSample = z.infer<typeof performanceSampleSchema>;

export const CLIENT_ERROR_KINDS = ["render", "runtime", "unhandled_rejection", "query", "mutation", "action"] as const;
export const CLIENT_ERROR_NAMES = [
    "Error",
    "TypeError",
    "ReferenceError",
    "RangeError",
    "SyntaxError",
    "ChunkLoadError",
    "Other",
] as const;
export const clientErrorSchema = z
    .object({
        kind: z.enum(CLIENT_ERROR_KINDS),
        name: z.enum(CLIENT_ERROR_NAMES),
        code: errorCodeSchema.optional(),
        route: z.enum(STARTUP_ROUTES),
        platform: z.enum(PERFORMANCE_PLATFORMS),
        version: z
            .string()
            .regex(/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/)
            .max(40),
    })
    .strict();
export const clientErrorBatchSchema = z
    .object({ errors: z.array(clientErrorSchema).min(1).max(TRACK_BATCH_MAX) })
    .strict();
export type ClientError = z.infer<typeof clientErrorSchema>;
