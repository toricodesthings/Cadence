import { expect, test } from "vitest";
import { parse } from "@cadence/nlp/parse";
import { CLOCK } from "../../fixtures/nlp-corpus";

const read = (input: string) => parse({ input, sourceSurface: "quick_add", clock: CLOCK }).entities;

test("not before a day hides until that day, not the day before", () => {
    expect(read("call the bank not before Friday")).toMatchObject([
        { type: "not_before", normalizedValue: { date: "2026-10-09" } },
    ]);
});

test("before a day is still a deadline the day before", () => {
    expect(read("call the bank before Friday")).toMatchObject([
        { type: "due_date", normalizedValue: { date: "2026-10-08" } },
    ]);
});
