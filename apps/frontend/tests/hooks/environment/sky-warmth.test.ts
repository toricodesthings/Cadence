import { describe, expect, it } from "vitest";
import { skyWarmth } from "../../../app/hooks/environment/use-weather";

describe("skyWarmth", () => {
    it("scores every weather code by day and night", () => {
        const scores = [true, false].map((isDay) =>
            Array.from({ length: 101 }, (_, code) => skyWarmth("afternoon", { celsius: 20, code, isDay })).join(" "),
        );
        expect(scores).toMatchInlineSnapshot(`
          [
            "87 87 77 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 65 61 65 65 61 65 65 58 58 58 58 58 58 58 65 65 65 56 56 56 56 56 54 54 65 65 65 54 54 54 54 54 54 54 65 65 56 56 56 65 65 54 54 65 65 65 65 65 65 65 65 55 55 55 55 55 55",
            "43 43 40 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 45 41 45 45 41 45 45 38 38 38 38 38 38 38 45 45 45 36 36 36 36 36 34 34 45 45 45 34 34 34 34 34 34 34 45 45 36 36 36 45 45 34 34 45 45 45 45 45 45 45 45 35 35 35 35 35 35",
          ]
        `);
    });
});
