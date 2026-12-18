import { eq } from "drizzle-orm";
import type { Context } from "hono";
import type { SettingsView, UserSettings } from "@cadence/contracts/settings";
import { users } from "../../db/schema";
import { hashIdentifier, logger } from "../../platform/log";
import { getRequestId } from "../../platform/request-log";
import type { Tx } from "../../types/db";
import { normalizeSettings } from "./settings.service";

export async function readSettings(tx: Tx, userId: string): Promise<SettingsView> {
    const [user] = await tx.select({ settings: users.settings }).from(users).where(eq(users.id, userId)).limit(1);
    return normalizeSettings(user?.settings ?? {});
}

export async function writeSettings(
    tx: Tx,
    userId: string,
    settings: UserSettings,
    image?: string | null,
): Promise<SettingsView> {
    const [row] = await tx
        .update(users)
        .set({ settings, ...(image !== undefined && { image }) })
        .where(eq(users.id, userId))
        .returning({ settings: users.settings });
    return normalizeSettings(row?.settings ?? {});
}

export async function deletePhotos(bucket: R2Bucket, prefix: string, keepKey?: string): Promise<void> {
    let cursor: string | undefined;
    do {
        const page = await bucket.list({ prefix, cursor });
        const keys = page.objects.map((object) => object.key).filter((key) => key !== keepKey);
        if (keys.length > 0) await bucket.delete(keys);
        cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
}

export async function warnCleanupFailed(c: Context, event: string, userId: string, error: unknown): Promise<void> {
    logger.warn("storage", event, {
        requestId: getRequestId(c),
        userHash: await hashIdentifier(userId),
        message: error instanceof Error ? error.message : String(error),
    });
}
