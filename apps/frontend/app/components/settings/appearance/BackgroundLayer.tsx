import { useMemo } from "react";
import { useSettings } from "../../../hooks/core/use-settings";
import { useBackgroundImageUrl } from "../../../hooks/ui/use-background-image";
import { GRADIENT_PRESETS } from "../../../lib/themes/gradient-presets";
import { THEME_PRESET_MAP, type ThemePresetId } from "../../../lib/themes/theme-presets";
import { useLazyModule } from "../../../hooks/core/use-lazy-module";
import { colours } from "../../../lib/themes/colours";
import { blurPixels } from "../../../lib/themes/blur-pixels";

function gradientOf(mode: string, gradient: string | null, themePreset: ThemePresetId) {
    if (mode === "theme") return THEME_PRESET_MAP[themePreset]?.suggestedGradient;
    return mode === "custom" && gradient ? GRADIENT_PRESETS.find((g) => g.id === gradient) : undefined;
}

type Appearance = NonNullable<ReturnType<typeof useSettings>["data"]>["appearance"];

function backgroundChoice(appearance: Appearance | undefined) {
    const saved: Partial<NonNullable<Appearance>> = appearance ?? {};
    const bgMode = saved.backgroundMode ?? "theme";
    return {
        bgMode,
        bgColor: saved.backgroundColor ?? null,
        bgGradient: saved.backgroundGradient ?? null,
        themePreset: (saved.themePreset ?? "default") as ThemePresetId,
        photo: bgMode === "image" ? (saved.backgroundImage ?? null) : null,
    };
}

type BackgroundPhoto = NonNullable<NonNullable<Appearance>["backgroundImage"]>;

function PhotoBackground({ photo, url }: { photo: BackgroundPhoto; url: string | null | undefined }) {
    const blur = blurPixels(photo.blur);
    return (
        <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
            {url && (
                <img
                    key={url}
                    src={url}
                    alt=""
                    decoding="async"
                    className="absolute max-w-none object-cover"
                    style={{
                        inset: `-${blur * 2}px`,
                        width: `calc(100% + ${blur * 4}px)`,
                        height: `calc(100% + ${blur * 4}px)`,
                        filter: `blur(${blur}px) brightness(${photo.brightness}%)`,
                    }}
                />
            )}
            <div className="absolute inset-0" style={{ background: "var(--bg-photo-scrim, transparent)" }} />
        </div>
    );
}

export function BackgroundLayer() {
    const { data: settings } = useSettings();
    const { bgMode, bgColor, bgGradient, themePreset, photo } = backgroundChoice(settings?.appearance);
    const photoUrl = useBackgroundImageUrl(photo?.id);

    const gradient = gradientOf(bgMode, bgGradient, themePreset);
    const css = useLazyModule(colours, Boolean(gradient))?.buildGradientCSS;
    const background = useMemo(() => {
        if (gradient) return css?.(gradient.color1, gradient.color2, gradient.direction) ?? null;
        return bgMode === "custom" ? bgColor : null;
    }, [gradient, css, bgMode, bgColor]);

    if (photo) return <PhotoBackground photo={photo} url={photoUrl} />;

    if (!background) return null;

    return <div className="pointer-events-none fixed inset-0" style={{ background }} aria-hidden="true" />;
}
