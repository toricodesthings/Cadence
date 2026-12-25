const DRAWN_MS = 100;

// Makes an idle page draw a frame. One pixel at the lowest alpha an 8-bit channel can hold.
export function drawOnePixel() {
    const pixel = document.createElement("div");
    pixel.setAttribute("aria-hidden", "true");
    pixel.style.cssText =
        "position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none;will-change:transform;background:rgb(0 0 0/.004)";
    document.body.appendChild(pixel);
    setTimeout(() => pixel.remove(), DRAWN_MS);
}
