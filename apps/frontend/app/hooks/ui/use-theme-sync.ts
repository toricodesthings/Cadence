import { useEffect, useMemo } from "react";
import { useSettings } from "../core/use-settings";
import { setDateFormatConfig, WEEK_START_INDEX } from "../../lib/utils/date-format";
import { useDesktopLayoutScale } from "./use-desktop-layout-scale";
import { IS_DESKTOP_RUNTIME } from "../../platform/runtime";
import { syncNativeWindowTheme } from "../../platform/desktop-shell";
import { colours, type Colours } from "../../lib/themes/colours";
import { useLazyModule } from "../core/use-lazy-module";
import { GRADIENT_PRESETS } from "../../lib/themes/gradient-presets";
import { THEME_PRESET_MAP, type ThemePresetId } from "../../lib/themes/theme-presets";
import { resolveLoadingSeason } from "../../lib/themes/season";

function useRootAttribute(name: string, value: string | null) {
    useEffect(() => {
        if (value === null) document.documentElement.removeAttribute(name);
        else document.documentElement.setAttribute(name, value);
    }, [name, value]);
}

const gradientOf = (backgroundMode: string, backgroundGradient: string | null, themePreset: string) =>
    backgroundMode === "theme"
        ? THEME_PRESET_MAP[themePreset as ThemePresetId]?.suggestedGradient
        : GRADIENT_PRESETS.find((g) => g.id === backgroundGradient);

function customBackgroundTokens(
    { deriveCustomTokens, gradientBaseHex, buildGradientCSS }: Colours,
    base: string | null,
    gradient: ReturnType<typeof gradientOf>,
): Record<string, string> | null {
    if (base) return deriveCustomTokens(base);
    if (!gradient) return null;
    const { color1, color2, direction } = gradient;
    return {
        ...deriveCustomTokens(gradientBaseHex(color1, color2)),
        __gradient: buildGradientCSS(color1, color2, direction),
    };
}

type Settings = NonNullable<ReturnType<typeof useSettings>["data"]>;

function lookOf(appearance: Settings["appearance"] | undefined) {
    const {
        theme = "twilight",
        motion = "system",
        accentIntensity = "balanced",
        density = "comfortable",
        palette = "lantern",
        themePreset = "default",
        loadingSeason = "auto",
    } = appearance ?? {};
    return { theme, motion, accentIntensity, density, palette, themePreset, loadingSeason };
}

function backgroundOf(appearance: Settings["appearance"] | undefined) {
    const {
        backgroundMode = "theme",
        backgroundColor = null,
        backgroundGradient = null,
        backgroundImage = null,
    } = appearance ?? {};
    return { backgroundMode, backgroundColor, backgroundGradient, backgroundImage };
}

function dateFormatOf(dateTime: Settings["dateTime"] | undefined) {
    const { timeDisplay = "12h", dateStyle = "mdy", weekStart = "Monday" } = dateTime ?? {};
    return { timeDisplay, dateStyle, weekStart };
}

function useRootLook({ motion, accentIntensity, density, palette, themePreset }: ReturnType<typeof lookOf>) {
    useRootAttribute("data-motion", motion === "system" ? null : motion);
    useRootAttribute("data-accent", accentIntensity === "balanced" ? null : accentIntensity);
    useRootAttribute("data-density", density === "comfortable" ? null : density);
    useRootAttribute("data-palette", palette === "lantern" ? null : palette);
    useRootAttribute(
        "data-theme-preset",
        themePreset === "default" || themePreset === "daylight-default" ? null : themePreset,
    );
}

function useCustomColours(appearance: Settings["appearance"] | undefined, themePreset: string) {
    const { backgroundMode, backgroundColor, backgroundGradient, backgroundImage } = backgroundOf(appearance);
    const image = backgroundMode === "image" ? backgroundImage : null;
    const colour = backgroundMode === "theme" ? null : backgroundColor;
    const gradient = gradientOf(backgroundMode, backgroundGradient, themePreset);
    const customised = Boolean(image || colour || gradient);
    const kit = useLazyModule(colours, customised);
    const ready = !customised || kit !== null;

    const photo = useMemo(() => {
        if (!image || !kit) return null;
        const tone = kit.derivePhotoTone(image.dominant, image.brightness);
        const accent = image.accent ?? kit.autoAccent(image.swatches, tone.base);
        return { tone, accentTokens: kit.derivePhotoAccentTokens(accent, image.swatches, tone) };
    }, [image, kit]);
    return { kit, ready, photo, colour, gradient };
}

export function useThemeSync() {
    const { data: settings } = useSettings();
    const { layoutScale, scaleFactor } = useDesktopLayoutScale();
    const look = lookOf(settings?.appearance);
    const { theme, motion, palette, themePreset, loadingSeason } = look;
    const { backgroundMode } = backgroundOf(settings?.appearance);
    const { timeDisplay, dateStyle, weekStart } = dateFormatOf(settings?.dateTime);

    const { kit, ready, photo, colour, gradient } = useCustomColours(settings?.appearance, themePreset);

    const effectiveTheme = photo ? (photo.tone.isDark ? "twilight" : "daylight") : theme;

    useEffect(() => {
        if (!ready) return;
        const root = document.documentElement;

        function apply(resolved: "twilight" | "daylight") {
            if (resolved === "daylight") {
                root.setAttribute("data-theme", "daylight");
            } else {
                root.removeAttribute("data-theme");
            }
            root.setAttribute("data-loading-mode", resolved);
        }

        if (effectiveTheme === "system") {
            const mql = window.matchMedia("(prefers-color-scheme: light)");
            const handler = (e: MediaQueryListEvent | MediaQueryList) => apply(e.matches ? "daylight" : "twilight");
            handler(mql);
            mql.addEventListener("change", handler as (e: MediaQueryListEvent) => void);
            return () => mql.removeEventListener("change", handler as (e: MediaQueryListEvent) => void);
        }

        apply(effectiveTheme as "twilight" | "daylight");
    }, [effectiveTheme, ready]);

    useEffect(() => {
        if (!IS_DESKTOP_RUNTIME || !ready) return;
        void syncNativeWindowTheme(
            effectiveTheme === "daylight" ? "daylight" : effectiveTheme === "system" ? "system" : "twilight",
        );
    }, [effectiveTheme, ready]);

    useRootLook(look);

    useEffect(() => {
        document.documentElement.setAttribute("data-loading-season", resolveLoadingSeason(loadingSeason));
    }, [loadingSeason]);

    const customBgTokens = useMemo(
        () => (kit ? customBackgroundTokens(kit, photo?.tone.base ?? colour, gradient) : null),
        [kit, photo, colour, gradient],
    );

    useEffect(() => {
        if (!ready) return;
        const root = document.documentElement;
        if (!customBgTokens) {
            root.removeAttribute("data-bg-mode");
            const style = root.style;
            for (let i = style.length - 1; i >= 0; i--) {
                const prop = style[i];
                if (prop.startsWith("--color-bg-")) {
                    style.removeProperty(prop);
                }
            }
            style.removeProperty("--bg-gradient");
            return;
        }

        root.setAttribute("data-bg-mode", "custom");
        root.style.removeProperty("--bg-gradient");
        for (const [key, value] of Object.entries(customBgTokens)) {
            if (key === "__gradient") {
                root.style.setProperty("--bg-gradient", value);
            } else {
                root.style.setProperty(key, value);
            }
        }
    }, [customBgTokens, ready]);

    useEffect(() => {
        if (!ready) return;
        const root = document.documentElement;
        const style = root.style;

        if (!photo) {
            root.removeAttribute("data-bg-image");
            for (let i = style.length - 1; i >= 0; i -= 1) {
                const prop = style[i];
                if (prop.startsWith("--accent-")) style.removeProperty(prop);
            }
            style.removeProperty("--bg-photo-scrim");
            return;
        }

        root.setAttribute("data-bg-image", "on");
        for (const [key, value] of Object.entries(photo.accentTokens)) style.setProperty(key, value);
        style.setProperty("--bg-photo-scrim", photo.tone.scrim);
    }, [photo, ready]);

    useEffect(() => {
        const root = document.documentElement;

        if (!IS_DESKTOP_RUNTIME || layoutScale === 100) {
            root.style.removeProperty("font-size");
            root.style.removeProperty("--desktop-layout-scale");
            return;
        }

        root.style.setProperty("font-size", `${16 * scaleFactor}px`);
        root.style.setProperty("--desktop-layout-scale", scaleFactor.toFixed(2));
    }, [layoutScale, scaleFactor]);

    useEffect(() => {
        if (!ready) return;
        try {
            localStorage.setItem(
                "cadence-appearance",
                JSON.stringify({
                    theme: effectiveTheme,
                    palette,
                    themePreset,
                    backgroundMode,
                    motion,
                    loadingSeason,
                }),
            );
        } catch {}
    }, [effectiveTheme, palette, themePreset, backgroundMode, motion, loadingSeason, ready]);

    useEffect(() => {
        setDateFormatConfig({
            timeDisplay,
            dateStyle,
            weekStartsOn: WEEK_START_INDEX[weekStart] ?? 1,
        });
    }, [timeDisplay, dateStyle, weekStart]);
}
