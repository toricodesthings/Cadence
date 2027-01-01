import { act, renderHook, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AuthStateProvider, useAuthState } from "../../../app/hooks/auth/use-auth-state";
import { isSessionHeld, releaseSessionHold } from "../../../app/lib/api/client";
import { readIdentity, rememberIdentity } from "../../../app/lib/auth/offline-identity";
import type { StoredDesktopAuthSession } from "../../../app/lib/desktop-auth-session";

const desktop = vi.hoisted(() => ({
    read: vi.fn<() => Promise<StoredDesktopAuthSession | null>>(),
    refresh: vi.fn<() => Promise<StoredDesktopAuthSession | null>>(),
    forgetSavedWorkspace: vi.fn<() => Promise<void>>(),
}));

vi.mock("../../../app/platform/runtime", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../../app/platform/runtime")>()),
    IS_DESKTOP_RUNTIME: true,
}));
vi.mock("../../../app/lib/desktop-auth-session", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../../app/lib/desktop-auth-session")>()),
    readDesktopAuthSession: desktop.read,
    refreshDesktopAuthSession: desktop.refresh,
    revokeDesktopRefreshToken: () => Promise.resolve(),
}));
vi.mock("../../../app/lib/api/persister", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../../app/lib/api/persister")>()),
    forgetSavedWorkspace: desktop.forgetSavedWorkspace,
}));

const jwt = (secondsLeft: number) =>
    `x.${btoa(JSON.stringify({ sub: "user-1", exp: Math.floor(Date.now() / 1000) + secondsLeft }))}.x`;
const stored = (secondsLeft: number): StoredDesktopAuthSession => ({
    jwt: jwt(secondsLeft),
    refreshToken: "refresh",
    data: { user: { id: "user-1" }, session: { token: jwt(secondsLeft) } },
    persistedAt: 0,
});

const open = () =>
    renderHook(() => ({ auth: useAuthState(), path: useLocation().pathname }), {
        wrapper: ({ children }) => (
            <MemoryRouter initialEntries={["/"]}>
                <AuthStateProvider>{children}</AuthStateProvider>
            </MemoryRouter>
        ),
    }).result;

beforeEach(() => {
    localStorage.clear();
    desktop.read.mockReset().mockResolvedValue(stored(-60));
    desktop.refresh.mockReset();
    desktop.forgetSavedWorkspace.mockReset().mockResolvedValue(undefined);
    rememberIdentity({ id: "user-1" });
});
afterEach(() => releaseSessionHold());

it("shows the saved workspace while an expired desktop session is checked, with API calls held", async () => {
    const check = Promise.withResolvers<StoredDesktopAuthSession | null>();
    desktop.refresh.mockReturnValue(check.promise);
    const view = open();
    await waitFor(() => expect(desktop.refresh).toHaveBeenCalled());
    expect(view.current.auth.status).toBe("provisional");
    expect(view.current.auth.authReady).toBe(true);
    expect(isSessionHeld()).toBe(true);

    check.resolve(stored(3600));
    await waitFor(() => expect(view.current.auth.status).toBe("authenticated"));
    expect(isSessionHeld()).toBe(false);
    expect(desktop.forgetSavedWorkspace).not.toHaveBeenCalled();
});

it("forgets the account once the check says it was signed out, so the next start shows nothing", async () => {
    desktop.refresh.mockResolvedValue(null);
    const view = open();
    await waitFor(() => expect(view.current.path).toBe("/auth/sign-in"));
    expect(readIdentity()).toBeNull();
    expect(desktop.forgetSavedWorkspace).toHaveBeenCalledTimes(1);
    expect(isSessionHeld()).toBe(false);
});

it("keeps the account when the check can't reach the server", async () => {
    desktop.refresh.mockRejectedValue(new Error("offline"));
    const view = open();
    await waitFor(() => expect(view.current.auth.status).toBe("authenticated"));
    expect(readIdentity()?.id).toBe("user-1");
});

it("keeps the account on the device when the keyring can't be read", async () => {
    desktop.read.mockRejectedValue(new Error("locked"));
    const view = open();
    await waitFor(() => expect(view.current.path).toBe("/auth/sign-in"));
    expect(readIdentity()?.id).toBe("user-1");
    expect(desktop.forgetSavedWorkspace).not.toHaveBeenCalled();
});

it.each([
    ["there is no stored session", null],
    ["the stored session ran out and can't be renewed", { ...stored(-60), refreshToken: null }],
])("forgets the account when %s", async (_, session) => {
    desktop.read.mockResolvedValue(session);
    const view = open();
    await waitFor(() => expect(view.current.path).toBe("/auth/sign-in"));
    expect(readIdentity()).toBeNull();
    expect(desktop.forgetSavedWorkspace).toHaveBeenCalledTimes(1);
});

it("forgets the account when the server rejects it during recovery", async () => {
    desktop.read.mockResolvedValue(stored(3600));
    desktop.refresh.mockResolvedValue(null);
    const view = open();
    await waitFor(() => expect(view.current.auth.status).toBe("authenticated"));
    await act(() => view.current.auth.beginAuthRecovery());
    expect(readIdentity()).toBeNull();
    expect(desktop.forgetSavedWorkspace).toHaveBeenCalledTimes(1);
});

it.each([
    ["succeeds", () => Promise.resolve(stored(3600))],
    ["can't reach the server", () => Promise.reject(new Error("offline"))],
])("stays signed out when a check that was still running %s", async (_, settle) => {
    const check = Promise.withResolvers<StoredDesktopAuthSession | null>();
    desktop.refresh.mockReturnValue(check.promise);
    const view = open();
    await waitFor(() => expect(desktop.refresh).toHaveBeenCalled());
    await act(() => view.current.auth.completeSignOut());
    await act(async () => {
        check.resolve(settle());
        await check.promise.catch(() => undefined);
    });
    expect(view.current.auth.status).toBe("anonymous");
    expect(view.current.auth.authReady).toBe(true);
    expect(view.current.path).toBe("/auth/sign-in");
    expect(readIdentity()).toBeNull();
});
