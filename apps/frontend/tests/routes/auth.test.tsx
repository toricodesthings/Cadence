import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    auth: { authReady: true, isAuthenticated: false },
    beginMistwoodSignIn: vi.fn(async () => {}),
}));

vi.mock("../../app/hooks/auth/use-auth-state", () => ({
    useAuthState: () => mocks.auth,
}));
vi.mock("../../app/hooks/core/use-document-title", () => ({
    useDocumentTitle: vi.fn(),
}));
vi.mock("../../app/lib/env", () => ({
    API_BASE_URL: "https://api.cadenceapp.cloud",
    RUNTIME_TARGET: "web",
}));
vi.mock("../../app/platform/runtime", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../app/platform/runtime")>()),
    IS_DESKTOP_RUNTIME: false,
    beginMistwoodSignIn: mocks.beginMistwoodSignIn,
}));

import AuthPage from "../../app/routes/auth";

afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
    mocks.auth = { authReady: true, isAuthenticated: false };
});

const SIGN_IN = "https://api.cadenceapp.cloud/api/v1/session/sign-in?return=";

function open(url: string) {
    const assign = vi.fn();
    Object.defineProperty(window, "location", { configurable: true, value: { ...window.location, assign } });
    render(
        <MemoryRouter initialEntries={[url]}>
            <Routes>
                <Route path="/auth/:pathname?" element={<AuthPage />} />
            </Routes>
        </MemoryRouter>,
    );
    return assign;
}

describe("AuthPage", () => {
    it("navigates /auth?return=/today to the backend session sign-in URL", () => {
        expect(open("/auth?return=/today")).toHaveBeenCalledWith(`${SIGN_IN}%2Ftoday`);
    });

    it.each([
        ["/auth?auth_error=STATE", "Sign-in didn't finish. Try again.", "Try again"],
        ["/auth/sign-in?signed_out=1", "You're signed out", "Sign in"],
        ["/auth/sign-in?revoked=disconnected", "Cadence was disconnected", "Sign in"],
    ])("%s waits on its card and redirects only on the button", (url, title, button) => {
        const assign = open(url);
        expect(assign).not.toHaveBeenCalled();
        expect(screen.getByText(title)).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: button }));
        expect(assign).toHaveBeenCalledWith(`${SIGN_IN}%2F`);
    });

    it("shows the retry card instead of looping when a sign-in just came back without a session", () => {
        sessionStorage.setItem("cadence-sign-in-at", String(Date.now()));
        expect(open("/auth/sign-in")).not.toHaveBeenCalled();
        expect(screen.getByText("Sign-in didn't finish. Try again.")).toBeTruthy();
    });
});
