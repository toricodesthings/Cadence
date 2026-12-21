import { describe, expect, it } from "vitest";
import { linesOf } from "../../../../../src/domains/ai/memory/learn";

describe("linesOf", () => {
    it("keeps a leading year and strips markdown", () => {
        expect(linesOf("2027 is when my course finishes.\n**Bold** and [a link](https://x.test) here")).toEqual([
            "2027 is when my course finishes.",
            "Bold and a link here",
        ]);
    });
});
