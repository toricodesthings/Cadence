import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { uuidParamSchema } from "@cadence/contracts/common";
import {
    BACKGROUND_IMAGE_DEFAULTS,
    BACKGROUND_IMAGE_LIMITS,
    backgroundUploadMetaSchema,
} from "@cadence/contracts/settings";
import type { AuthVariables } from "../../platform/auth";
import { AppError, throwIfNotFound } from "../../platform/errors";
import { checkIdempotency, getIdempotencyKey, recordMutation } from "../../platform/idempotency";
import { withCallerRls } from "../../platform/caller-rls";
import { apiValidator } from "../../platform/validation";
import type { Env } from "../../types/env";
import { requireBucket, sanitizeStillWebp, webpResponse } from "../../platform/webp";
import {
    BACKGROUND_CACHE_CONTROL,
    BACKGROUND_MAX_DIMENSION,
    backgroundObjectKey,
    backgroundPrefix,
} from "./background-image";
import type { SettingsView } from "@cadence/contracts/settings";
import { deletePhotos, readSettings, warnCleanupFailed, writeSettings } from "./user-photos";

const UPLOAD_BODY_SLACK = 64 * 1024;

const uploadFormSchema = backgroundUploadMetaSchema.extend({ file: z.instanceof(File) });

export const backgroundRoutes = new Hono<{ Bindings: Env; Variables: AuthVariables }>()
    .post(
        "/",
        bodyLimit({
            maxSize: BACKGROUND_IMAGE_LIMITS.maxBytes + UPLOAD_BODY_SLACK,
            onError: () => {
                throw new AppError(413, "IMAGE_TOO_LARGE", "Background image is too large");
            },
        }),
        apiValidator("form", uploadFormSchema),
        async (c) => {
            const userId = c.get("userId");
            const { file, dominant, swatches } = c.req.valid("form");
            if (file.size > BACKGROUND_IMAGE_LIMITS.maxBytes) {
                throw new AppError(413, "IMAGE_TOO_LARGE", "Background image is too large");
            }
            const { bytes } = sanitizeStillWebp(new Uint8Array(await file.arrayBuffer()), {
                maxDimension: BACKGROUND_MAX_DIMENSION,
                label: "Background image",
            });
            const bucket = requireBucket(c.env, "Background");
            const idempotencyKey = getIdempotencyKey(c);

            const replayed = await withCallerRls(c, async (tx) =>
                (await checkIdempotency(tx, userId, idempotencyKey)) ? readSettings(tx, userId) : null,
            );
            if (replayed) return c.json({ data: replayed }, 201);

            const id = crypto.randomUUID();
            const key = backgroundObjectKey(userId, id);
            await bucket.put(key, bytes, {
                httpMetadata: { contentType: "image/webp", cacheControl: BACKGROUND_CACHE_CONTROL },
            });

            let settings: SettingsView;
            try {
                settings = await withCallerRls(c, async (tx) => {
                    const current = await readSettings(tx, userId);
                    const previous = current.appearance?.backgroundImage ?? null;
                    const saved = await writeSettings(tx, userId, {
                        ...current,
                        appearance: {
                            ...current.appearance,
                            backgroundMode: "image",
                            backgroundImage: {
                                id,
                                dominant,
                                swatches,
                                accent: null,
                                blur: previous?.blur ?? BACKGROUND_IMAGE_DEFAULTS.blur,
                                brightness: previous?.brightness ?? BACKGROUND_IMAGE_DEFAULTS.brightness,
                            },
                        },
                    });
                    await recordMutation(tx, userId, idempotencyKey, id);
                    return saved;
                });
            } catch (error) {
                await bucket.delete(key).catch(() => undefined);
                throw error;
            }

            await deletePhotos(bucket, backgroundPrefix(userId), key).catch((error) =>
                warnCleanupFailed(c, "background_cleanup_failed", userId, error),
            );

            return c.json({ data: settings }, 201);
        },
    )
    .get("/:id", apiValidator("param", uuidParamSchema), async (c) => {
        const userId = c.get("userId");
        const { id } = c.req.valid("param");
        const bucket = requireBucket(c.env, "Background");

        const object = await bucket.get(backgroundObjectKey(userId, id), { onlyIf: c.req.raw.headers });
        throwIfNotFound(object, "Background");

        return webpResponse(object, BACKGROUND_CACHE_CONTROL);
    })
    .delete("/", async (c) => {
        const userId = c.get("userId");
        const bucket = requireBucket(c.env, "Background");

        await deletePhotos(bucket, backgroundPrefix(userId));

        const settings = await withCallerRls(c, async (tx) => {
            const current = await readSettings(tx, userId);
            const appearance = current.appearance ?? {};
            return writeSettings(tx, userId, {
                ...current,
                appearance: {
                    ...appearance,
                    backgroundImage: null,
                    backgroundMode: appearance.backgroundMode === "image" ? "theme" : appearance.backgroundMode,
                },
            });
        });

        return c.json({ data: settings });
    });
