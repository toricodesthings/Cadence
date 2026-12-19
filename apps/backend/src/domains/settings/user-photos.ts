import { eq } from "drizzle-orm";
import type { Context } from "hono";
import {
    BACKGROUND_IMAGE_LIMITS,
    normalizeSettings,
    type SettingsView,
    type UserSettings,
} from "@cadence/contracts/settings";
import { users } from "../../db/schema";
import { AppError, throwIfNotFound } from "../../platform/errors";
import { hashIdentifier, logger } from "../../platform/log";
import { getRequestId } from "../../platform/request-log";
import { requireBucket, sanitizeStillWebp, webpResponse } from "../../platform/webp";
import type { Tx } from "../../types/db";

export const AVATAR_CACHE_CONTROL = "public, max-age=31536000, immutable";
export const BACKGROUND_CACHE_CONTROL = "private, max-age=31536000, immutable";
export const BACKGROUND_MAX_DIMENSION = BACKGROUND_IMAGE_LIMITS.serverMaxDimension;

export const avatarPrefix = (userId: string) => `avatars/${userId}/`;
export const avatarObjectKey = (userId: string, id: string) => `${avatarPrefix(userId)}${id}.webp`;
export const avatarUrl = (userId: string, id: string) => `/api/v1/avatars/${userId}/${id}`;
export const backgroundPrefix = (userId: string) => `backgrounds/${userId}/`;
export const backgroundObjectKey = (userId: string, id: string) => `${backgroundPrefix(userId)}${id}.webp`;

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

export async function prepareWebpPhoto(file: File, opts: { maxBytes: number; maxDimension: number; label: string }) {
    if (file.size > opts.maxBytes) throw new AppError(413, "IMAGE_TOO_LARGE", `${opts.label} is too large`);
    return sanitizeStillWebp(new Uint8Array(await file.arrayBuffer()), {
        maxDimension: opts.maxDimension,
        label: opts.label,
    }).bytes;
}

export async function serveWebpPhoto(c: Context, bucket: R2Bucket, key: string, cacheControl: string, label: string) {
    const object = await bucket.get(key, { onlyIf: c.req.raw.headers });
    throwIfNotFound(object, label);
    return webpResponse(object, cacheControl);
}

export async function putAndPersistPhoto<T>(
    c: Context,
    opts: {
        bucket: R2Bucket;
        key: string;
        bytes: Uint8Array;
        cacheControl: string;
        prefix: string;
        cleanupEvent: string;
        userId: string;
    },
    persist: () => Promise<T>,
): Promise<T> {
    await opts.bucket.put(opts.key, opts.bytes, {
        httpMetadata: { contentType: "image/webp", cacheControl: opts.cacheControl },
    });
    const result = await persist().catch(async (error) => {
        await opts.bucket.delete(opts.key).catch(() => undefined);
        throw error;
    });
    await deletePhotos(opts.bucket, opts.prefix, opts.key).catch((error) =>
        warnCleanupFailed(c, opts.cleanupEvent, opts.userId, error),
    );
    return result;
}

export { requireBucket };
