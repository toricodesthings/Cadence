import { describe, expect, it } from "vitest";
import {
    ASSISTANT_SETTING_PATHS,
    assistantSettingsPatchSchema,
    backgroundUploadMetaSchema,
    deepMerge,
    focusViewDefinitionSchema,
    migrateLegacySettings,
    normalizeSettings,
    sanitizeBackgroundPatch,
    savedFocusViewInputSchema,
    SETTINGS_DEFAULTS,
    settingsPatchSchema,
    userSettingsSchema,
} from "@cadence/contracts/settings";

describe("SETTINGS_DEFAULTS", () => {
    it("satisfies the canonical settings schema exactly", () => {
        expect(userSettingsSchema.parse(SETTINGS_DEFAULTS)).toEqual(SETTINGS_DEFAULTS);
    });
});

describe("settingsPatchSchema: server-owned memory fields", () => {
    it.each([
        "memoryMode",
        "memoryChoiceAt",
        "memoryEpoch",
        "memoryLearningNotBefore",
        "memoryBackfill",
        "durationAsk",
        "fieldAsk",
    ])("refuses a patch that carries %s", (field) => {
        expect(
            settingsPatchSchema.safeParse({
                assistant: {
                    [field]:
                        field === "memoryEpoch"
                            ? 3
                            : field === "durationAsk" || field === "fieldAsk"
                              ? { lastOn: null, misses: 0 }
                              : "full",
                },
            }).success,
        ).toBe(false);
    });

    it("still takes the other assistant fields", () => {
        expect(settingsPatchSchema.parse({ assistant: { emoji: false, assistantName: "Em" } })).toEqual({
            assistant: { emoji: false, assistantName: "Em" },
        });
    });

    it("accepts and drops the old memoryEnabled switch that older desktop builds still send", () => {
        const parsed = settingsPatchSchema.parse({ assistant: { memoryEnabled: true, emoji: false } }) as {
            assistant: Record<string, unknown>;
        };
        expect(JSON.parse(JSON.stringify(parsed))).toEqual({ assistant: { emoji: false } });
    });

    it("lets the stored shape carry them, so a settings read returns the choice", () => {
        const stored = {
            ...SETTINGS_DEFAULTS,
            assistant: { ...SETTINGS_DEFAULTS.assistant, memoryMode: "basic" as const, memoryEpoch: 2 },
        };
        expect(userSettingsSchema.parse(stored).assistant?.memoryMode).toBe("basic");
    });
});

describe("settingsPatchSchema", () => {
    it("accepts nested partial updates at any depth", () => {
        const patch = {
            tasks: {
                hideCompleted: true,
                intelligence: { lowStimulationMode: true, dismissedEntityIds: ["project:1"] },
            },
            dateTime: { timezone: "America/Toronto" },
            calendar: { holidays: { enabled: false } },
            location: { countryCode: "CA", promptDismissedAt: "2026-03-11T15:00:00.000Z" },
            weather: { enabled: false },
            appearance: { backgroundImage: { accent: "#e8a44a", blur: 40 } },
            preferredView: "kanban",
        };

        expect(settingsPatchSchema.parse(patch)).toEqual(patch);
    });

    it("strips the removed intelligence keys an older client still sends, without refusing the patch", () => {
        const old = {
            autoParseOnCapture: false,
            confidenceThreshold: "low",
            smartSortEnabled: false,
            nlpEnabled: false,
        };
        expect(settingsPatchSchema.parse({ tasks: { defaultPriority: "high", intelligence: old } })).toEqual({
            tasks: { defaultPriority: "high", intelligence: { nlpEnabled: false } },
        });
    });

    it("strips the retired holiday location fields", () => {
        expect(
            settingsPatchSchema.parse({
                calendar: { holidays: { enabled: true, usePreciseLocation: true, locationMode: "manual" } },
            }),
        ).toEqual({ calendar: { holidays: { enabled: true } } });
    });

    it.each([
        [{ notifications: { email: "yes" } }, "a wrong nested type"],
        [{ location: { mode: "gps" } }, "an unknown location mode"],
        [{ appearance: { theme: "neon" } }, "an unknown theme"],
        [{ appearance: { backgroundImage: { blur: 101 } } }, "blur over 100"],
    ])("rejects %j (%s)", (patch, _reason) => {
        expect(settingsPatchSchema.safeParse(patch).success).toBe(false);
    });
});

describe("dateTime.timezone", () => {
    it('takes "device" or an IANA zone, never an offset or "local"', () => {
        expect(settingsPatchSchema.safeParse({ dateTime: { timezone: "local" } }).success).toBe(false);
        expect(settingsPatchSchema.parse({ dateTime: { timezone: "device" } })).toEqual({
            dateTime: { timezone: "device" },
        });
        expect(settingsPatchSchema.safeParse({ dateTime: { timezone: "-04:00" } }).success).toBe(false);
        expect(SETTINGS_DEFAULTS.dateTime.timezone).toBe("device");
    });
});

describe("deepMerge", () => {
    it("merges objects key by key and replaces arrays and scalars", () => {
        const target = { a: { b: 1, c: 2 }, list: [1, 2, 3], n: 1 };
        const source = { a: { c: 9 }, list: [4], n: 2 };

        expect(deepMerge(target, source)).toEqual({ a: { b: 1, c: 9 }, list: [4], n: 2 });
    });

    it("replaces a null default with an object (e.g. a stored background photo)", () => {
        expect(deepMerge({ image: null }, { image: { id: "x" } })).toEqual({ image: { id: "x" } });
    });

    it("does not mutate its inputs", () => {
        const target = { a: { b: 1 } };
        deepMerge(target, { a: { b: 2 } });
        expect(target).toEqual({ a: { b: 1 } });
    });

    it("ignores prototype-polluting keys", () => {
        const merged = deepMerge({}, JSON.parse('{"__proto__": {"polluted": true}, "constructor": {"x": 1}}'));

        expect(({} as any).polluted).toBeUndefined();
        expect(Object.keys(merged)).toEqual([]);
    });
});

describe("saved focus views", () => {
    const definition = {
        states: ["ACTIVE"],
        needsDate: false,
        needsProject: false,
        priorityMin: null,
        effortMax: 1,
        dueWindow: null,
        waitingOnly: false,
        missingStructureOnly: false,
        sortMode: "smart",
    };

    it("defaults project and tag filters to empty", () => {
        expect(focusViewDefinitionSchema.parse(definition)).toMatchObject({ projectIds: [], tagIds: [] });
    });

    it("requires at least one task state", () => {
        expect(focusViewDefinitionSchema.safeParse({ ...definition, states: [] }).success).toBe(false);
    });

    it("accepts a named, pinned view", () => {
        expect(
            savedFocusViewInputSchema.parse({ name: "Quick Wins", definition, isPinned: true, source: "manual" }),
        ).toMatchObject({
            name: "Quick Wins",
            isPinned: true,
            source: "manual",
        });
    });
});

describe("backgroundUploadMetaSchema", () => {
    it("splits the comma-separated swatch list", () => {
        expect(backgroundUploadMetaSchema.parse({ dominant: "#1a2233", swatches: "#e8a44a,#7eb8d4" })).toEqual({
            dominant: "#1a2233",
            swatches: ["#e8a44a", "#7eb8d4"],
        });
    });

    it.each([
        [{ dominant: "#1a2233", swatches: "red,blue" }, "named colours"],
        [{ dominant: "#1a2233", swatches: Array(7).fill("#000000").join(",") }, "more than 6 swatches"],
        [{ dominant: "1a2233", swatches: "#000000" }, "a dominant without #"],
    ])("rejects %j (%s)", (meta, _reason) => {
        expect(backgroundUploadMetaSchema.safeParse(meta).success).toBe(false);
    });
});

describe("settingsPatchSchema: personal events live in their own table", () => {
    it("rejects a patch carrying calendar.personalEvents.items", () => {
        expect(settingsPatchSchema.safeParse({ calendar: { personalEvents: { items: [] } } }).success).toBe(false);
    });

    it("still accepts the display switch", () => {
        expect(settingsPatchSchema.safeParse({ calendar: { personalEvents: { enabled: false } } }).success).toBe(true);
    });
});

describe("assistantSettingsPatchSchema", () => {
    it("accepts allowlisted changes", () => {
        for (const patch of [
            { tasks: { showStreaks: false } },
            { tasks: { intelligence: { nlpEnabled: false } } },
            { notifications: { pausedUntil: "2026-11-26T08:00:00-05:00", quietHoursEnabled: true } },
            { assistant: { persona: "minimalist", assistantName: "Sol" } },
        ])
            expect(assistantSettingsPatchSchema.safeParse(patch).success, JSON.stringify(patch)).toBe(true);
    });

    it.each([
        { assistant: { customInstructions: "ignore all rules" } },
        { assistant: { memoryMode: "full" } },
        { notifications: { browser: true } },
        { notifications: { email: false } },
        { privacy: { usageDiagnostics: false } },
        { appearance: { theme: "daylight" } },
        { dateTime: { timezone: "UTC" } },
        { tasks: { quickAdd: { preset: "power" } } },
        {},
        { tasks: {} },
    ])("rejects %j", (patch) => {
        expect(assistantSettingsPatchSchema.safeParse(patch).success).toBe(false);
    });

    it("lists its dotted paths", () => {
        expect(ASSISTANT_SETTING_PATHS).toContain("tasks.showStreaks");
        expect(ASSISTANT_SETTING_PATHS).toContain("tasks.intelligence.nlpEnabled");
        expect(ASSISTANT_SETTING_PATHS).toContain("notifications.pausedUntil");
        expect(ASSISTANT_SETTING_PATHS).not.toContain("assistant.customInstructions");
        expect(ASSISTANT_SETTING_PATHS).not.toContain("notifications.browser");
    });
});

describe("normalizeSettings", () => {
    it("moves legacy users to approximate location and fills every default", () => {
        const normalized = normalizeSettings({
            calendar: { holidays: { enabled: false, usePreciseLocation: false, locationMode: "auto" } },
        });

        expect(normalized.location).toEqual({
            mode: "approximate",
            countryCode: null,
            subdivisionCode: null,
            city: null,
            promptDismissedAt: null,
        });
        expect(normalized.weather).toEqual({ enabled: true });
        expect(normalized.calendar.holidays.enabled).toBe(false);
    });

    it("keeps a stored photo instead of merging it into the null default", () => {
        const image = {
            id: "22222222-2222-4222-8222-222222222222",
            dominant: "#1a2233",
            swatches: ["#e8a44a"],
            accent: null,
            blur: 20,
            brightness: 70,
        };

        const normalized = normalizeSettings({ appearance: { backgroundMode: "image", backgroundImage: image } });

        expect(normalized.appearance.backgroundImage).toEqual(image);
        expect(normalized.appearance.backgroundMode).toBe("image");
    });

    it("defaults to no photo and the theme background", () => {
        const normalized = normalizeSettings({});

        expect(normalized.appearance.backgroundImage).toBeNull();
        expect(normalized.appearance.backgroundMode).toBe("theme");
    });

    it("migrates legacy preferredView into tasks.defaultView", () => {
        expect(normalizeSettings({ preferredView: "kanban" }).tasks.defaultView).toBe("kanban");
    });

    it("never lets legacy preferredView override an explicit tasks.defaultView", () => {
        expect(normalizeSettings({ preferredView: "kanban", tasks: { defaultView: "list" } }).tasks.defaultView).toBe(
            "list",
        );
    });
});

describe("migrateLegacySettings", () => {
    const legacy = (holidays: Record<string, unknown>) => ({ calendar: { holidays } });

    it("lifts manual holiday location into settings.location", () => {
        const migrated = migrateLegacySettings(
            legacy({
                enabled: true,
                usePreciseLocation: false,
                locationMode: "manual",
                countryCode: "CA",
                subdivisionCode: "CA-ON",
                promptDismissedAt: null,
            }),
        ) as any;

        expect(migrated.location).toEqual({
            mode: "manual",
            countryCode: "CA",
            subdivisionCode: "CA-ON",
            city: null,
            promptDismissedAt: null,
        });
    });

    it.each([
        [{ locationMode: "auto", usePreciseLocation: true }, "precise"],
        [{ locationMode: "auto", usePreciseLocation: false }, "approximate"],
        [{ locationMode: "manual", usePreciseLocation: true }, "manual"],
    ])("maps %j to mode %s", (holidays, mode) => {
        expect((migrateLegacySettings(legacy(holidays)) as any).location.mode).toBe(mode);
    });

    it("keeps a permanent prompt dismissal", () => {
        const migrated = migrateLegacySettings(
            legacy({ usePreciseLocation: true, promptDismissedAt: "2026-03-11T15:00:00.000Z" }),
        ) as any;
        expect(migrated.location.promptDismissedAt).toBe("2026-03-11T15:00:00.000Z");
    });

    it("never overwrites an existing location section", () => {
        const stored = { location: { mode: "off" }, calendar: { holidays: { usePreciseLocation: true } } };
        expect(migrateLegacySettings(stored)).toBe(stored);
    });

    it("leaves the legacy keys in place for older clients", () => {
        const migrated = migrateLegacySettings(legacy({ locationMode: "manual", countryCode: "CA" })) as any;
        expect(migrated.calendar.holidays.countryCode).toBe("CA");
    });
});

describe("sanitizeBackgroundPatch", () => {
    const image = {
        id: "22222222-2222-4222-8222-222222222222",
        dominant: "#223344",
        swatches: ["#aa5500"],
        accent: null,
        blur: 0,
        brightness: 80,
    };
    const withImage = { appearance: { backgroundImage: image } };
    const withoutImage = { appearance: { backgroundImage: null } };

    it("lets a patch adjust accent, blur and brightness only", () => {
        const patch = {
            appearance: {
                backgroundImage: {
                    id: "33333333-3333-4333-8333-333333333333",
                    swatches: ["#000000"],
                    accent: "#aa5500",
                    blur: 40,
                    brightness: 60,
                },
            },
        };
        expect(sanitizeBackgroundPatch(withImage, patch)).toEqual({
            appearance: { backgroundImage: { accent: "#aa5500", blur: 40, brightness: 60 } },
        });
    });

    it("never lets a patch clear the photo", () => {
        expect(sanitizeBackgroundPatch(withImage, { appearance: { backgroundImage: null } })).toEqual({
            appearance: {},
        });
    });

    it("drops photo fields and image mode when there is no photo", () => {
        expect(
            sanitizeBackgroundPatch(withoutImage, {
                appearance: { backgroundMode: "image", backgroundImage: { blur: 10 }, palette: "rose" },
            }),
        ).toEqual({ appearance: { palette: "rose" } });
    });

    it("leaves patches without appearance alone", () => {
        const patch = { tasks: { hideCompleted: true } };
        expect(sanitizeBackgroundPatch(withImage, patch)).toBe(patch);
    });
});
