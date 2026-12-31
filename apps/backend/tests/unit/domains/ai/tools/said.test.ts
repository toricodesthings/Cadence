import { describe, expect, it } from "vitest";
import { checkSaid } from "../../../../../src/domains/ai/tools/said";

describe("checkSaid", () => {
    it("trusts a tapped priority answer, alone or as a line of a grouped card's reply", () => {
        const alone = checkSaid(
            { priority: 1 },
            { priority: "Taxes" },
            { userTexts: ["Taxes"], answeredField: "priority" },
        );
        expect(alone.fields.priority).toBe(1);

        const grouped = checkSaid(
            { priority: 1 },
            { priority: "Taxes" },
            { userTexts: ["Which matters most today? — Taxes\nWhich list? — Work"], answeredField: "priority" },
        );
        expect(grouped.fields.priority).toBe(1);
    });

    it("still drops a priority the person never said", () => {
        const out = checkSaid(
            { priority: 1 },
            { priority: "Taxes" },
            { userTexts: ["Which list? — Work"], answeredField: "priority" },
        );
        expect(out.fields.priority).toBeUndefined();
    });
});
