import { describe, expect, it, vi } from "vitest";
import { markSignInAttempt, SIGN_IN_RETRY_MS } from "../../../app/lib/auth/session";
import { SESSION_PREFETCH_SCRIPT, takePrefetchedSession } from "../../../app/lib/auth/session-prefetch";

const run = (path: string) => {
    window.history.replaceState(null, "", path);
    new Function(SESSION_PREFETCH_SCRIPT)();
};

describe("session prefetch head script", () => {
    it("starts /api/v1/session/token on workspace paths and returns the session", async () => {
        const fetch = vi.fn().mockResolvedValue(
            Response.json({
                data: {
                    token: "a.b.c",
                    user: { sub: "user-1", email: "a@example.test", picture: "https://example.test/p.png" },
                },
            }),
        );
        vi.stubGlobal("fetch", fetch);
        run("/project/abc");
        expect(fetch).toHaveBeenCalledWith("/api/v1/session/token", {
            method: "POST",
            credentials: "include",
            cache: "no-store",
        });
        expect(await takePrefetchedSession()).toEqual({
            user: { id: "user-1", email: "a@example.test", image: "https://example.test/p.png" },
            session: { token: "a.b.c" },
        });
        expect(takePrefetchedSession()).toBeNull();
    });

    it("answers null for no session or a failed request", async () => {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(null)));
        run("/");
        expect(await takePrefetchedSession()).toBeNull();
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
        run("/today");
        expect(await takePrefetchedSession()).toBeNull();
    });

    it("leaves for Mistwood on a 401 once, then stays put while that sign-in is fresh", async () => {
        const replace = vi.fn();
        const original = window.location;
        Object.defineProperty(window, "location", {
            configurable: true,
            value: { pathname: "/today", search: "?view=week", replace },
        });
        vi.stubGlobal(
            "fetch",
            vi.fn().mockImplementation(async () => new Response(null, { status: 401 })),
        );
        try {
            sessionStorage.clear();
            new Function(SESSION_PREFETCH_SCRIPT)();
            expect(await takePrefetchedSession()).toBeNull();
            expect(replace).toHaveBeenCalledWith("/api/v1/session/sign-in?return=%2Ftoday%3Fview%3Dweek");

            new Function(SESSION_PREFETCH_SCRIPT)();
            expect(await takePrefetchedSession()).toBeNull();
            expect(replace).toHaveBeenCalledTimes(1);
        } finally {
            sessionStorage.clear();
            Object.defineProperty(window, "location", { configurable: true, value: original });
        }
    });

    it("does not redirect on a 401 when already within the shared sign-in loop cooldown", async () => {
        const replace = vi.fn();
        const original = window.location;
        Object.defineProperty(window, "location", {
            configurable: true,
            value: { pathname: "/today", search: "", replace },
        });
        vi.stubGlobal(
            "fetch",
            vi.fn().mockImplementation(async () => new Response(null, { status: 401 })),
        );
        try {
            sessionStorage.clear();
            markSignInAttempt(Date.now());
            new Function(SESSION_PREFETCH_SCRIPT)();
            expect(await takePrefetchedSession()).toBeNull();
            expect(replace).not.toHaveBeenCalled();

            markSignInAttempt(Date.now() - SIGN_IN_RETRY_MS - 1);
            new Function(SESSION_PREFETCH_SCRIPT)();
            expect(await takePrefetchedSession()).toBeNull();
            expect(replace).toHaveBeenCalledTimes(1);
        } finally {
            sessionStorage.clear();
            Object.defineProperty(window, "location", { configurable: true, value: original });
        }
    });

    it("stays off auth, consent and other pages", () => {
        const fetch = vi.fn();
        vi.stubGlobal("fetch", fetch);
        for (const path of ["/auth/sign-in", "/connect", "/help-feedback", "/projects"]) run(path);
        expect(fetch).not.toHaveBeenCalled();
        expect(takePrefetchedSession()).toBeNull();
    });

    it("serializes /api/v1/session/token under the cadence-auth-refresh Web Lock when available", async () => {
        const request = vi.fn((_name: string, fn: () => Promise<unknown>) => fn());
        Object.defineProperty(navigator, "locks", { value: { request }, configurable: true });
        vi.stubGlobal(
            "fetch",
            vi
                .fn()
                .mockResolvedValue(
                    Response.json({ data: { token: "a.b.c", user: { sub: "user-1", email: null, picture: null } } }),
                ),
        );
        try {
            run("/");
            expect(request).toHaveBeenCalledWith("cadence-auth-refresh", expect.any(Function));
            expect((await takePrefetchedSession())?.session.token).toBe("a.b.c");
        } finally {
            Object.defineProperty(navigator, "locks", { value: undefined, configurable: true });
        }
    });
});
