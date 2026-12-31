import { describe, expect, it } from "vitest";
import { TAG_PALETTE } from "@cadence/contracts/constants";

describe("TAG_PALETTE", () => {
    it("starts with the themeable 'default' sentinel, then only unique 6-digit hex colours", () => {
        const [sentinel, ...colours] = TAG_PALETTE;

        expect(sentinel).toBe("default");
        for (const colour of colours) expect(colour).toMatch(/^#[0-9a-f]{6}$/);
        expect(new Set(TAG_PALETTE).size).toBe(TAG_PALETTE.length);
    });
});
