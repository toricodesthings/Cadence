import { Hono } from "hono";
import { z } from "zod";
import { AVATAR_LIMITS, type SettingsView } from "@cadence/contracts/settings";
import { fetchMistwoodUserinfo, type AuthVariables } from "../../platform/auth";
import { withCallerRls } from "../../platform/caller-rls";
import { AppError, throwIfNotFound } from "../../platform/errors";
import { apiValidator } from "../../platform/validation";
import { requireBucket, sanitizeStillWebp, webpResponse } from "../../platform/webp";
import type { Tx } from "../../types/db";
import type { Env } from "../../types/env";
import { AVATAR_CACHE_CONTROL, avatarObjectKey, avatarPrefix, avatarUrl } from "./avatar-image";
import { deletePhotos, readSettings, warnCleanupFailed, writeSettings } from "./user-photos";

// users.image is what everyone sees; profile.picture marks it as Cadence's own, which stops the Mistwood sync.
async function setPicture(tx: Tx, userId: string, image: string | null, own: string | null): Promise<SettingsView> {
    const current = await readSettings(tx, userId);
    return writeSettings(tx, userId, { ...current, profile: { ...current.profile, picture: own } }, image);
}

export const avatarRoutes = new Hono<{ Bindings: Env; Variables: AuthVariables }>()
    .put("/", apiValidator("form", z.object({ file: z.instanceof(File) })), async (c) => {
        const userId = c.get("userId");
        const { file } = c.req.valid("form");
        if (file.size > AVATAR_LIMITS.maxBytes) throw new AppError(413, "IMAGE_TOO_LARGE", "Picture is too large");
        const { bytes } = sanitizeStillWebp(new Uint8Array(await file.arrayBuffer()), {
            maxDimension: AVATAR_LIMITS.maxDimension,
            label: "Picture",
        });
        const bucket = requireBucket(c.env, "Picture");
        const id = crypto.randomUUID();
        const key = avatarObjectKey(userId, id);
        await bucket.put(key, bytes, {
            httpMetadata: { contentType: "image/webp", cacheControl: AVATAR_CACHE_CONTROL },
        });

        const url = avatarUrl(userId, id);
        const settings = await withCallerRls(c, (tx) => setPicture(tx, userId, url, url)).catch(async (error) => {
            await bucket.delete(key).catch(() => undefined);
            throw error;
        });
        await deletePhotos(bucket, avatarPrefix(userId), key).catch((error) =>
            warnCleanupFailed(c, "avatar_cleanup_failed", userId, error),
        );
        return c.json({ data: settings });
    })
    .delete("/", async (c) => {
        const userId = c.get("userId");
        const authorization = c.req.header("Authorization");
        const info =
            authorization && c.env.MISTWOOD_ISSUER
                ? await fetchMistwoodUserinfo(c.env.MISTWOOD_ISSUER, authorization)
                : null;
        const settings = await withCallerRls(c, (tx) => setPicture(tx, userId, info?.picture?.trim() || null, null));
        await deletePhotos(requireBucket(c.env, "Picture"), avatarPrefix(userId));
        return c.json({ data: settings });
    });

export const avatarFileRoutes = new Hono<{ Bindings: Env }>().get(
    "/:userId/:id",
    apiValidator("param", z.object({ userId: z.uuid(), id: z.uuid() })),
    async (c) => {
        const { userId, id } = c.req.valid("param");
        const bucket = requireBucket(c.env, "Picture");
        const object = await bucket.get(avatarObjectKey(userId, id), { onlyIf: c.req.raw.headers });
        throwIfNotFound(object, "Picture");
        return webpResponse(object, AVATAR_CACHE_CONTROL);
    },
);
