import { z } from "zod";
import { instantSchema, wallTimeSchema, zoneSchema } from "./common";
import { TASK_PRIORITY_NAMES } from "./constants";
import { isWallTime } from "./zone";
import { DATE_STYLES } from "@cadence/nlp/core";
import type { FocusViewDefinition } from "@cadence/nlp/focus-views";

export const CUSTOM_INSTRUCTIONS_MAX = 600;
export const PALETTE_IDS = ["lantern", "ember", "rose", "violet", "sapphire", "jade", "copper", "frost"] as const;

export const focusViewSourceSchema = z.enum(["preset", "composed", "manual"]);
export type FocusViewSource = z.infer<typeof focusViewSourceSchema>;
export const focusViewSortModeSchema = z.enum(["smart", "priority", "manual"]);
export type FocusViewSortMode = z.infer<typeof focusViewSortModeSchema>;
export const focusViewDefinitionSchema = z.object({
    states: z
        .array(z.enum(["ACTIVE", "WAITING", "COMPLETE", "ARCHIVED"]))
        .min(1)
        .max(8),
    projectIds: z.array(z.uuid()).max(100).default([]),
    tagIds: z.array(z.uuid()).max(100).default([]),
    needsDate: z.boolean(),
    needsProject: z.boolean(),
    priorityMin: z.number().int().min(0).max(4).nullable(),
    effortMin: z.number().int().min(1).max(3).nullable().default(null),
    effortMax: z.number().int().min(1).max(3).nullable(),
    durationMaxMinutes: z.number().int().min(1).nullable().default(null),
    dueWindow: z.enum(["overdue", "today", "this_week", "this_month"]).nullable(),
    waitingOnly: z.boolean(),
    missingStructureOnly: z.boolean(),
    sortMode: focusViewSortModeSchema,
}) satisfies z.ZodType<FocusViewDefinition>;
export type FocusViewDefinitionInput = z.infer<typeof focusViewDefinitionSchema>;

export const FOCUS_VIEW_ICONS = [
    "Zap",
    "Clock",
    "CalendarX",
    "UserCheck",
    "Brain",
    "CloudFog",
    "Sparkles",
    "Star",
    "Flag",
    "Target",
    "Coffee",
    "BookOpen",
    "Briefcase",
    "House",
    "Heart",
    "Leaf",
] as const;
export const FOCUS_VIEW_COLORS = ["lantern", "ember", "rose", "violet", "sapphire", "moonlit", "jade"] as const;
export const focusViewIconSchema = z.enum(FOCUS_VIEW_ICONS);
export const focusViewColorSchema = z.enum(FOCUS_VIEW_COLORS);
export type FocusViewIcon = z.infer<typeof focusViewIconSchema>;
export type FocusViewColor = z.infer<typeof focusViewColorSchema>;

export const FOCUS_PRESET_COLORS: Record<string, FocusViewColor> = {
    "quick-wins": "lantern",
    "due-soon": "sapphire",
    "needs-dates": "moonlit",
    waiting: "jade",
    "deep-focus": "violet",
    "clear-the-fog": "moonlit",
};

export const savedFocusViewInputSchema = z.object({
    name: z.string().trim().min(1).max(120),
    definition: focusViewDefinitionSchema,
    isPinned: z.boolean().optional(),
    source: focusViewSourceSchema.optional(),
    orderIndex: z.number().optional(),
    icon: focusViewIconSchema.nullable().optional(),
    color: focusViewColorSchema.nullable().optional(),
});

export const savedFocusViewPatchSchema = savedFocusViewInputSchema.partial().extend({
    definition: focusViewDefinitionSchema.optional(),
});

export const savedFocusViewRowSchema = z.object({
    id: z.uuid(),
    userId: z.uuid(),
    name: z.string(),
    needsDate: z.boolean(),
    needsProject: z.boolean(),
    priorityMin: z.number().int().nullable(),
    effortMin: z.number().int().nullable(),
    effortMax: z.number().int().nullable(),
    durationMaxMinutes: z.number().int().nullable(),
    dueWindow: z.enum(["overdue", "today", "this_week", "this_month"]).nullable(),
    waitingOnly: z.boolean(),
    missingStructureOnly: z.boolean(),
    sortMode: focusViewSortModeSchema,
    isPinned: z.boolean(),
    source: focusViewSourceSchema,
    orderIndex: z.number(),
    presetKey: z.string().nullable(),
    icon: focusViewIconSchema.nullable(),
    color: focusViewColorSchema.nullable(),
    isHidden: z.boolean(),
    createdAt: instantSchema,
    updatedAt: instantSchema,
});

export type SavedFocusViewRow = z.infer<typeof savedFocusViewRowSchema>;

export const savedFocusViewSchema = savedFocusViewRowSchema
    .pick({
        id: true,
        userId: true,
        name: true,
        isPinned: true,
        source: true,
        orderIndex: true,
        presetKey: true,
        icon: true,
        color: true,
        isHidden: true,
        createdAt: true,
        updatedAt: true,
    })
    .extend({ definition: focusViewDefinitionSchema });
export type SavedFocusView = z.infer<typeof savedFocusViewSchema>;

export const locationModeSchema = z.enum(["off", "approximate", "precise", "manual"]);
export type LocationMode = z.infer<typeof locationModeSchema>;

export const savedCitySchema = z.object({
    name: z.string().trim().min(1).max(120),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
});
export type SavedCity = z.infer<typeof savedCitySchema>;

const hexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const BACKGROUND_IMAGE_LIMITS = {
    maxBytes: 2.5 * 1024 * 1024,
    maxDimension: 2560,
    serverMaxDimension: 4096,
    maxSwatches: 6,
} as const;

export const backgroundImageSchema = z.object({
    id: z.uuid(),
    dominant: hexColorSchema,
    swatches: z.array(hexColorSchema).min(1).max(BACKGROUND_IMAGE_LIMITS.maxSwatches),
    accent: hexColorSchema.nullable(),
    blur: z.number().int().min(0).max(100),
    brightness: z.number().int().min(20).max(120),
});
export type BackgroundImage = z.infer<typeof backgroundImageSchema>;

export const AVATAR_LIMITS = { maxBytes: 64 * 1024, maxDimension: 512, size: 256 } as const;

export const avatarFileParamSchema = z.object({ userId: z.uuid(), id: z.uuid() });

export const BACKGROUND_IMAGE_DEFAULTS = { blur: 0, brightness: 80 } as const;

export const backgroundUploadMetaSchema = z.object({
    dominant: hexColorSchema,
    swatches: z
        .string()
        .max(BACKGROUND_IMAGE_LIMITS.maxSwatches * 8)
        .transform((value) => value.split(","))
        .pipe(z.array(hexColorSchema).min(1).max(BACKGROUND_IMAGE_LIMITS.maxSwatches)),
});

const fieldAskEntrySchema = z.object({
    lastOn: z.string().nullable(),
    misses: z.number().int().min(0),
    labels: z.array(z.string()).optional(),
});

export const userSettingsSchema = z.object({
    profile: z
        .object({
            name: z.string().trim().min(1).max(64).optional(),
            pronouns: z.string().optional(),
            birthday: z.string().nullable().optional(),
            picture: z.string().max(200).nullable().optional(),
        })
        .optional(),
    appearance: z
        .object({
            theme: z.enum(["twilight", "daylight", "system", "custom"]),
            accentIntensity: z.enum(["soft", "balanced", "vivid"]),
            motion: z.enum(["system", "full", "reduced"]),
            density: z.enum(["comfortable", "compact"]),
            palette: z.enum(PALETTE_IDS).optional(),
            themePreset: z
                .enum([
                    "default",
                    "daylight-default",
                    "spring-bloom",
                    "summer-coast",
                    "autumn-hearth",
                    "winter-frost",
                    "midnight-garden",
                    "golden-hour",
                    "custom",
                ])
                .optional(),
            loadingSeason: z.enum(["auto", "spring", "summer", "autumn", "winter"]).optional(),
            backgroundMode: z.enum(["theme", "custom", "image"]).optional(),
            backgroundColor: z
                .string()
                .regex(/^#[0-9a-fA-F]{6}$/)
                .nullable()
                .optional(),
            backgroundGradient: z.string().nullable().optional(),
            backgroundImage: backgroundImageSchema.nullable().optional(),
        })
        .optional(),
    notifications: z
        .object({
            email: z.boolean(),
            browser: z.boolean().optional(),
            taskReminders: z.boolean().optional(),
            habitReminders: z.boolean().optional(),
            dueDateAlerts: z.boolean().optional(),
            quietHoursEnabled: z.boolean().optional(),
            quietHoursStart: wallTimeSchema.nullable().optional(),
            quietHoursEnd: wallTimeSchema.nullable().optional(),
            habitReminderLeadMinutes: z
                .union([z.literal(0), z.literal(5), z.literal(10), z.literal(15), z.literal(30), z.literal(60)])
                .optional(),
            followUps: z.boolean().optional(),
            scheduleAlerts: z.boolean().optional(),
            blockLeadMinutes: z
                .union([z.literal(0), z.literal(5), z.literal(10), z.literal(15), z.literal(30), z.literal(60)])
                .optional(),
            fixedLeadMinutes: z
                .union([z.literal(0), z.literal(15), z.literal(30), z.literal(60), z.literal(120)])
                .optional(),
            dueHeadsUpDays: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(7)]).optional(),
            overdueDays: z.union([z.literal(0), z.literal(1), z.literal(3), z.literal(7)]).optional(),
            eventDaysBefore: z
                .array(z.union([z.literal(0), z.literal(1), z.literal(7)]))
                .max(3)
                .optional(),
            morningTime: z
                .string()
                .regex(/^\d{2}:\d{2}$/)
                .optional(),
            eveningTime: z
                .string()
                .regex(/^\d{2}:\d{2}$/)
                .optional(),
            pausedUntil: instantSchema.nullable().optional(),
            showHabitNavDueCount: z.boolean().optional(),
            bundleMissedRoutinePrompts: z.boolean().optional(),
        })
        .optional(),
    dateTime: z
        .object({
            weekStart: z.enum(["Sunday", "Monday", "Saturday"]),
            timezone: z.union([z.literal("device"), zoneSchema]),
            timeDisplay: z.enum(["12h", "24h"]),
            dateStyle: z.enum(DATE_STYLES).optional(),
        })
        .optional(),
    calendar: z
        .object({
            defaultView: z.enum(["month", "week", "day"]).optional(),
            timelineStartHour: z.number().int().min(0).max(23).optional(),
            dayEndHour: z.number().int().min(1).max(24).optional(),
            clutter: z
                .object({
                    showAllDay: z.boolean().optional(),
                    showTimedTasks: z.boolean().optional(),
                    showHabitAnchors: z.boolean().optional(),
                    showFixed: z.boolean().optional(),
                })
                .optional(),
            holidays: z
                .object({
                    enabled: z.boolean(),
                })
                .optional(),
            personalEvents: z
                .object({
                    enabled: z.boolean(),
                })
                .strict()
                .optional(),
        })
        .optional(),
    location: z
        .object({
            mode: locationModeSchema,
            countryCode: z.string().max(3).nullable(),
            subdivisionCode: z.string().max(10).nullable(),
            city: savedCitySchema.nullable(),
            promptDismissedAt: z.string().nullable(),
        })
        .optional(),
    weather: z
        .object({
            enabled: z.boolean(),
        })
        .optional(),
    tasks: z
        .object({
            defaultDueDate: z.enum(["None", "Today", "Tomorrow", "Next Week"]).nullable().optional(),
            defaultView: z.enum(["list", "kanban"]).optional(),
            defaultPriority: z.enum(TASK_PRIORITY_NAMES).optional(),
            newTaskPlacement: z.enum(["top", "bottom"]).optional(),
            hideTrash: z.boolean().optional(),
            hideCompleted: z.boolean().optional(),
            showDoneCelebration: z.boolean().optional(),
            showStreaks: z.boolean().optional(),
            autoTag: z.boolean().optional(),
            quickAdd: z
                .object({
                    preset: z.enum(["minimal", "planner", "power"]).optional(),
                    style: z.enum(["icon", "label"]).optional(),
                    actions: z.array(z.enum(["date", "priority", "project", "tag"])).optional(),
                })
                .optional(),
            intelligence: z
                .object({
                    nlpEnabled: z.boolean().optional(),
                    effortSuggestions: z.boolean().optional(),
                    smartPlacement: z.boolean().optional(),
                    focusViewsEnabled: z.boolean().optional(),
                    lowStimulationMode: z.boolean().optional(),
                    dismissedEntityIds: z.array(z.string()).optional(),
                    dismissedEntities: z
                        .array(
                            z.object({
                                entityType: z.string(),
                                dismissedAt: z.string(),
                                scope: z.enum(["once", "always"]),
                            }),
                        )
                        .optional(),
                })
                .optional(),
        })
        .optional(),
    shortcuts: z
        .object({
            enabled: z.boolean().optional(),
            bindings: z
                .object({
                    commandPalette: z.string().optional(),
                    newTask: z.string().optional(),
                    focusSearch: z.string().optional(),
                    toggleView: z.string().optional(),
                    completeTask: z.string().optional(),
                    archiveTask: z.string().optional(),
                })
                .optional(),
        })
        .optional(),
    integrations: z
        .object({
            googleCalendar: z
                .object({
                    enabled: z.boolean().optional(),
                    syncMode: z.enum(["one_way", "two_way"]).optional(),
                    includeCompleted: z.boolean().optional(),
                })
                .optional(),
            appleCalendar: z
                .object({
                    enabled: z.boolean().optional(),
                    syncMode: z.enum(["one_way", "two_way"]).optional(),
                })
                .optional(),
            notion: z
                .object({
                    enabled: z.boolean().optional(),
                    createBacklinks: z.boolean().optional(),
                })
                .optional(),
            obsidian: z
                .object({
                    enabled: z.boolean().optional(),
                    appendTaskLinks: z.boolean().optional(),
                })
                .optional(),
            ics: z
                .object({
                    enabled: z.boolean().optional(),
                    includeHabits: z.boolean().optional(),
                })
                .optional(),
        })
        .optional(),
    privacy: z
        .object({
            usageDiagnostics: z.boolean().optional(),
            crashReports: z.boolean().optional(),
            storeRecentSearches: z.boolean().optional(),
            legalAcceptedAt: z.string().nullable().optional(),
            legalVersion: z.string().nullable().optional(),
        })
        .optional(),
    assistant: z
        .object({
            persona: z.enum(["secretary", "coach", "minimalist", "companion"]).optional(),
            tone: z.enum(["neutral", "warm", "playful", "clinical"]).optional(),
            verbosity: z.enum(["terse", "balanced", "detailed"]).optional(),
            emoji: z.boolean().optional(),
            nickname: z.string().max(40).nullable().optional(),
            assistantName: z.string().max(40).optional(),
            customInstructions: z.string().max(CUSTOM_INSTRUCTIONS_MAX).nullable().optional(),
            proactiveSuggestions: z.boolean().optional(),
            memoryMode: z.enum(["off", "basic", "full"]).nullable().optional(),
            memoryChoiceAt: z.string().nullable().optional(),
            memoryEpoch: z.number().int().optional(),
            memoryLearningNotBefore: z.string().nullable().optional(),
            memoryBackfill: z
                .object({
                    since: z.string(),
                    before: z.string(),
                    chats: z.enum(["pending", "done"]),
                    notes: z.enum(["pending", "done"]),
                    learned: z.number().int().optional(),
                    doneAt: z.string().optional(),
                    failedNights: z.number().int().optional(),
                })
                .nullable()
                .optional(),
            durationAsk: z
                .object({ lastOn: z.string().nullable(), misses: z.number().int().min(0) })
                .nullable()
                .optional(),
            fieldAsk: z
                .object({ priority: fieldAskEntrySchema.optional(), effort: fieldAskEntrySchema.optional() })
                .nullable()
                .optional(),
            adaptiveTone: z.boolean().optional(),
            resumeLastChat: z.boolean().optional(),
        })
        .optional(),
    preferredView: z.enum(["list", "kanban"]).optional(),
});

export type UserSettings = z.infer<typeof userSettingsSchema>;

export const LEGAL_VERSION = "2026-11-25";

export type DeepPartial<T> =
    T extends Array<infer U> ? Array<DeepPartial<U>> : T extends object ? { [K in keyof T]?: DeepPartial<T[K]> } : T;

export type DeepRequired<T> =
    T extends Array<infer U> ? Array<DeepRequired<U>> : T extends object ? { [K in keyof T]-?: DeepRequired<T[K]> } : T;

type FullSettings = DeepRequired<Omit<UserSettings, "preferredView">>;
type FullNotifications = {
    [K in keyof FullSettings["notifications"]]: K extends "quietHoursStart" | "quietHoursEnd"
        ? string
        : FullSettings["notifications"][K];
};
export type SettingsView = {
    [K in keyof FullSettings]: K extends "notifications" ? FullNotifications : FullSettings[K];
};

function deepPartial(schema: z.ZodType): z.ZodType {
    if (schema instanceof z.ZodObject) {
        const shape = schema.shape;
        const out: Record<string, z.ZodType> = {};
        for (const [k, v] of Object.entries(shape)) {
            out[k] = deepPartial(v as z.ZodType).optional();
        }
        const partial = z.object(out);
        return schema._zod.def.catchall instanceof z.ZodNever ? partial.strict() : partial;
    }
    if (schema instanceof z.ZodOptional) return deepPartial(schema.unwrap() as z.ZodType).optional();
    if (schema instanceof z.ZodNullable) return deepPartial(schema.unwrap() as z.ZodType).nullable();
    if (schema instanceof z.ZodArray) return z.array(deepPartial(schema.element as z.ZodType));
    return schema;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function deepMerge<R = Record<string, unknown>>(target: unknown, source: unknown): R {
    const output: Record<string, unknown> = Object.assign({}, target);
    if (isPlainObject(target) && isPlainObject(source)) {
        for (const key of Object.keys(source)) {
            if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
            output[key] =
                isPlainObject(source[key]) && isPlainObject(target[key])
                    ? deepMerge(target[key], source[key])
                    : source[key];
        }
    }
    return output as R;
}

const SERVER_OWNED_ASSISTANT = {
    memoryMode: true,
    memoryChoiceAt: true,
    memoryEpoch: true,
    memoryLearningNotBefore: true,
    memoryBackfill: true,
    durationAsk: true,
    fieldAsk: true,
} as const;
const patchSource = userSettingsSchema.extend({
    profile: userSettingsSchema.shape.profile.unwrap().omit({ picture: true }).optional(),
    assistant: userSettingsSchema.shape.assistant
        .unwrap()
        .omit(SERVER_OWNED_ASSISTANT)
        .extend({
            memoryEnabled: z
                .unknown()
                .transform(() => undefined)
                .optional(),
        })
        .strict()
        .optional(),
});
export const settingsPatchSchema = deepPartial(patchSource) as z.ZodType<DeepPartial<UserSettings>>;

const tasksSettings = userSettingsSchema.shape.tasks.unwrap();
const assistantPatchSource = z
    .object({
        tasks: tasksSettings
            .pick({
                showStreaks: true,
                hideCompleted: true,
                hideTrash: true,
                showDoneCelebration: true,
                newTaskPlacement: true,
                defaultView: true,
                defaultDueDate: true,
                defaultPriority: true,
                autoTag: true,
            })
            .extend({
                intelligence: tasksSettings.shape.intelligence
                    .unwrap()
                    .pick({ nlpEnabled: true, effortSuggestions: true, smartPlacement: true, focusViewsEnabled: true })
                    .strict()
                    .optional(),
            })
            .strict()
            .optional(),
        notifications: userSettingsSchema.shape.notifications
            .unwrap()
            .omit({ email: true, browser: true })
            .strict()
            .optional(),
        assistant: userSettingsSchema.shape.assistant
            .unwrap()
            .pick({
                persona: true,
                assistantName: true,
                nickname: true,
                emoji: true,
                proactiveSuggestions: true,
                adaptiveTone: true,
                resumeLastChat: true,
            })
            .strict()
            .optional(),
    })
    .strict();

export const assistantSettingsPatchSchema = (
    deepPartial(assistantPatchSource) as z.ZodType<DeepPartial<UserSettings>>
).refine(
    (patch) => Object.values(patch).some((section) => section && Object.keys(section).length > 0),
    "Change at least one setting",
);

export const ASSISTANT_SETTING_PATHS: readonly string[] = (function paths(schema: z.ZodType, prefix = ""): string[] {
    if (schema instanceof z.ZodOptional || schema instanceof z.ZodNullable)
        return paths(schema.unwrap() as z.ZodType, prefix);
    if (!(schema instanceof z.ZodObject)) return [prefix];
    return Object.entries(schema.shape).flatMap(([key, value]) =>
        paths(value as z.ZodType, prefix ? `${prefix}.${key}` : key),
    );
})(assistantPatchSource);

export const SETTINGS_DEFAULTS = {
    profile: {
        pronouns: "",
        birthday: null as string | null,
        picture: null as string | null,
    },
    appearance: {
        theme: "twilight" as const,
        accentIntensity: "balanced" as const,
        motion: "system" as const,
        density: "comfortable" as const,
        palette: "lantern" as const,
        themePreset: "default" as const,
        loadingSeason: "auto" as const,
        backgroundMode: "theme" as const,
        backgroundColor: null as string | null,
        backgroundGradient: null as string | null,
        backgroundImage: null as BackgroundImage | null,
    },
    notifications: {
        email: true,
        browser: false,
        taskReminders: true,
        habitReminders: true,
        dueDateAlerts: true,
        quietHoursEnabled: false,
        quietHoursStart: "22:00",
        quietHoursEnd: "07:00",
        habitReminderLeadMinutes: 15 as 0 | 5 | 10 | 15 | 30 | 60,
        followUps: true,
        scheduleAlerts: true,
        blockLeadMinutes: 10 as 0 | 5 | 10 | 15 | 30 | 60,
        fixedLeadMinutes: 30 as 0 | 15 | 30 | 60 | 120,
        dueHeadsUpDays: 1 as 0 | 1 | 2 | 7,
        overdueDays: 3 as 0 | 1 | 3 | 7,
        eventDaysBefore: [0] as Array<0 | 1 | 7>,
        morningTime: "09:00",
        eveningTime: "19:00",
        pausedUntil: null as string | null,
        showHabitNavDueCount: true,
        bundleMissedRoutinePrompts: true,
    },
    dateTime: {
        weekStart: "Sunday" as const,
        timezone: "device" as const,
        timeDisplay: "12h" as const,
        dateStyle: "mdy" as const,
    },
    calendar: {
        defaultView: "month" as const,
        timelineStartHour: 7,
        dayEndHour: 22,
        clutter: {
            showAllDay: true,
            showTimedTasks: true,
            showHabitAnchors: true,
            showFixed: true,
        },
        holidays: {
            enabled: true,
        },
        personalEvents: {
            enabled: true,
        },
    },
    location: {
        mode: "approximate" as LocationMode,
        countryCode: null as string | null,
        subdivisionCode: null as string | null,
        city: null as SavedCity | null,
        promptDismissedAt: null as string | null,
    },
    weather: {
        enabled: true,
    },
    tasks: {
        defaultDueDate: null as "None" | "Today" | "Tomorrow" | "Next Week" | null,
        defaultView: "list" as const,
        defaultPriority: "none" as const,
        newTaskPlacement: "bottom" as const,
        hideCompleted: false,
        hideTrash: false,
        showDoneCelebration: true,
        showStreaks: true,
        autoTag: true,
        quickAdd: {
            preset: "planner" as const,
            style: "label" as const,
            actions: ["date", "priority", "project"] as Array<"date" | "priority" | "project" | "tag">,
        },
        intelligence: {
            nlpEnabled: true,
            effortSuggestions: true,
            smartPlacement: true,
            focusViewsEnabled: true,
            lowStimulationMode: false,
            dismissedEntityIds: [] as string[],
            dismissedEntities: [] as Array<{ entityType: string; dismissedAt: string; scope: "once" | "always" }>,
        },
    },
    shortcuts: {
        enabled: true,
        bindings: {
            commandPalette: "mod+k",
            newTask: "t",
            focusSearch: "/",
            toggleView: "v",
            completeTask: "c",
            archiveTask: "e",
        },
    },
    integrations: {
        googleCalendar: {
            enabled: false,
            syncMode: "one_way" as const,
            includeCompleted: false,
        },
        appleCalendar: {
            enabled: false,
            syncMode: "one_way" as const,
        },
        notion: {
            enabled: false,
            createBacklinks: false,
        },
        obsidian: {
            enabled: false,
            appendTaskLinks: false,
        },
        ics: {
            enabled: false,
            includeHabits: false,
        },
    },
    privacy: {
        usageDiagnostics: true,
        crashReports: true,
        storeRecentSearches: true,
        legalAcceptedAt: null as string | null,
        legalVersion: null as string | null,
    },
    assistant: {
        persona: "secretary" as const,
        tone: "neutral" as const,
        verbosity: "balanced" as const,
        emoji: true,
        nickname: null as string | null,
        assistantName: "Emilie",
        customInstructions: null as string | null,
        proactiveSuggestions: true,
        memoryMode: null as "off" | "basic" | "full" | null,
        memoryChoiceAt: null as string | null,
        memoryEpoch: 0,
        memoryLearningNotBefore: null as string | null,
        memoryBackfill: null as {
            since: string;
            before: string;
            chats: "pending" | "done";
            notes: "pending" | "done";
            learned?: number;
            doneAt?: string;
            failedNights?: number;
        } | null,
        durationAsk: null as { lastOn: string | null; misses: number } | null,
        fieldAsk: null as {
            priority?: { lastOn: string | null; misses: number; labels?: string[] };
            effort?: { lastOn: string | null; misses: number; labels?: string[] };
        } | null,
        adaptiveTone: true,
        resumeLastChat: true,
    },
} as const satisfies Record<string, unknown>;

function pickImageAdjustments(requested: unknown): Record<string, unknown> | null {
    if (!requested || typeof requested !== "object") return null;
    const reqRecord = requested as Record<string, unknown>;
    const adjustments = Object.fromEntries(
        (["accent", "blur", "brightness"] as const).flatMap((key) =>
            reqRecord[key] !== undefined ? [[key, reqRecord[key]]] : [],
        ),
    );
    return Object.keys(adjustments).length > 0 ? adjustments : null;
}

export function sanitizeBackgroundPatch<T extends object>(
    stored: { appearance?: { backgroundImage?: unknown } },
    patch: T,
): T {
    const appearance = (patch as { appearance?: unknown }).appearance;
    if (!appearance || typeof appearance !== "object") return patch;
    const hasImage = Boolean(stored.appearance?.backgroundImage);
    const next: Record<string, unknown> = { ...(appearance as Record<string, unknown>) };
    if ("backgroundImage" in next) {
        const adjustments = hasImage ? pickImageAdjustments(next.backgroundImage) : null;
        delete next.backgroundImage;
        if (adjustments) next.backgroundImage = adjustments;
    }
    if (next.backgroundMode === "image" && !hasImage) delete next.backgroundMode;
    return { ...patch, appearance: next };
}

export function migrateLegacySettings<T>(stored: T): T {
    if (!isPlainObject(stored) || stored.location !== undefined) return stored;
    const holidays = isPlainObject(stored.calendar) ? stored.calendar.holidays : undefined;
    if (!isPlainObject(holidays)) return stored;

    const mode: LocationMode =
        holidays.locationMode === "manual"
            ? "manual"
            : holidays.usePreciseLocation === true
              ? "precise"
              : "approximate";

    return {
        ...stored,
        location: {
            mode,
            countryCode: typeof holidays.countryCode === "string" ? holidays.countryCode : null,
            subdivisionCode: typeof holidays.subdivisionCode === "string" ? holidays.subdivisionCode : null,
            city: null,
            promptDismissedAt: typeof holidays.promptDismissedAt === "string" ? holidays.promptDismissedAt : null,
        },
    };
}

function withQuietHours(notifications: SettingsView["notifications"]): SettingsView["notifications"] {
    const { quietHoursStart: start, quietHoursEnd: end } = notifications;
    const defaults = SETTINGS_DEFAULTS.notifications;
    return {
        ...notifications,
        quietHoursStart: isWallTime(start) ? start : defaults.quietHoursStart,
        quietHoursEnd: isWallTime(end) ? end : defaults.quietHoursEnd,
    };
}

export function normalizeSettings(stored: unknown): SettingsView {
    const merged = deepMerge<SettingsView>(SETTINGS_DEFAULTS, migrateLegacySettings(stored));
    merged.notifications = withQuietHours(merged.notifications);

    if (isPlainObject(stored) && typeof stored.preferredView === "string") {
        const tasks = isPlainObject(stored.tasks) ? stored.tasks : undefined;
        if (!tasks?.defaultView) {
            merged.tasks = {
                ...merged.tasks,
                defaultView: stored.preferredView as SettingsView["tasks"]["defaultView"],
            };
        }
    }

    return merged;
}
