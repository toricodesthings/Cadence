import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    auth: { authReady: true, isAuthenticated: false },
    beginMistwoodSignIn: vi.fn(async () => {}),
}));

vi.mock("../../../app/hooks/auth/use-auth-state", () => ({
    useAuthState: () => mocks.auth,
}));
vi.mock("../../../app/hooks/core/use-document-title", () => ({
    useDocumentTitle: vi.fn(),
}));
vi.mock("../../../app/lib/env", () => ({
    API_BASE_URL: "https://api.cadenceapp.cloud",
    RUNTIME_TARGET: "web",
}));
vi.mock("../../../app/platform/runtime", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../../app/platform/runtime")>()),
    IS_DESKTOP_RUNTIME: false,
    beginMistwoodSignIn: mocks.beginMistwoodSignIn,
}));

import AuthPage from "../../../app/routes/auth";

afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
    mocks.auth = { authReady: true, isAuthenticated: false };
});

describe("AuthPage", () => {
    it("navigates /auth?return=/today to the backend session sign-in URL", () => {
        const assign = vi.fn();
        Object.defineProperty(window, "location", {
            configurable: true,
            value: { ...window.location, assign },
        });

        render(
            <MemoryRouter initialEntries={["/auth?return=/today"]}>
                <Routes>
                    <Route path="/auth/:pathname?" element={<AuthPage />} />
                </Routes>
            </MemoryRouter>,
        );

        expect(assign).toHaveBeenCalledWith("https://api.cadenceapp.cloud/api/v1/session/sign-in?return=%2Ftoday");
    });

    it("shows a retry card on auth_error without auto-redirecting", () => {
        const assign = vi.fn();
        Object.defineProperty(window, "location", {
            configurable: true,
            value: { ...window.location, assign },
        });

        render(
            <MemoryRouter initialEntries={["/auth?auth_error=STATE"]}>
                <Routes>
                    <Route path="/auth/:pathname?" element={<AuthPage />} />
                </Routes>
            </MemoryRouter>,
        );

        expect(assign).not.toHaveBeenCalled();
        expect(screen.getByText("Sign-in didn't finish. Try again.")).toBeTruthy();

        fireEvent.click(screen.getByRole("button", { name: "Try again" }));
        expect(assign).toHaveBeenCalledWith("https://api.cadenceapp.cloud/api/v1/session/sign-in?return=%2F");
    });

    it("stays on the signed-out screen after sign-out instead of auto-redirecting back in", () => {
        const assign = vi.fn();
        Object.defineProperty(window, "location", {
            configurable: true,
            value: { ...window.location, assign },
        });

        render(
            <MemoryRouter initialEntries={["/auth/sign-in?signed_out=1"]}>
                <Routes>
                    <Route path="/auth/:pathname?" element={<AuthPage />} />
                </Routes>
            </MemoryRouter>,
        );

        expect(assign).not.toHaveBeenCalled();
        expect(screen.getByText("You're signed out")).toBeTruthy();

        fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
        expect(assign).toHaveBeenCalledWith("https://api.cadenceapp.cloud/api/v1/session/sign-in?return=%2F");
    });

    it("shows the disconnect notice without auto-redirecting on ?revoked=disconnected", () => {
        const assign = vi.fn();
        Object.defineProperty(window, "location", {
            configurable: true,
            value: { ...window.location, assign },
        });

        render(
            <MemoryRouter initialEntries={["/auth/sign-in?revoked=disconnected"]}>
                <Routes>
                    <Route path="/auth/:pathname?" element={<AuthPage />} />
                </Routes>
            </MemoryRouter>,
        );

        expect(assign).not.toHaveBeenCalled();
        expect(screen.getByText("Cadence was disconnected")).toBeTruthy();

        fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
        expect(assign).toHaveBeenCalledWith("https://api.cadenceapp.cloud/api/v1/session/sign-in?return=%2F");
    });

    it("shows the retry card instead of looping when a sign-in just came back without a session", () => {
        const assign = vi.fn();
        Object.defineProperty(window, "location", {
            configurable: true,
            value: { ...window.location, assign },
        });
        sessionStorage.setItem("cadence-sign-in-at", String(Date.now()));

        render(
            <MemoryRouter initialEntries={["/auth/sign-in"]}>
                <Routes>
                    <Route path="/auth/:pathname?" element={<AuthPage />} />
                </Routes>
            </MemoryRouter>,
        );

        expect(assign).not.toHaveBeenCalled();
        expect(screen.getByText("Sign-in didn't finish. Try again.")).toBeTruthy();
    });
});
