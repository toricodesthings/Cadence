export { TAG_PALETTE, type TagPaletteColor } from "@cadence/contracts/constants";
import type { AccentColor } from "@cadence/contracts/constants";

export const PROJECT_ACCENT_OPTIONS = [
    { label: "Amber", value: "luminous-amber", varName: "var(--color-lantern)" },
    { label: "Blue", value: "moonlit-blue", varName: "var(--color-moonlit)" },
    { label: "Sapphire", value: "sapphire", varName: "var(--color-sapphire)" },
    { label: "Red", value: "ember-red", varName: "var(--color-ember-red)" },
    { label: "Green", value: "forest-green", varName: "var(--color-forest-green)" },
    { label: "Violet", value: "violet", varName: "var(--color-violet)" },
    { label: "Rose", value: "rose", varName: "#f43f5e" },
    { label: "Teal", value: "teal", varName: "#14b8a6" },
    { label: "Sky", value: "sky", varName: "#0ea5e9" },
    { label: "Indigo", value: "indigo", varName: "#6366f1" },
    { label: "Fuchsia", value: "fuchsia", varName: "#d946ef" },
    { label: "Emerald", value: "emerald", varName: "#10b981" },
    { label: "Orange", value: "orange", varName: "#f97316" },
    { label: "Cyan", value: "cyan", varName: "#06b6d4" },
] as const satisfies readonly { label: string; value: AccentColor; varName: string }[];

export const PROJECT_FALLBACK_COLOR = "#e8a44a";

/** The accent swatch row, led by whatever "Default" means for this object. */
export const accentSwatches = (value: string, color: string) => [
    { value, color, label: "Default" },
    ...PROJECT_ACCENT_OPTIONS.map((option) => ({
        value: option.value as string,
        color: option.varName as string,
        label: option.label as string,
    })),
];
