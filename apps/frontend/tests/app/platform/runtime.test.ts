import { afterEach, describe, expect, it, vi } from "vitest";

const JOIN = "/join/AAAA";
const load = async (target: "web" | "desktop") => {
    vi.resetModules();
    vi.doMock("../../../app/lib/env", async (importOriginal) => ({
        ...(await importOriginal<typeof import("../../../app/lib/env")>()),
        RUNTIME_TARGET: target,
    }));
    return import("../../../app/platform/runtime");
};

afterEach(() => vi.doUnmock("../../../app/lib/env"));

describe("normalizeRedirectTo", () => {
    it("keeps a join link and refuses anything off-site", async () => {
        const { normalizeRedirectTo } = await load("web");
        expect(normalizeRedirectTo(JOIN)).toBe(JOIN);
        for (const bad of ["//evil.example/join/x", "https://evil.example/", "javascript:alert(1)", "/\\evil.example"])
            expect(normalizeRedirectTo(bad)).not.toMatch(/evil|javascript/);
    });
});
