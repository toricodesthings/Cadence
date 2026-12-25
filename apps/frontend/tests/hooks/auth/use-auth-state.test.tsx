import { act, renderHook, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthStateProvider, useAuthState } from "../../../app/hooks/auth/use-auth-state";
import { rememberIdentity } from "../../../app/lib/auth/offline-identity";
import { isSessionHeld, releaseSessionHold } from "../../../app/lib/api/client";
import { publishSessionRevoked, type AuthSessionData } from "../../../app/lib/auth/session";

const sessionMocks = vi.hoisted(() => ({
    fetchWebSession: vi.fn<() => Promise<AuthSessionData | null>>(),
    signOutWebSession: vi.fn<() => Promise<void>>(),
}));

vi.mock("../../../app/lib/auth/session", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../../app/lib/auth/session")>()),
    fetchWebSession: () => sessionMocks.fetchWebSession(),
    signOutWebSession: () => sessionMocks.signOutWebSession(),
}));

const forgetSavedWorkspace = vi.hoisted(() => vi.fn<() => Promise<void>>());
vi.mock("../../../app/lib/api/persister", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../../app/lib/api/persister")>()),
    forgetSavedWorkspace,
}));

function wrapper({ children }: { children: React.ReactNode }) {
    return (
        <MemoryRouter initialEntries={["/"]}>
            <AuthStateProvider>{children}</AuthStateProvider>
        </MemoryRouter>
    );
}

describe("use-auth-state", () => {
    beforeEach(() => {
        localStorage.clear();
        sessionMocks.fetchWebSession.mockReset();
        sessionMocks.signOutWebSession.mockReset().mockResolvedValue(undefined);
        forgetSavedWorkspace.mockReset().mockResolvedValue(undefined);
    });

    it("reports bootstrapping while the session request is pending", () => {
        sessionMocks.fetchWebSession.mockReturnValue(new Promise(() => {}));

        const { result } = renderHook(() => useAuthState(), { wrapper });

        expect(result.current.status).toBe("bootstrapping");
        expect(result.current.authReady).toBe(false);
    });

    it("marks the session authenticated when session data exists", async () => {
        sessionMocks.fetchWebSession.mockResolvedValue({
            user: { id: "user-1", email: "a@b.c", image: null },
            session: { token: "jwt" },
        });

        const { result } = renderHook(() => useAuthState(), { wrapper });

        await waitFor(() => {
            expect(result.current.status).toBe("authenticated");
        });
        expect(result.current.isAuthenticated).toBe(true);
        expect(result.current.authReady).toBe(true);
    });

    it("moves to recoverable_error when recovery cannot restore a session", async () => {
        sessionMocks.fetchWebSession.mockResolvedValue(null);

        const { result } = renderHook(() => useAuthState(), { wrapper });

        await expect(result.current.beginAuthRecovery()).resolves.toBe(false);
        await waitFor(() => {
            expect(result.current.status).toBe("recoverable_error");
        });
    });

    it("accepts a recovered session while the initial session check is still pending", async () => {
        const session = { user: { id: "user-1", email: null, image: null }, session: { token: "jwt" } };
        sessionMocks.fetchWebSession.mockReturnValueOnce(new Promise(() => {})).mockResolvedValueOnce(session);

        const { result } = renderHook(() => useAuthState(), { wrapper });

        await act(async () => {
            expect(await result.current.beginAuthRecovery()).toBe(true);
        });

        expect(result.current.session).toEqual(session);
        expect(result.current.status).toBe("authenticated");
        expect(result.current.authReady).toBe(true);
    });

    it("does not let a recovery that finishes after sign-out restore the old account", async () => {
        const pending = Promise.withResolvers<AuthSessionData | null>();
        sessionMocks.fetchWebSession.mockResolvedValueOnce(null).mockReturnValueOnce(pending.promise);

        const { result } = renderHook(() => useAuthState(), { wrapper });
        let recovery!: Promise<boolean>;
        act(() => {
            recovery = result.current.beginAuthRecovery();
        });
        await act(async () => result.current.completeSignOut());
        await act(async () => {
            pending.resolve({ user: { id: "old-account" }, session: { token: "old-token" } });
            expect(await recovery).toBe(false);
        });
        expect(result.current.session).toBeNull();
        expect(result.current.status).toBe("anonymous");
    });

    it("signs out through the shared auth-state helper", async () => {
        sessionMocks.fetchWebSession.mockResolvedValue({
            user: { id: "user-1" },
            session: { token: "jwt" },
        });

        const { result } = renderHook(() => ({ auth: useAuthState(), location: useLocation() }), { wrapper });

        await waitFor(() => {
            expect(result.current.auth.status).toBe("authenticated");
        });

        localStorage.setItem("cadence:device-location:user-1", JSON.stringify({ place: {}, refreshedAt: "" }));

        await act(async () => {
            await result.current.auth.completeSignOut();
        });

        expect(sessionMocks.signOutWebSession).toHaveBeenCalledTimes(1);
        expect(localStorage.getItem("cadence:device-location:user-1")).toBeNull();
        expect(result.current.location.pathname).toBe("/auth/sign-in");
        expect(result.current.location.search).toBe("?signed_out=1");
    });

    it("signs out immediately and navigates to the revoked notice when Mistwood disconnects Cadence", async () => {
        sessionMocks.fetchWebSession.mockResolvedValue({
            user: { id: "user-1" },
            session: { token: "jwt" },
        });

        const { result } = renderHook(() => ({ auth: useAuthState(), location: useLocation() }), { wrapper });
        await waitFor(() => expect(result.current.auth.status).toBe("authenticated"));

        act(() => {
            publishSessionRevoked("disconnected");
        });

        expect(result.current.auth.status).toBe("anonymous");
        expect(result.current.auth.session).toBeNull();
        expect(sessionMocks.signOutWebSession).toHaveBeenCalledTimes(1);
        expect(result.current.location.pathname).toBe("/auth/sign-in");
        expect(result.current.location.search).toBe("?revoked=disconnected");
        expect(forgetSavedWorkspace).toHaveBeenCalledTimes(1);
    });

    it("opens the last account's workspace when the session can't be checked offline", async () => {
        sessionMocks.fetchWebSession.mockResolvedValueOnce({
            user: { id: "user-1", email: "a@b.c" },
            session: { token: "jwt" },
        });
        const first = renderHook(() => useAuthState(), { wrapper });
        await waitFor(() => expect(first.result.current.status).toBe("authenticated"));
        first.unmount();

        sessionMocks.fetchWebSession.mockRejectedValueOnce(new Error("Failed to fetch"));
        const { result } = renderHook(() => useAuthState(), { wrapper });

        await waitFor(() => expect(result.current.status).toBe("offline"));
        expect(result.current.session?.user.id).toBe("user-1");
        expect(result.current.isAuthenticated).toBe(true);
        expect(result.current.authReady).toBe(true);

        await result.current.completeSignOut();
        expect(localStorage.getItem("cadence-offline-identity")).toBeNull();
    });

    describe("provisional warm start", () => {
        const view = () => renderHook(() => ({ auth: useAuthState(), path: useLocation().pathname }), { wrapper });
        afterEach(() => releaseSessionHold());

        it("opens the remembered account's saved workspace while API calls wait for the session", () => {
            rememberIdentity({ id: "user-1", email: "a@b.c" });
            sessionMocks.fetchWebSession.mockReturnValue(new Promise(() => {}));
            const { result } = view();
            expect(result.current.auth.status).toBe("provisional");
            expect(result.current.auth.session?.user.id).toBe("user-1");
            expect(result.current.auth.authReady).toBe(true);
            expect(isSessionHeld()).toBe(true);
        });

        it("releases the calls when the same account's session arrives", async () => {
            rememberIdentity({ id: "user-1" });
            const pending = Promise.withResolvers<AuthSessionData | null>();
            sessionMocks.fetchWebSession.mockReturnValue(pending.promise);
            const { result } = view();
            pending.resolve({ user: { id: "user-1" }, session: { token: "jwt" } });
            await waitFor(() => expect(result.current.auth.status).toBe("authenticated"));
            expect(isSessionHeld()).toBe(false);
        });

        it("sends a session that comes back anonymous to sign-in", async () => {
            rememberIdentity({ id: "user-1" });
            const pending = Promise.withResolvers<AuthSessionData | null>();
            sessionMocks.fetchWebSession.mockReturnValue(pending.promise);
            const { result } = view();
            pending.resolve(null);
            await waitFor(() => expect(result.current.path).toBe("/auth/sign-in"));
            expect(result.current.auth.session).toBeNull();
            expect(isSessionHeld()).toBe(false);
        });

        it("switches to a different account that comes back (its own isolated cache)", async () => {
            rememberIdentity({ id: "user-1" });
            const pending = Promise.withResolvers<AuthSessionData | null>();
            sessionMocks.fetchWebSession.mockReturnValue(pending.promise);
            const { result } = view();
            pending.resolve({ user: { id: "user-2" }, session: { token: "jwt" } });
            await waitFor(() => expect(result.current.auth.session?.user.id).toBe("user-2"));
            expect(isSessionHeld()).toBe(false);
        });

        it("never shows a saved workspace on auth or consent pages", () => {
            rememberIdentity({ id: "user-1" });
            sessionMocks.fetchWebSession.mockReturnValue(new Promise(() => {}));
            const { result } = renderHook(() => useAuthState(), {
                wrapper: ({ children }) => (
                    <MemoryRouter initialEntries={["/connect"]}>
                        <AuthStateProvider>{children}</AuthStateProvider>
                    </MemoryRouter>
                ),
            });
            expect(result.current.status).toBe("bootstrapping");
            expect(isSessionHeld()).toBe(false);
        });
    });
});
