import { eq } from "drizzle-orm";
import {
    deepMerge,
    migrateLegacySettings,
    normalizeSettings,
    sanitizeBackgroundPatch,
    type DeepPartial,
    type SettingsView,
    type UserSettings,
} from "@cadence/contracts/settings";
import { isZone } from "@cadence/domain/time";
import { users } from "../../db/schema";
import type { Tx } from "../../types/db";

export { migrateLegacySettings, normalizeSettings, sanitizeBackgroundPatch };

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
