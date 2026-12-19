import { describe, expect, it } from "vitest";
import { textOf } from "../../../../../src/domains/ai/memory/learn";

describe("textOf: the words in a stored message", () => {
    it("joins text parts by line and skips everything else", () => {
        expect(
            textOf([
                { type: "text", text: "first" },
                { type: "tool-create_tasks", input: {} },
                { type: "text", text: "second" },
            ]),
        ).toBe("first\nsecond");
    });

    it.each([
        ["not an array", "hello"],
        ["null", null],
        ["an empty list", []],
        [
            "only whitespace parts",
            [
                { type: "text", text: "   " },
                { type: "text", text: "\n" },
            ],
        ],
        ["junk parts", [null, 1, "x", {}, { type: "text" }, { type: "text", text: null }]],
    ])("gives an empty string for %s", (_name, parts) => {
        expect(textOf(parts)).toBe("");
    });

    it("keeps unicode and does not trim inside the text", () => {
        expect(textOf([{ type: "text", text: "  歯医者  🦷 \n at 3 " }])).toBe("歯医者  🦷 \n at 3");
    });
});
