import { PALETTE_IDS } from "@cadence/contracts/settings";

export type PaletteId = (typeof PALETTE_IDS)[number];

export interface PaletteColors {
    primary: string;
    primarySoft: string;
    primaryDim: string;
    secondary: string;
    secondarySoft: string;
    tertiary: string;
    tertiarySoft: string;
    glow: string;
    surface: string;
    onPrimary: string;
}

export interface PaletteDefinition {
    id: PaletteId;
    name: string;
    description: string;
    harmony: "analogous" | "split-complementary" | "triadic" | "compound";
    twilight: PaletteColors;
    daylight: PaletteColors;
}

type BaseColors = Omit<PaletteColors, "primarySoft" | "primaryDim" | "secondarySoft" | "tertiarySoft">;

const rgba = (hex: string, alpha: string) =>
    `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")}, ${alpha})`;

const tints =
    (soft: string, dim: string) =>
    (c: BaseColors): PaletteColors => ({
        ...c,
        primarySoft: rgba(c.primary, soft),
        primaryDim: rgba(c.primary, dim),
        secondarySoft: rgba(c.secondary, soft),
        tertiarySoft: rgba(c.tertiary, soft),
    });
const twilightTints = tints("0.12", "0.06");
const daylightTints = tints("0.08", "0.04");

export const ACCENT_PALETTES: PaletteDefinition[] = [
    {
        id: "lantern",
        name: "Lantern",
        description: "The signature Cadence glow — warm amber with moonlit blue",
        harmony: "analogous",
        twilight: twilightTints({
            primary: "#e8a44a",
            secondary: "#7eb8d4",
            tertiary: "#d4a07e",
            glow: "rgba(232, 164, 74, 0.18)",
            surface: "rgba(232, 164, 74, 0.025)",
            onPrimary: "#0f1d32",
        }),
        daylight: {
            primary: "#964200",
            primarySoft: "rgba(150, 66, 0, 0.10)",
            primaryDim: "rgba(150, 66, 0, 0.05)",
            secondary: "#006281",
            secondarySoft: "rgba(0, 98, 129, 0.10)",
            tertiary: "#7d5030",
            tertiarySoft: "rgba(125, 80, 48, 0.08)",
            glow: "rgba(150, 66, 0, 0.14)",
            surface: "rgba(150, 66, 0, 0.02)",
            onPrimary: "#ffffff",
        },
    },
    {
        id: "ember",
        name: "Ember",
        description: "Sunset campfire energy — red-orange with sage green",
        harmony: "analogous",
        twilight: twilightTints({
            primary: "#e87461",
            secondary: "#8bb8a6",
            tertiary: "#e8a87a",
            glow: "rgba(232, 116, 97, 0.18)",
            surface: "rgba(232, 116, 97, 0.025)",
            onPrimary: "#0f1d32",
        }),
        daylight: daylightTints({
            primary: "#a53300",
            secondary: "#286551",
            tertiary: "#8b491f",
            glow: "rgba(165, 51, 0, 0.14)",
            surface: "rgba(165, 51, 0, 0.02)",
            onPrimary: "#ffffff",
        }),
    },
    {
        id: "rose",
        name: "Rose",
        description: "Cherry blossom warmth — sakura pink with teal and gold",
        harmony: "split-complementary",
        twilight: twilightTints({
            primary: "#e879a8",
            secondary: "#79c4b8",
            tertiary: "#d4b078",
            glow: "rgba(232, 121, 168, 0.18)",
            surface: "rgba(232, 121, 168, 0.025)",
            onPrimary: "#0f1d32",
        }),
        daylight: daylightTints({
            primary: "#b40255",
            secondary: "#006758",
            tertiary: "#725615",
            glow: "rgba(180, 2, 85, 0.14)",
            surface: "rgba(180, 2, 85, 0.02)",
            onPrimary: "#ffffff",
        }),
    },
    {
        id: "violet",
        name: "Violet",
        description: "Moonlit wisteria — purple with sage-green and dusty amber",
        harmony: "triadic",
        twilight: twilightTints({
            primary: "#a78bfa",
            secondary: "#8bc4a3",
            tertiary: "#d4a882",
            glow: "rgba(167, 139, 250, 0.18)",
            surface: "rgba(167, 139, 250, 0.025)",
            onPrimary: "#0f1d32",
        }),
        daylight: daylightTints({
            primary: "#7129de",
            secondary: "#166742",
            tertiary: "#834e12",
            glow: "rgba(113, 41, 222, 0.14)",
            surface: "rgba(113, 41, 222, 0.02)",
            onPrimary: "#ffffff",
        }),
    },
    {
        id: "sapphire",
        name: "Sapphire",
        description: "Deep ocean calm — blue with warm amber and dusty rose",
        harmony: "split-complementary",
        twilight: twilightTints({
            primary: "#60a5fa",
            secondary: "#c4a882",
            tertiary: "#c48ea8",
            glow: "rgba(96, 165, 250, 0.18)",
            surface: "rgba(96, 165, 250, 0.025)",
            onPrimary: "#0f1d32",
        }),
        daylight: daylightTints({
            primary: "#114ed5",
            secondary: "#725623",
            tertiary: "#8a3d62",
            glow: "rgba(17, 78, 213, 0.14)",
            surface: "rgba(17, 78, 213, 0.02)",
            onPrimary: "#ffffff",
        }),
    },
    {
        id: "jade",
        name: "Jade",
        description: "Forest sanctuary — green with terracotta and slate blue",
        harmony: "triadic",
        twilight: twilightTints({
            primary: "#5dba72",
            secondary: "#c78768",
            tertiary: "#7e94d9",
            glow: "rgba(93, 186, 114, 0.18)",
            surface: "rgba(93, 186, 114, 0.025)",
            onPrimary: "#0f1d32",
        }),
        daylight: daylightTints({
            primary: "#00692e",
            secondary: "#804225",
            tertiary: "#3d4f9e",
            glow: "rgba(0, 105, 46, 0.14)",
            surface: "rgba(0, 105, 46, 0.02)",
            onPrimary: "#ffffff",
        }),
    },
    {
        id: "copper",
        name: "Copper",
        description: "Rich artisan warmth — bronze with cool teal and burnished gold",
        harmony: "analogous",
        twilight: twilightTints({
            primary: "#d9956a",
            secondary: "#7eb8d4",
            tertiary: "#d4c078",
            glow: "rgba(217, 149, 106, 0.18)",
            surface: "rgba(217, 149, 106, 0.025)",
            onPrimary: "#0f1d32",
        }),
        daylight: daylightTints({
            primary: "#92400e",
            secondary: "#006281",
            tertiary: "#695a02",
            glow: "rgba(146, 64, 14, 0.14)",
            surface: "rgba(146, 64, 14, 0.02)",
            onPrimary: "#ffffff",
        }),
    },
    {
        id: "frost",
        name: "Frost",
        description: "Winter morning clarity — cyan with warm amber and cool lavender",
        harmony: "compound",
        twilight: twilightTints({
            primary: "#7eb8d4",
            secondary: "#d4a87e",
            tertiary: "#9aaed4",
            glow: "rgba(126, 184, 212, 0.18)",
            surface: "rgba(126, 184, 212, 0.025)",
            onPrimary: "#0f1d32",
        }),
        daylight: daylightTints({
            primary: "#00637d",
            secondary: "#76541b",
            tertiary: "#475a86",
            glow: "rgba(0, 99, 125, 0.14)",
            surface: "rgba(0, 99, 125, 0.02)",
            onPrimary: "#ffffff",
        }),
    },
];
