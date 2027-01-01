import { describe, expect, it } from "vitest";
import {
    suggestedPlacementSchema,
    suggestedPriorityFromWordsSchema,
    thoughtOverridesSchema,
    type InboxAnalysis,
} from "@cadence/contracts/inbox";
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

    it("follows the person's own picks, and a cue or passed-in suggestion where there is none", () => {
        const suggestion = { projectId: p1, sectionId: s1, model: "m", probability: 0.9 };
        const stored = (userOverrides?: InboxAnalysis["userOverrides"]) => ({
            analysis: { suggestedPlacement: suggestion, userOverrides },
        });
        expect(placementFor(stored({ projectId: p2 }))).toEqual({ projectId: p2, sectionId: null });
        expect(placementFor(stored({ projectId: null }))).toBeNull();
        expect(placementFor(stored({ sectionId: null }))).toEqual({ projectId: p1, sectionId: null });
        expect(placementFor(stored(), { cue: p1 })).toEqual({ projectId: p1, sectionId: s1 });
        expect(placementFor({ analysis: null })).toBeNull();
        expect(placementFor({ analysis: null }, { suggestion })).toEqual({ projectId: p1, sectionId: s1 });
    });

    it("extracts priorityFromWords or defaults to 0", () => {
        expect(
            priorityFromWords({ analysis: { suggestedPriority: { priority: 2, model: "m", probability: 0.8 } } }),
        ).toBe(2);
        expect(priorityFromWords({ analysis: null })).toBe(0);
    });

    it("accepts and rejects exactly what the contract schemas do", () => {
        const values = [
            undefined,
            null,
            "",
            "x",
            p1,
            p1.toUpperCase(),
            "not-a-uuid",
            0,
            1,
            2.5,
            5,
            NaN,
            Infinity,
            true,
            [],
            ["a"],
            [1],
            {},
        ];
        const bases = {
            suggestedPlacement: { projectId: p1, sectionId: s1, model: "m", probability: 0.9, costUsd: 1, ms: 2 },
            suggestedPriority: { priority: 2, model: "m", probability: 0.8 },
            userOverrides: { title: "t", projectId: p1, sectionId: null, tagIds: ["a"] },
        };
        const analysisWith = (key: string, value: unknown) => ({ analysis: { [key]: value } as InboxAnalysis });
        const variantsOf = (base: object) => [
            ...values,
            { ...base, extra: 1 },
            ...Object.keys(base).flatMap((field) => values.map((value) => ({ ...base, [field]: value }))),
            ...Object.keys(base).map((field) =>
                Object.fromEntries(Object.entries(base).filter(([key]) => key !== field)),
            ),
        ];
        for (const value of variantsOf(bases.suggestedPlacement))
            expect(storedSuggestion(analysisWith("suggestedPlacement", value))).toEqual(
                suggestedPlacementSchema.safeParse(value).data ?? null,
            );
        for (const value of variantsOf(bases.suggestedPriority))
            expect(priorityFromWords(analysisWith("suggestedPriority", value))).toBe(
                suggestedPriorityFromWordsSchema.safeParse(value).data?.priority ?? 0,
            );
        for (const value of variantsOf(bases.userOverrides))
            expect(overridesOf(analysisWith("userOverrides", value))).toStrictEqual(
                thoughtOverridesSchema.safeParse(value).data ?? {},
            );
    });
});
