import { eq } from "drizzle-orm";
import {
    deepMerge,
    SETTINGS_DEFAULTS,
    type DeepPartial,
    type LocationMode,
    type SettingsView,
    type UserSettings,
} from "@cadence/contracts/settings";
import { isZone } from "@cadence/domain/time";
import { users } from "../../db/schema";
import type { Tx } from "../../types/db";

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

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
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

export function normalizeSettings(stored: unknown): SettingsView {
    const merged = deepMerge<SettingsView>(SETTINGS_DEFAULTS, migrateLegacySettings(stored));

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

export async function patchSettings(
    tx: Tx,
    userId: string,
    patch: DeepPartial<UserSettings>,
): Promise<{ before: SettingsView; after: SettingsView }> {
    const [user] = await tx
        .select({ settings: users.settings })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1)
        .for("update");

    const before = normalizeSettings(user?.settings ?? {});
    const merged = deepMerge<SettingsView>(before, sanitizeBackgroundPatch(before, patch));
    if (JSON.stringify(merged) === JSON.stringify(before)) return { before, after: before };

    const [updated] = await tx
        .update(users)
        .set({
            settings: merged,
            ...(isZone(merged.dateTime?.timezone) && { timeZone: merged.dateTime.timezone }),
        })
        .where(eq(users.id, userId))
        .returning({ settings: users.settings });

    return { before, after: normalizeSettings(updated?.settings ?? {}) };
}
