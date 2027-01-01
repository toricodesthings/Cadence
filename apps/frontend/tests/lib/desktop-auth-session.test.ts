import { beforeEach, expect, it, vi } from "vitest";

const runtime = vi.hoisted(() => ({ hasDesktopWindow: vi.fn(), getDesktopStore: vi.fn(), platformFetch: vi.fn() }));
const keyring = vi.hoisted(() => {
    const store = new Map<string, string>();
    return {
        store,
        readDesktopSecureSecret: vi.fn(async (key: string) => store.get(key) ?? null),
        writeDesktopSecureSecret: vi.fn(async (key: string, value: string) => {
            store.set(key, value);
            return true;
        }),
        clearDesktopSecureSecret: vi.fn(async (key: string) => {
            store.delete(key);
        }),
    };
});

vi.mock("../../app/platform/runtime", () => ({
    ...runtime,
    getWebStorage: () => window.localStorage,
}));
vi.mock("../../app/platform/desktop-keyring", () => ({
    readDesktopSecureSecret: keyring.readDesktopSecureSecret,
    writeDesktopSecureSecret: keyring.writeDesktopSecureSecret,
    clearDesktopSecureSecret: keyring.clearDesktopSecureSecret,
}));

const session = {
    jwt: "secret.jwt.token",
    refreshToken: "refresh-token-123",
    data: { session: { token: "secret.jwt.token" }, user: { id: "u1", email: "u1@example.test", image: null } },
    persistedAt: 1,
};

beforeEach(() => {
    vi.resetModules();
    window.localStorage.clear();
    keyring.store.clear();
    keyring.readDesktopSecureSecret.mockClear();
    keyring.writeDesktopSecureSecret.mockClear();
    keyring.clearDesktopSecureSecret.mockClear();
    runtime.getDesktopStore.mockResolvedValue(null);
    runtime.platformFetch.mockReset();
});

it("inside the app, a missing native store never downgrades the sign-in to browser storage", async () => {
    runtime.hasDesktopWindow.mockReturnValue(true);
    const { writeDesktopAuthSession } = await import("../../app/lib/desktop-auth-session");
    await expect(writeDesktopAuthSession(session)).rejects.toThrow("could not persist the desktop auth session");
    expect(window.localStorage.length).toBe(0);
});

it("the desktop build in a plain browser (dev) still keeps its session", async () => {
    runtime.hasDesktopWindow.mockReturnValue(false);
    const { writeDesktopAuthSession } = await import("../../app/lib/desktop-auth-session");
    await writeDesktopAuthSession(session);
    expect(window.localStorage.length).toBe(1);
});

it("round-trips both jwt and refreshToken through the keyring", async () => {
    const nativeData = new Map<string, unknown>();
    runtime.hasDesktopWindow.mockReturnValue(true);
    runtime.getDesktopStore.mockResolvedValue({
        get: async (key: string) => nativeData.get(key),
        set: async (key: string, value: unknown) => {
            nativeData.set(key, value);
        },
        del: async (key: string) => {
            nativeData.delete(key);
        },
    });

    const mod = await import("../../app/lib/desktop-auth-session");
    await mod.writeDesktopAuthSession(session);

    expect(keyring.store.get("desktop_oauth_jwt")).toBe("secret.jwt.token");
    expect(keyring.store.get("desktop_oauth_refresh")).toBe("refresh-token-123");
    expect(JSON.stringify([...nativeData.values()])).not.toContain("secret.jwt.token");

    vi.resetModules();
    const freshMod = await import("../../app/lib/desktop-auth-session");
    const restored = await freshMod.readDesktopAuthSession();
    expect(restored).toEqual(session);
});

function fakeJwt(sub: string, expOffsetSeconds: number): string {
    const header = btoa(JSON.stringify({ alg: "EdDSA" })).replace(/=/g, "");
    const payload = btoa(JSON.stringify({ sub, exp: Math.floor(Date.now() / 1000) + expOffsetSeconds })).replace(
        /=/g,
        "",
    );
    return `${header}.${payload}.sig`;
}

it("refreshDesktopAuthSession revokes and clears the session when /api/v1/session/check rejects with 401", async () => {
    runtime.hasDesktopWindow.mockReturnValue(false);
    const expiredJwt = fakeJwt("u1", -60);
    const mod = await import("../../app/lib/desktop-auth-session");
    await mod.writeDesktopAuthSession({ ...session, jwt: expiredJwt });

    runtime.platformFetch
        .mockResolvedValueOnce(new Response(null, { status: 401 }))
        .mockResolvedValueOnce(new Response(null, { status: 200 }));

    const refreshed = await mod.refreshDesktopAuthSession();
    expect(refreshed).toBeNull();
    expect(runtime.platformFetch).toHaveBeenCalledTimes(2);
    expect(String(runtime.platformFetch.mock.calls[0]?.[0])).toContain("/api/v1/session/check");
    expect(String(runtime.platformFetch.mock.calls[1]?.[0])).toContain("/oauth2/revoke");
    expect(await mod.readDesktopAuthSession()).toBeNull();
});

it("refreshDesktopAuthSession exchanges the refresh token after /api/v1/session/check succeeds", async () => {
    runtime.hasDesktopWindow.mockReturnValue(false);
    const expiredJwt = fakeJwt("u1", -60);
    const nextJwt = fakeJwt("u1", 3600);
    const mod = await import("../../app/lib/desktop-auth-session");
    await mod.writeDesktopAuthSession({ ...session, jwt: expiredJwt });

    runtime.platformFetch
        .mockResolvedValueOnce(new Response(null, { status: 204 }))
        .mockResolvedValueOnce(Response.json({ access_token: nextJwt, refresh_token: "rt-2" }))
        .mockResolvedValueOnce(Response.json({ sub: "u1", email: "u1@example.test", picture: null }));

    const refreshed = await mod.refreshDesktopAuthSession();
    expect(refreshed?.jwt).toBe(nextJwt);
    expect(refreshed?.refreshToken).toBe("rt-2");
    expect(String(runtime.platformFetch.mock.calls[0]?.[0])).toContain("/api/v1/session/check");
    expect(String(runtime.platformFetch.mock.calls[1]?.[0])).toContain("/oauth2/token");
});

it.each([
    ["the session check is down", [new Response(null, { status: 503 })]],
    ["the token endpoint is down", [new Response(null, { status: 204 }), new Response(null, { status: 503 })]],
    [
        "the token endpoint refuses without saying why",
        [new Response(null, { status: 204 }), Response.json({}, { status: 403 })],
    ],
])("refreshDesktopAuthSession keeps the session and throws when %s", async (_, responses) => {
    runtime.hasDesktopWindow.mockReturnValue(false);
    const mod = await import("../../app/lib/desktop-auth-session");
    await mod.writeDesktopAuthSession({ ...session, jwt: fakeJwt("u1", -60) });
    for (const response of responses) runtime.platformFetch.mockResolvedValueOnce(response.clone());

    await expect(mod.refreshDesktopAuthSession()).rejects.toThrow("Can't reach Cadence right now");
    expect(await mod.readDesktopAuthSession()).not.toBeNull();
});

it("refreshDesktopAuthSession signs out on invalid_grant", async () => {
    runtime.hasDesktopWindow.mockReturnValue(false);
    const mod = await import("../../app/lib/desktop-auth-session");
    await mod.writeDesktopAuthSession({ ...session, jwt: fakeJwt("u1", -60) });
    runtime.platformFetch
        .mockResolvedValueOnce(new Response(null, { status: 204 }))
        .mockResolvedValueOnce(Response.json({ error: "invalid_grant" }, { status: 400 }));

    expect(await mod.refreshDesktopAuthSession()).toBeNull();
    expect(await mod.readDesktopAuthSession()).toBeNull();
});

it("refreshDesktopAuthSession without a refresh token keeps only an unexpired session", async () => {
    runtime.hasDesktopWindow.mockReturnValue(false);
    const mod = await import("../../app/lib/desktop-auth-session");
    await mod.writeDesktopAuthSession({ ...session, jwt: fakeJwt("u1", 60), refreshToken: null });
    expect(await mod.refreshDesktopAuthSession()).not.toBeNull();
    await mod.writeDesktopAuthSession({ ...session, jwt: fakeJwt("u1", -60), refreshToken: null });
    expect(await mod.refreshDesktopAuthSession()).toBeNull();
    expect(runtime.platformFetch).not.toHaveBeenCalled();
});

const signOutInAnotherWindow = () => window.localStorage.setItem("cadence-signed-out", crypto.randomUUID());

it.each([
    ["in another window during a refresh", signOutInAnotherWindow, false],
    ["already under way when a refresh starts", () => undefined, true],
])("a sign-out %s wins: the new tokens are revoked and never saved", async (_, duringRefresh, clears) => {
    runtime.hasDesktopWindow.mockReturnValue(false);
    const mod = await import("../../app/lib/desktop-auth-session");
    await mod.writeDesktopAuthSession({ ...session, jwt: fakeJwt("u1", -60) });
    const token = Promise.withResolvers<Response>();
    const revoked: string[] = [];
    runtime.platformFetch.mockImplementation((url: string, init: { body?: string }) => {
        if (url.includes("/oauth2/token")) return token.promise;
        if (url.includes("/oauth2/revoke")) revoked.push(new URLSearchParams(init.body).get("token") ?? "");
        return Promise.resolve(
            url.includes("/session/check") ? new Response(null, { status: 204 }) : Response.json({}),
        );
    });

    const refresh = mod.refreshDesktopAuthSession();
    await vi.waitFor(() => expect(String(runtime.platformFetch.mock.lastCall?.[0])).toContain("/oauth2/token"));
    duringRefresh();
    if (clears) await mod.clearDesktopAuthSession();
    else window.localStorage.removeItem("desktop_oauth_session");
    token.resolve(Response.json({ access_token: fakeJwt("u1", 3600), refresh_token: "rt-2" }));

    expect(await refresh).toBeNull();
    expect(await mod.readDesktopAuthSession()).toBeNull();
    expect(window.localStorage.getItem("desktop_oauth_session")).toBeNull();
    expect(revoked).toEqual(["rt-2"]);
});

const nativeStore = (data: Map<string, unknown>, onSet = () => {}) => ({
    get: async (key: string) => data.get(key),
    set: async (key: string, value: unknown) => {
        data.set(key, value);
        onSet();
    },
    del: async (key: string) => {
        data.delete(key);
    },
});

it("a sign-out while the renewed session is being saved never announces it", async () => {
    runtime.hasDesktopWindow.mockReturnValue(true);
    const data = new Map<string, unknown>();
    runtime.getDesktopStore.mockResolvedValue(nativeStore(data));
    const mod = await import("../../app/lib/desktop-auth-session");
    await mod.writeDesktopAuthSession({ ...session, jwt: fakeJwt("u1", -60) });
    runtime.getDesktopStore.mockResolvedValue(nativeStore(data, signOutInAnotherWindow));
    runtime.platformFetch.mockImplementation((url: string) =>
        Promise.resolve(
            url.includes("/session/check")
                ? new Response(null, { status: 204 })
                : Response.json({ access_token: fakeJwt("u1", 3600), refresh_token: "rt-2" }),
        ),
    );
    const announced = vi.fn();
    const stop = mod.subscribeDesktopAuthSession(announced);

    expect(await mod.refreshDesktopAuthSession()).toBeNull();
    stop();
    expect(announced.mock.calls).toEqual([[null]]);
    expect(data.size).toBe(0);
    expect(keyring.store.size).toBe(0);
});

it("an unreadable keyring is an error, not a sign-out, and the session returns once it unlocks", async () => {
    runtime.hasDesktopWindow.mockReturnValue(true);
    runtime.getDesktopStore.mockResolvedValue(nativeStore(new Map()));
    await (await import("../../app/lib/desktop-auth-session")).writeDesktopAuthSession(session);
    vi.resetModules();
    const mod = await import("../../app/lib/desktop-auth-session");
    keyring.readDesktopSecureSecret.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    await expect(mod.readDesktopAuthSession()).rejects.toThrow("Can't reach Cadence right now");
    expect(await mod.readDesktopAuthSession()).toEqual(session);
});

it("inside the app, a store that can't open is an error, and an empty store means signed out", async () => {
    runtime.hasDesktopWindow.mockReturnValue(true);
    const mod = await import("../../app/lib/desktop-auth-session");
    await expect(mod.readDesktopAuthSession()).rejects.toThrow("Can't reach Cadence right now");
    runtime.getDesktopStore.mockResolvedValue(nativeStore(new Map()));
    expect(await mod.readDesktopAuthSession()).toBeNull();
});
