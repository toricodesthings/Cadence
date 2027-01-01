import { describe, expect, it } from "vitest";
import { normalizeRedirectTo } from "../../app/platform/runtime";

describe("normalizeRedirectTo", () => {
    it("keeps a join link", () => {
        expect(normalizeRedirectTo("/join/AAAA")).toBe("/join/AAAA");
    });

    it.each(["//evil.example/join/x", "https://evil.example/", "javascript:alert(1)", "/\\evil.example"])(
        "sends %s home instead",
        (bad) => {
            expect(normalizeRedirectTo(bad)).toBe("/");
        },
    );
});
