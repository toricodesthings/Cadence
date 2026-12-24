// Chromium keeps the scene's GPU textures (about 500 MiB) until something draws at least 5 s after their last use,
// and an idle page never draws. One pixel at the lowest alpha an 8-bit channel can hold forces that draw.
export const RELEASE_DELAY_MS = 10_000;
const DRAWN_MS = 100;

export function releaseSceneTextures() {
    setTimeout(() => {
        const pixel = document.createElement("div");
        pixel.setAttribute("aria-hidden", "true");
        pixel.style.cssText =
            "position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none;will-change:transform;background:rgb(0 0 0/.004)";
        document.body.appendChild(pixel);
        setTimeout(() => pixel.remove(), DRAWN_MS);
    }, RELEASE_DELAY_MS);
}
