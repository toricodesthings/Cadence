import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { IOS_NO_ZOOM_SCRIPT } from "../../app/lib/ios-no-zoom";

it("keeps the scale cap as the winning viewport tag after React hydrates", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("iPhone");
    const tree = (
        <html lang="en">
            <head>
                <meta name="viewport" content="width=device-width" />
            </head>
            <body />
        </html>
    );
    document.documentElement.innerHTML = renderToString(tree).replace(/^<html lang="en">|<\/html>$/g, "");
    // The browser's own way of running it, as the inline tag in root.tsx does.
    const script = document.createElement("script");
    script.textContent = IOS_NO_ZOOM_SCRIPT;
    document.head.appendChild(script);
    script.remove();
    await act(async () => {
        hydrateRoot(document, tree);
    });
    const metas = [...document.querySelectorAll("meta[name=viewport]")].map((meta) => meta.getAttribute("content"));
    expect(metas.at(-1)).toBe("width=device-width, maximum-scale=1");
});
