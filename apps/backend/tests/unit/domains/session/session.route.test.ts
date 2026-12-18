import { afterEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import type { Env } from "../../../../src/types/env";
import { formatErrorResponse } from "../../../../src/platform/errors";
import { MISTWOOD_RESOURCE, markSessionRevoked } from "../../../../src/platform/auth";
import { sessionRoutes, signUserCookie } from "../../../../src/domains/session/session.route";

const ISSUER = "https://ep-bold-unit-beztisnz.neonauth.c-9.us-east-2.aws.neon.tech/accounts/auth";
const CLIENT_ID = "client-123";
const CLIENT_SECRET = "secret-456";
const APP_ORIGIN = "https://dashboard.cadenceapp.cloud";

const baseEnv = {
    MISTWOOD_ISSUER: ISSUER,
    MISTWOOD_CLIENT_ID: CLIENT_ID,
    MISTWOOD_CLIENT_SECRET: CLIENT_SECRET,
    APP_ORIGIN,
    DEPLOYMENT_STAGE: "production",
} as unknown as Env;

function makeApp() {
    const app = new Hono<{ Bindings: Env }>();
    app.onError((err, c) => {
        const res = formatErrorResponse(err);
        return c.json(res.body, res.status as any);
    });
    app.route("/api/v1/session", sessionRoutes);
    return app;
}

function fakeJwt(sub: string, expOffsetSeconds: number): string {
    const header = Buffer.from(JSON.stringify({ alg: "EdDSA" })).toString("base64url");
    const payload = Buffer.from(
        JSON.stringify({ sub, exp: Math.floor(Date.now() / 1000) + expOffsetSeconds }),
    ).toString("base64url");
    return `${header}.${payload}.sig`;
}

function getSetCookies(res: Response): string[] {
    const headers = res.headers as Headers & { getSetCookie?: () => string[] };
    return headers.getSetCookie ? headers.getSetCookie() : [res.headers.get("set-cookie") ?? ""].filter(Boolean);
}

function extractCookieValue(setCookies: string[], name: string): string | undefined {
    const match = setCookies.find((c) => c.startsWith(`${name}=`));
    if (!match) return undefined;
    return match.slice(name.length + 1).split(";")[0];
}

afterEach(() => vi.restoreAllMocks());

describe("session routes", () => {
    it("GET /sign-in sets flow cookie and redirects to authorize with every parameter", async () => {
        const app = makeApp();
        const res = await app.request("/api/v1/session/sign-in?return=/today", {}, baseEnv);

        expect(res.status).toBe(302);
        const location = new URL(res.headers.get("location")!);
        expect(`${location.origin}${location.pathname}`).toBe(`${ISSUER}/oauth2/authorize`);
        expect(location.searchParams.get("response_type")).toBe("code");
        expect(location.searchParams.get("client_id")).toBe(CLIENT_ID);
        expect(location.searchParams.get("redirect_uri")).toBe(`${APP_ORIGIN}/api/v1/session/callback`);
        expect(location.searchParams.get("scope")).toBe("openid profile email offline_access");
        expect(location.searchParams.get("resource")).toBe(MISTWOOD_RESOURCE);
        expect(location.searchParams.get("code_challenge_method")).toBe("S256");
        expect(location.searchParams.get("code_challenge")).toBeTruthy();
        expect(location.searchParams.get("state")).toBeTruthy();

        const cookies = getSetCookies(res);
        const flowCookie = cookies.find((c) => c.startsWith("__Host-cadence_flow="));
        expect(flowCookie).toContain("HttpOnly");
        expect(flowCookie).toContain("Secure");
        expect(flowCookie).toContain("SameSite=Lax");
        expect(flowCookie).toContain("Path=/;");
        expect(flowCookie).not.toMatch(/;\s*Domain=/i);
    });

    it("GET /sign-in clamps a foreign return URL to /", async () => {
        const app = makeApp();
        const signInRes = await app.request("/api/v1/session/sign-in?return=https://evil.example/steal", {}, baseEnv);
        const flowVal = extractCookieValue(getSetCookies(signInRes), "__Host-cadence_flow")!;
        const decoded = JSON.parse(Buffer.from(flowVal, "base64url").toString("utf8"));
        expect(decoded.returnTo).toBe("/");
    });

    it.each(["/api/v1/session/sign-in", "/today%0d%0aSet-Cookie:x=1", `/${"a".repeat(3000)}`])(
        "GET /sign-in clamps an unsafe return path %# to /",
        async (path) => {
            const res = await makeApp().request(`/api/v1/session/sign-in?return=${path}`, {}, baseEnv);
            expect(res.headers.get("cache-control")).toBe("no-store");
            const flowVal = extractCookieValue(getSetCookies(res), "__Host-cadence_flow")!;
            expect(JSON.parse(Buffer.from(flowVal, "base64url").toString("utf8")).returnTo).toBe("/");
        },
    );

    it("POST /token and /sign-out refuse a sibling origin and touch nothing", async () => {
        const fetchMock = vi.spyOn(globalThis, "fetch");
        for (const path of ["/api/v1/session/token", "/api/v1/session/sign-out"]) {
            const res = await makeApp().request(
                path,
                {
                    method: "POST",
                    headers: { Origin: "https://evil.cadenceapp.cloud", Cookie: "__Host-cadence_rt=rt-1" },
                },
                baseEnv,
            );
            expect(res.status).toBe(403);
            expect(getSetCookies(res)).toEqual([]);
        }
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("GET /callback with wrong state redirects to auth_error without calling token endpoint", async () => {
        const fetchMock = vi.spyOn(globalThis, "fetch");
        const app = makeApp();
        const signInRes = await app.request("/api/v1/session/sign-in?return=/today", {}, baseEnv);
        const flowVal = extractCookieValue(getSetCookies(signInRes), "__Host-cadence_flow")!;

        const res = await app.request(
            "/api/v1/session/callback?code=abc&state=wrong-state",
            { headers: { Cookie: `__Host-cadence_flow=${flowVal}` } },
            baseEnv,
        );

        expect(res.status).toBe(302);
        expect(res.headers.get("location")).toBe(`${APP_ORIGIN}/auth?auth_error=STATE`);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("GET /callback exchanges code, sets cookies with Decision 3 attributes, and redirects to return path", async () => {
        const accessToken = fakeJwt("11111111-1111-4111-8111-111111111111", 3600);
        const fetchMock = vi
            .spyOn(globalThis, "fetch")
            .mockResolvedValueOnce(
                new Response(
                    JSON.stringify({
                        access_token: accessToken,
                        refresh_token: "rt-1",
                        expires_in: 3600,
                    }),
                    { status: 200, headers: { "Content-Type": "application/json" } },
                ),
            )
            .mockResolvedValueOnce(
                new Response(
                    JSON.stringify({
                        sub: "11111111-1111-4111-8111-111111111111",
                        email: "ada@example.test",
                        picture: "https://example.test/ada.png",
                    }),
                    { status: 200, headers: { "Content-Type": "application/json" } },
                ),
            );

        const app = makeApp();
        const signInRes = await app.request("/api/v1/session/sign-in?return=/today", {}, baseEnv);
        const state = new URL(signInRes.headers.get("location")!).searchParams.get("state")!;
        const flowVal = extractCookieValue(getSetCookies(signInRes), "__Host-cadence_flow")!;

        const res = await app.request(
            `/api/v1/session/callback?code=auth-code&state=${encodeURIComponent(state)}`,
            { headers: { Cookie: `__Host-cadence_flow=${flowVal}` } },
            baseEnv,
        );

        expect(res.status).toBe(302);
        expect(res.headers.get("location")).toBe(`${APP_ORIGIN}/today`);
        expect(fetchMock).toHaveBeenCalledTimes(2);

        const cookies = getSetCookies(res);
        for (const name of ["__Host-cadence_at", "__Host-cadence_rt", "__Host-cadence_user"]) {
            const c = cookies.find((line) => line.startsWith(`${name}=`));
            expect(c).toBeTruthy();
            expect(c).toContain("HttpOnly");
            expect(c).toContain("Secure");
            expect(c).toContain("SameSite=Lax");
            expect(c).toContain("Path=/;");
            expect(c).not.toMatch(/;\s*Domain=/i);
        }
    });

    it("GET /callback keeps cadence_user under the browser's 4 KB cookie limit for a data-URL picture", async () => {
        const accessToken = fakeJwt("11111111-1111-4111-8111-111111111111", 3600);
        vi.spyOn(globalThis, "fetch")
            .mockResolvedValueOnce(
                Response.json({ access_token: accessToken, refresh_token: "rt-1", expires_in: 3600 }),
            )
            .mockResolvedValueOnce(
                Response.json({
                    sub: "11111111-1111-4111-8111-111111111111",
                    email: "ada@example.test",
                    picture: `data:image/webp;base64,${"A".repeat(50_000)}`,
                }),
            );

        const app = makeApp();
        const signInRes = await app.request("/api/v1/session/sign-in?return=/today", {}, baseEnv);
        const state = new URL(signInRes.headers.get("location")!).searchParams.get("state")!;
        const flowVal = extractCookieValue(getSetCookies(signInRes), "__Host-cadence_flow")!;
        const res = await app.request(
            `/api/v1/session/callback?code=auth-code&state=${encodeURIComponent(state)}`,
            { headers: { Cookie: `__Host-cadence_flow=${flowVal}` } },
            baseEnv,
        );

        const userCookie = extractCookieValue(getSetCookies(res), "__Host-cadence_user")!;
        expect(userCookie).toBeTruthy();
        expect(`__Host-cadence_user=${userCookie}`.length).toBeLessThan(4096);
    });

    it("POST /token with a fresh cadence_at makes no upstream call", async () => {
        const fetchMock = vi.spyOn(globalThis, "fetch");
        const app = makeApp();
        const token = fakeJwt("11111111-1111-4111-8111-111111111111", 600);
        const userCookie = await signUserCookie(
            { sub: "11111111-1111-4111-8111-111111111111", email: "ada@example.test", picture: null },
            CLIENT_SECRET,
        );

        const res = await app.request(
            "/api/v1/session/token",
            {
                method: "POST",
                headers: {
                    Cookie: `__Host-cadence_at=${token}; __Host-cadence_user=${userCookie}; __Host-cadence_rt=rt-1`,
                },
            },
            baseEnv,
        );

        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({
            data: {
                token,
                user: { sub: "11111111-1111-4111-8111-111111111111", email: "ada@example.test", picture: null },
            },
        });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("POST /token reads cookies the runtime joined with commas (HTTP/3 cookie fields)", async () => {
        const app = makeApp();
        const token = fakeJwt("11111111-1111-4111-8111-111111111111", 600);
        const userCookie = await signUserCookie(
            { sub: "11111111-1111-4111-8111-111111111111", email: null, picture: null },
            CLIENT_SECRET,
        );

        const res = await app.request(
            "/api/v1/session/token",
            {
                method: "POST",
                headers: {
                    Cookie: `__Host-cadence_at=${token}, __Host-cadence_user=${userCookie}, __Host-cadence_rt=rt-1`,
                },
            },
            baseEnv,
        );

        expect(res.status).toBe(200);
        expect(((await res.json()) as { data: { token: string } }).data.token).toBe(token);
    });

    it("POST /token with a stale cadence_at refreshes once and rotates __Host-cadence_rt", async () => {
        const freshToken = fakeJwt("11111111-1111-4111-8111-111111111111", 3600);
        const staleToken = fakeJwt("11111111-1111-4111-8111-111111111111", 60);
        const userCookie = await signUserCookie(
            { sub: "11111111-1111-4111-8111-111111111111", email: "ada@example.test", picture: null },
            CLIENT_SECRET,
        );
        const fetchMock = vi
            .spyOn(globalThis, "fetch")
            .mockResolvedValueOnce(
                new Response(
                    JSON.stringify({
                        access_token: freshToken,
                        refresh_token: "rt-rotated",
                        expires_in: 3600,
                    }),
                    { status: 200, headers: { "Content-Type": "application/json" } },
                ),
            )
            .mockResolvedValueOnce(
                new Response(
                    JSON.stringify({
                        sub: "11111111-1111-4111-8111-111111111111",
                        email: "ada@example.test",
                        picture: "https://example.test/new.png",
                    }),
                    { status: 200, headers: { "Content-Type": "application/json" } },
                ),
            );

        const app = makeApp();
        const res = await app.request(
            "/api/v1/session/token",
            {
                method: "POST",
                headers: {
                    Cookie: `__Host-cadence_at=${staleToken}; __Host-cadence_user=${userCookie}; __Host-cadence_rt=rt-old`,
                },
            },
            baseEnv,
        );

        expect(res.status).toBe(200);
        expect(fetchMock).toHaveBeenCalledTimes(2);
        const cookies = getSetCookies(res);
        expect(extractCookieValue(cookies, "__Host-cadence_rt")).toBe("rt-rotated");
        expect(extractCookieValue(cookies, "__Host-cadence_at")).toBe(freshToken);
    });

    it("POST /token on invalid_grant answers 401 and clears cookies", async () => {
        const userCookie = await signUserCookie(
            { sub: "11111111-1111-4111-8111-111111111111", email: "ada@example.test", picture: null },
            CLIENT_SECRET,
        );
        vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
            new Response(JSON.stringify({ error: "invalid_grant" }), {
                status: 400,
                headers: { "Content-Type": "application/json" },
            }),
        );

        const app = makeApp();
        const res = await app.request(
            "/api/v1/session/token",
            { method: "POST", headers: { Cookie: `__Host-cadence_user=${userCookie}; __Host-cadence_rt=rt-revoked` } },
            baseEnv,
        );

        expect(res.status).toBe(401);
        const cookies = getSetCookies(res);
        expect(cookies.some((c) => c.startsWith("__Host-cadence_rt=;") && c.includes("Max-Age=0"))).toBe(true);
        expect(cookies.some((c) => c.startsWith("__Host-cadence_at=;") && c.includes("Max-Age=0"))).toBe(true);
    });

    it("POST /token rejects a refresh when cadence_user is missing or tampered, revoking __Host-cadence_rt", async () => {
        const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 200 }));
        const app = makeApp();

        const stripped = await app.request(
            "/api/v1/session/token",
            { method: "POST", headers: { Cookie: "__Host-cadence_rt=rt-stolen" } },
            baseEnv,
        );
        expect(stripped.status).toBe(401);

        const unsigned = Buffer.from(
            JSON.stringify({ sub: "11111111-1111-4111-8111-111111111111", signedInAt: 9_999_999_999 }),
        ).toString("base64url");
        const tampered = await app.request(
            "/api/v1/session/token",
            {
                method: "POST",
                headers: { Cookie: `__Host-cadence_user=${unsigned}.bad-sig; __Host-cadence_rt=rt-stolen` },
            },
            baseEnv,
        );
        expect(tampered.status).toBe(401);

        expect(fetchMock).toHaveBeenCalledTimes(2);
        for (const call of fetchMock.mock.calls) {
            expect(call[0]).toBe(`${ISSUER}/oauth2/revoke`);
        }
    });

    it("POST /token rejects a fresh session that was revoked by Mistwood and clears cookies", async () => {
        const sub = "33333333-3333-4333-8333-333333333333";
        const now = Math.floor(Date.now() / 1000);
        const header = Buffer.from(JSON.stringify({ alg: "EdDSA" })).toString("base64url");
        const payload = Buffer.from(JSON.stringify({ sub, iat: now - 60, exp: now + 3600 })).toString("base64url");
        const token = `${header}.${payload}.sig`;
        const userCookie = await signUserCookie(
            { sub, email: "ada@example.test", picture: null, signedInAt: now - 60 },
            CLIENT_SECRET,
        );

        await markSessionRevoked(baseEnv, sub, now);
        vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(null, { status: 200 }));

        const app = makeApp();
        const res = await app.request(
            "/api/v1/session/token",
            {
                method: "POST",
                headers: {
                    Cookie: `__Host-cadence_at=${token}; __Host-cadence_user=${userCookie}; __Host-cadence_rt=rt-1`,
                },
            },
            baseEnv,
        );

        expect(res.status).toBe(401);
        const cookies = getSetCookies(res);
        expect(cookies.some((c) => c.startsWith("__Host-cadence_rt=;") && c.includes("Max-Age=0"))).toBe(true);
        expect(cookies.some((c) => c.startsWith("__Host-cadence_at=;") && c.includes("Max-Age=0"))).toBe(true);
    });

    it("POST /check requires a bearer token", async () => {
        const app = makeApp();
        const res = await app.request("/api/v1/session/check", { method: "POST" }, baseEnv);
        expect(res.status).toBe(401);
    });
});

describe("desktop relay", () => {
    it("redirects allowed loopback ports with code and state", async () => {
        const app = makeApp();
        const res = await app.request("/api/v1/session/desktop?code=xyz&state=61827.nonce123", {}, baseEnv);

        expect(res.status).toBe(302);
        expect(res.headers.get("location")).toBe("http://127.0.0.1:61827/callback?code=xyz&state=61827.nonce123");
    });

    it.each(["22.nonce", "61829.nonce", "61827", "61827.", "nodot", ""])(
        "rejects invalid state %j with 400",
        async (state) => {
            const app = makeApp();
            const res = await app.request(
                `/api/v1/session/desktop?code=xyz&state=${encodeURIComponent(state)}`,
                {},
                baseEnv,
            );
            expect(res.status).toBe(400);
        },
    );
});
