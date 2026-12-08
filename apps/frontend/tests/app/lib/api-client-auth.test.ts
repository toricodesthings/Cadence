import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../app/lib/env", () => ({
    API_BASE_URL: "https://api.example.test",
    RUNTIME_TARGET: "web",
}));

vi.mock("../../../app/platform/runtime", () => ({
    IS_DESKTOP_RUNTIME: false,
    platformFetch: vi.fn(),
    getDesktopStore: async () => null,
    getWebStorage: () => window.localStorage,
}));

const jwt = (payload: object) => `e30.${btoa(JSON.stringify(payload)).replaceAll("=", "")}.signature`;

describe("getAuthJwt concurrency", () => {
    beforeEach(() => {
        vi.resetModules();
    });

    it("coalesces two concurrent getAuthJwt() calls into one POST /api/v1/session/token request", async () => {
        const token = jwt({ sub: "user-1", exp: Math.floor(Date.now() / 1000) + 3600 });
        const pending = Promise.withResolvers<Response>();
        const fetchMock = vi.fn(() => pending.promise);
        vi.stubGlobal("fetch", fetchMock);

        const { getAuthJwt } = await import("../../../app/lib/api/client");
        const p1 = getAuthJwt();
        const p2 = getAuthJwt();

        pending.resolve(
            Response.json({
                data: { token, user: { sub: "user-1", email: "a@example.test", picture: null } },
            }),
        );

        const [t1, t2] = await Promise.all([p1, p2]);
        expect(t1).toBe(token);
        expect(t2).toBe(token);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(fetchMock).toHaveBeenCalledWith(
            "https://api.example.test/api/v1/session/token",
            expect.objectContaining({ method: "POST", credentials: "include" }),
        );
    });
});
