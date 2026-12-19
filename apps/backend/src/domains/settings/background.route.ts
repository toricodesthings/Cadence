import { Hono } from "hono";
import type { AppEnv } from "../../platform/types";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { uuidParamSchema } from "@cadence/contracts/common";
import {
    BACKGROUND_IMAGE_DEFAULTS,
    BACKGROUND_IMAGE_LIMITS,
    backgroundUploadMetaSchema,
} from "@cadence/contracts/settings";
import { AppError } from "../../platform/errors";
import { checkIdempotency, getIdempotencyKey, recordMutation } from "../../platform/idempotency";
import { withCallerRls } from "../../platform/rls";
import { apiValidator } from "../../platform/validation";
import {
    BACKGROUND_CACHE_CONTROL,
    BACKGROUND_MAX_DIMENSION,
    backgroundObjectKey,
    backgroundPrefix,
    deletePhotos,
    prepareWebpPhoto,
    putAndPersistPhoto,
    readSettings,
    requireBucket,
    serveWebpPhoto,
    writeSettings,
} from "./user-photos";

const UPLOAD_BODY_SLACK = 64 * 1024;
const uploadFormSchema = backgroundUploadMetaSchema.extend({ file: z.instanceof(File) });

export const backgroundRoutes = new Hono<AppEnv>()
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
            const bytes = await prepareWebpPhoto(file, {
                maxBytes: BACKGROUND_IMAGE_LIMITS.maxBytes,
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
            const settings = await putAndPersistPhoto(
                c,
                {
                    bucket,
                    key: backgroundObjectKey(userId, id),
                    bytes,
                    cacheControl: BACKGROUND_CACHE_CONTROL,
                    prefix: backgroundPrefix(userId),
                    cleanupEvent: "background_cleanup_failed",
                    userId,
                },
                () =>
                    withCallerRls(c, async (tx) => {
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
                    }),
            );
            return c.json({ data: settings }, 201);
        },
    )
    .get("/:id", apiValidator("param", uuidParamSchema), (c) =>
        serveWebpPhoto(
            c,
            requireBucket(c.env, "Background"),
            backgroundObjectKey(c.get("userId"), c.req.valid("param").id),
            BACKGROUND_CACHE_CONTROL,
            "Background",
        ),
    )
    .delete("/", async (c) => {
        const userId = c.get("userId");
        await deletePhotos(requireBucket(c.env, "Background"), backgroundPrefix(userId));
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
