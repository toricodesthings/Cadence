import { describe, expect, it } from "vitest";
import { overridesOf, placementFor, priorityFromWords, storedSuggestion } from "@cadence/domain/capture-placement";

const p1 = "11111111-1111-4111-8111-111111111111";
const p2 = "22222222-2222-4222-8222-222222222222";
const s1 = "33333333-3333-4333-8333-333333333333";

describe("capture placement", () => {
    it("parses valid userOverrides safely and ignores malformed data", () => {
        expect(overridesOf({ analysis: { userOverrides: { title: "Clean", projectId: p1 } } })).toEqual({
            title: "Clean",
            projectId: p1,
        });
        expect(overridesOf({ analysis: { userOverrides: { title: 123 as unknown as string } } })).toEqual({});
        expect(overridesOf({ analysis: null })).toEqual({});
    });

    it("resolves placement with precedence override > cue > model suggestion", () => {
        const suggestion = { projectId: p1, sectionId: s1, model: "m", probability: 0.9 };
        expect(storedSuggestion({ analysis: { suggestedPlacement: suggestion } })).toEqual(suggestion);
        expect(placementFor({ analysis: { suggestedPlacement: suggestion } })).toEqual({
            projectId: p1,
            sectionId: s1,
        });
        expect(placementFor({ analysis: { suggestedPlacement: suggestion } }, { cue: p2 })).toEqual({
            projectId: p2,
            sectionId: null,
        });
        expect(
            placementFor(
                { analysis: { suggestedPlacement: suggestion, userOverrides: { projectId: null } } },
                { cue: p2 },
            ),
        ).toBeNull();
    });

    it("extracts priorityFromWords or defaults to 0", () => {
        expect(
            priorityFromWords({ analysis: { suggestedPriority: { priority: 2, model: "m", probability: 0.8 } } }),
        ).toBe(2);
        expect(priorityFromWords({ analysis: null })).toBe(0);
    });
});
