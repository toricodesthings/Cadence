import { wcagContrast } from "culori";
import { describe, expect, it } from "vitest";
import { deriveCustomTokens, hexToRgb, rgbToHex } from "../../../app/lib/themes/background-tokens";

function contrastOnSurface(hex: string, token: string) {
    const tokens = deriveCustomTokens(hex);
    const [r, g, b, alpha] = tokens[token]!.match(/[\d.]+/g)!.map(Number);
    const surface = tokens["--color-bg-surface"]!;
    const ground = hexToRgb(surface);
    const painted = rgbToHex([r!, g!, b!].map((c, i) => c * alpha! + ground[i]! * (1 - alpha!)));
    return wcagContrast(painted, surface);
}

describe("derived muted text", () => {
    it.each([
        ["dark", "#101522"],
        ["light", "#f4efe6"],
        ["rose plum", "#23182a"],
    ])("reads at 4.5:1 or better on a %s background", (_name, hex) => {
        expect(contrastOnSurface(hex, "--color-bg-text-muted")).toBeGreaterThanOrEqual(4.5);
    });
});
