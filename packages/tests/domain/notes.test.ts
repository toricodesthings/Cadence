import { describe, expect, it } from "vitest";
import { countWords } from "@cadence/domain/notes";

describe("countWords", () => {
    it.each([
        ["", 0],
        ["   \n ", 0],
        ["one", 1],
        ["a  b\nc", 3],
        ["one  two\nthree\tfour", 4],
    ])("countWords(%j) = %i", (body, n) => {
        expect(countWords(body)).toBe(n);
    });
});
