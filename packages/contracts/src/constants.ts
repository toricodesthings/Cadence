import type { TaskPriority } from "./task";

export const TASK_PRIORITY_NAMES = ["none", "low", "medium", "high", "urgent"] as const;
export type TaskPriorityName = (typeof TASK_PRIORITY_NAMES)[number];

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
    0: "None",
    1: "Low",
    2: "Medium",
    3: "High",
    4: "Urgent",
};

export const TAG_PALETTE = [
    "default",
    "#ff7b72",
    "#d2a8ff",
    "#79c0ff",
    "#a5d6ff",
    "#7ee787",
    "#f2cc60",
    "#ff9800",
    "#f472b6",
    "#fb923c",
    "#2dd4bf",
    "#22d3ee",
    "#818cf8",
    "#a3e635",
    "#e879f9",
    "#38bdf8",
] as const;
export type TagPaletteColor = (typeof TAG_PALETTE)[number];

export const TAG_COLOR_NAMES = [
    "default",
    "red",
    "purple",
    "blue",
    "light-blue",
    "green",
    "yellow",
    "orange",
    "rose",
    "coral",
    "teal",
    "cyan",
    "indigo",
    "lime",
    "fuchsia",
    "sky",
] as const satisfies { length: (typeof TAG_PALETTE)["length"] };
export type TagColorName = (typeof TAG_COLOR_NAMES)[number];

export const ACCENT_COLORS = [
    "luminous-amber",
    "moonlit-blue",
    "sapphire",
    "ember-red",
    "forest-green",
    "violet",
    "rose",
    "teal",
    "sky",
    "indigo",
    "fuchsia",
    "emerald",
    "orange",
    "cyan",
] as const;
export type AccentColor = (typeof ACCENT_COLORS)[number];

export const ERROR_CODES = [
    "INVALID_REQUEST",
    "VALIDATION_ERROR",
    "PAYLOAD_TOO_LARGE",
    "TOO_MANY_REQUESTS",
    "UNAUTHORIZED",
    "TOKEN_EXPIRED",
    "INVALID_ISSUER",
    "INVALID_AUDIENCE",
    "AUTH_MISCONFIGURED",
    "AUTH_PROVIDER_UNAVAILABLE",
    "FORBIDDEN",
    "NOT_FOUND",
    "CONFLICT",
    "INVALID_TASK_SCHEDULE",
    "INVALID_RECURRENCE_RULE",
    "INVALID_SECTION",
    "INVALID_SCENARIO",
    "NOTE_TOO_LONG",
    "IMAGE_NOT_FOUND",
    "IMAGE_TOO_LARGE",
    "FILE_UNSUPPORTED",
    "FILE_LOCKED",
    "FILE_TOO_LONG",
    "UNSUPPORTED_IMAGE",
    "STORAGE_UNAVAILABLE",
    "STORAGE_FULL",
    "ACCOUNT_DELETION_UNAVAILABLE",
    "DATA_EXPORT_UNAVAILABLE",
    "AI_RATE_LIMITED",
    "AI_IMAGE_LIMITED",
    "AI_IMAGE_PENDING_LIMIT",
    "AI_SPEND_CAPPED",
    "AI_TIMEOUT",
    "AI_ABORTED",
    "AI_UPSTREAM_UNAVAILABLE",
    "AI_TOOL_FAILED",
    "AI_CONTENT_BLOCKED",
    "VIEW_ONLY",
    "OWNER_ONLY",
    "LINK_EXPIRED",
    "SHARE_LIMIT",
    "TAKE_SELF_ONLY",
    "SHARED_READ_ONLY",
    "STALE_WRITE",
    "MODE_SET",
    "PUSH_UNAVAILABLE",
    "UPSTREAM_ERROR",
    "SEED_FAILED",
    "INTERNAL_ERROR",
] as const;

export const LIVE_PROTOCOL = "cadence.live";

export const ORIGIN_HEADER = "X-Cadence-Origin";

export const PRESENCE_PROTOCOL = "cadence.presence";

export const NOTE_COLLAB_PROTOCOL = "cadence.collab";

export const WS_CLOSE = {
    reload: 4000,
    accountGone: 4001,
    sessionRevoked: 4002,
    badToken: 4401,
    forbidden: 4403,
    rateLimited: 4429,
    error: 1011,
} as const;

export const NOTE_MAX_CHARS = 50_000;

export const STEP_MAX_CHARS = 80;

export const HABIT_WEEKDAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"] as const;

export const MAX_ROUTINE_STEPS = 12;

export const MAX_ROUTINE_TIMES = 12;

export const APP_LINK_IDS = [
    "myfitnesspal",
    "gmail",
    "outlook",
    "google-calendar",
    "google-maps",
    "spotify",
    "notion",
    "youtube",
    "apple-mail",
    "apple-calendar",
    "apple-maps",
    "apple-music",
    "apple-notes",
    "apple-health",
    "shortcuts",
    "whatsapp",
    "slack",
    "microsoft-teams",
    "zoom",
    "obsidian",
] as const;

export const CHAT_IMAGE_LIMITS = {
    perMessage: 4,
    maxBytes: 1024 * 1024,
    maxDimension: 1600,
    serverMaxDimension: 2048,
    maxOriginalBytes: 25 * 1024 * 1024,
} as const;

export const NOTIFICATION_BATCH_MAX = 500;
