import { Hono } from "hono";
import type { AppEnv } from "../../platform/types";
import { z } from "zod";
import { AVATAR_LIMITS, type SettingsView } from "@cadence/contracts/settings";
import { fetchMistwoodUserinfo } from "../../platform/auth";
import { withCallerRls } from "../../platform/rls";
import { apiValidator } from "../../platform/validation";
import type { Tx } from "../../types/db";
import type { Env } from "../../types/env";
import {
    AVATAR_CACHE_CONTROL,
    avatarObjectKey,
    avatarPrefix,
    avatarUrl,
    deletePhotos,
    prepareWebpPhoto,
    putAndPersistPhoto,
    readSettings,
    requireBucket,
    serveWebpPhoto,
    writeSettings,
} from "./user-photos";

async function setPicture(
    tx: Tx,
    userId: string,
    publicImage: string | null,
    cadenceOverridePicture: string | null,
): Promise<SettingsView> {
    const current = await readSettings(tx, userId);
    return writeSettings(
        tx,
        userId,
        { ...current, profile: { ...current.profile, picture: cadenceOverridePicture } },
        publicImage,
    );
}

export const avatarRoutes = new Hono<AppEnv>()
    .put("/", apiValidator("form", z.object({ file: z.instanceof(File) })), async (c) => {
        const userId = c.get("userId");
        const bytes = await prepareWebpPhoto(c.req.valid("form").file, {
            maxBytes: AVATAR_LIMITS.maxBytes,
            maxDimension: AVATAR_LIMITS.maxDimension,
            label: "Picture",
        });
        const bucket = requireBucket(c.env, "Picture");
        const id = crypto.randomUUID();
        const url = avatarUrl(userId, id);
        const settings = await putAndPersistPhoto(
            c,
            {
                bucket,
                key: avatarObjectKey(userId, id),
                bytes,
                cacheControl: AVATAR_CACHE_CONTROL,
                prefix: avatarPrefix(userId),
                cleanupEvent: "avatar_cleanup_failed",
                userId,
            },
            () => withCallerRls(c, (tx) => setPicture(tx, userId, url, url)),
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
    (c) => {
        const { userId, id } = c.req.valid("param");
        return serveWebpPhoto(
            c,
            requireBucket(c.env, "Picture"),
            avatarObjectKey(userId, id),
            AVATAR_CACHE_CONTROL,
            "Picture",
        );
    },
);
