import { drawOnePixel } from "../../../lib/utils/draw-one-pixel";

// Chromium keeps the scene's GPU textures (about 500 MiB) until something draws at least 5 s after their last use,
// and an idle page never draws.
export const RELEASE_DELAY_MS = 10_000;

export function releaseSceneTextures() {
    setTimeout(drawOnePixel, RELEASE_DELAY_MS);
}
