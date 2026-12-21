import { describe, expect, it } from "vitest";

describe("linesOf", () => {
    it("keeps a leading year and strips markdown", async () => {
        const { linesOf } = await import("../../../../../src/domains/ai/memory/learn");
        expect(linesOf("2027 is when my course finishes.\n**Bold** and [a link](https://x.test) here")).toEqual([
            "2027 is when my course finishes.",
            "Bold and a link here",
        ]);
    });
});
