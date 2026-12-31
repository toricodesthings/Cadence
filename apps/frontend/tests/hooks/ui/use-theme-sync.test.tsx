import { render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useThemeSync } from "../../../app/hooks/ui/use-theme-sync";
import { formatTime } from "../../../app/lib/utils/date-format";

const mocks = vi.hoisted(() => ({ settings: {} as Record<string, unknown> }));

vi.mock("../../../app/hooks/core/use-settings", () => ({ useSettings: () => ({ data: mocks.settings }) }));
vi.mock("../../../app/hooks/ui/use-desktop-layout-scale", () => ({
    useDesktopLayoutScale: () => ({ layoutScale: 100, scaleFactor: 1 }),
}));

const root = document.documentElement;
const snapshot = () =>
    [...root.attributes]
        .map((a) => `${a.name}=${a.value}`)
        .sort()
        .join("\n") + `\n${localStorage.getItem("cadence-appearance")}`;

function apply(appearance: unknown) {
    mocks.settings = { appearance };
    const { unmount } = renderHook(() => useThemeSync());
    const result = snapshot();
    unmount();
    return result;
}

describe("useThemeSync", () => {
    it("leaves the painted theme alone until the colour maths has loaded", async () => {
        root.setAttribute("data-theme", "daylight");
        mocks.settings = { appearance: { theme: "twilight", backgroundMode: "color", backgroundColor: "#203040" } };
        renderHook(() => useThemeSync());
        expect(root.getAttribute("data-theme")).toBe("daylight");
        expect(localStorage.getItem("cadence-appearance")).toBeNull();
        await vi.waitFor(() => expect(root.getAttribute("data-bg-mode")).toBe("custom"));
        expect(root.hasAttribute("data-theme")).toBe(false);
    });
    beforeEach(() => {
        for (const { name } of Array.from(root.attributes)) root.removeAttribute(name);
        localStorage.clear();
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date("2026-01-15T12:00:00Z"));
    });
    afterEach(() => void vi.useRealTimers());

    it("applies the defaults when there is no appearance", () => {
        expect(apply(undefined)).toMatchInlineSnapshot(`
          "data-loading-mode=twilight
          data-loading-season=winter
          {"theme":"twilight","palette":"lantern","themePreset":"default","backgroundMode":"theme","motion":"system","loadingSeason":"auto"}"
        `);
        expect(apply(null)).toMatchInlineSnapshot(`
          "data-loading-mode=twilight
          data-loading-season=winter
          {"theme":"twilight","palette":"lantern","themePreset":"default","backgroundMode":"theme","motion":"system","loadingSeason":"auto"}"
        `);
    });

    it("applies every chosen appearance", () => {
        expect(
            apply({
                theme: "daylight",
                motion: "reduced",
                accentIntensity: "vivid",
                density: "compact",
                palette: "moss",
                themePreset: "forest",
                loadingSeason: "winter",
                backgroundMode: "color",
                backgroundColor: "#203040",
            }),
        ).toMatchInlineSnapshot(`
          "data-accent=vivid
          data-bg-mode=custom
          data-density=compact
          data-loading-mode=daylight
          data-loading-season=winter
          data-motion=reduced
          data-palette=moss
          data-theme-preset=forest
          data-theme=daylight
          style=--color-bg-custom: #203040; --color-bg-deep: #192838; --color-bg-surface: #2a3a4b; --color-bg-elevated: #324253; --color-bg-text: #e8edf5; --color-bg-text-soft: rgba(232, 237, 245, 0.7); --color-bg-text-muted: rgba(232, 237, 245, 0.6); --color-bg-border: rgba(232, 237, 245, 0.12); --color-bg-border-light: rgba(232, 237, 245, 0.06);
          {"theme":"daylight","palette":"moss","themePreset":"forest","backgroundMode":"color","motion":"reduced","loadingSeason":"winter"}"
        `);
    });

    it("lets a photo background decide the theme", () => {
        expect(
            apply({
                themePreset: "daylight-default",
                backgroundMode: "image",
                backgroundImage: { dominant: "#f4f0e8", brightness: 0.9, swatches: ["#c08040"] },
            }),
        ).toMatchInlineSnapshot(`
          "data-bg-image=on
          data-bg-mode=custom
          data-loading-mode=twilight
          data-loading-season=winter
          style=--color-bg-custom: #171614; --color-bg-deep: #100f0d; --color-bg-surface: #201f1d; --color-bg-elevated: #272624; --color-bg-text: #e8edf5; --color-bg-text-soft: rgba(232, 237, 245, 0.7); --color-bg-text-muted: rgba(232, 237, 245, 0.5); --color-bg-border: rgba(232, 237, 245, 0.12); --color-bg-border-light: rgba(232, 237, 245, 0.06); --accent-primary: #c08040; --accent-primary-soft: rgba(192, 128, 64, 0.12); --accent-primary-dim: rgba(192, 128, 64, 0.06); --accent-secondary: #0ea1b9; --accent-secondary-soft: rgba(14, 161, 185, 0.12); --accent-tertiary: #c17b71; --accent-tertiary-soft: rgba(193, 123, 113, 0.12); --accent-glow: rgba(192, 128, 64, 0.18); --accent-surface: rgba(192, 128, 64, 0.025); --accent-on-primary: #0f1d32; --bg-photo-scrim: rgba(23, 22, 20, 0.62);
          {"theme":"twilight","palette":"lantern","themePreset":"daylight-default","backgroundMode":"image","motion":"system","loadingSeason":"auto"}"
        `);
    });
});

function Clock() {
    return <time>{formatTime("2026-01-15T20:00:00Z")}</time>;
}
function Shell() {
    useThemeSync();
    return <Clock />;
}

it("draws times in the new clock format in the same pass that changes it", () => {
    mocks.settings = { dateTime: { timeDisplay: "12h" } };
    const { rerender } = render(<Shell />);
    expect(screen.getByRole("time").textContent).toMatch(/[AP]M/);
    mocks.settings = { dateTime: { timeDisplay: "24h" } };
    rerender(<Shell />);
    expect(screen.getByRole("time").textContent).not.toMatch(/[AP]M/);
});
