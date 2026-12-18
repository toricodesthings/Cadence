export const BACKGROUND_CACHE_CONTROL = "private, max-age=31536000, immutable";

export const BACKGROUND_MAX_DIMENSION = 4096;

export function backgroundPrefix(userId: string): string {
    return `backgrounds/${userId}/`;
}

export function backgroundObjectKey(userId: string, id: string): string {
    return `${backgroundPrefix(userId)}${id}.webp`;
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
        const requested = next.backgroundImage;
        delete next.backgroundImage;
        if (hasImage && requested && typeof requested === "object") {
            const reqRecord = requested as Record<string, unknown>;
            const adjustments: Record<string, unknown> = {};
            for (const key of ["accent", "blur", "brightness"] as const) {
                if (reqRecord[key] !== undefined) adjustments[key] = reqRecord[key];
            }
            if (Object.keys(adjustments).length > 0) next.backgroundImage = adjustments;
        }
    }
    if (next.backgroundMode === "image" && !hasImage) delete next.backgroundMode;

    return { ...patch, appearance: next };
}
