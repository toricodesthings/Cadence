import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { SettingsSheet } from "../../../app/components/settings/SettingsSheet";
import { Provider as TooltipProvider } from "../../../app/components/primitives/Tooltip";
import { Location } from "../../support/helpers";

vi.mock("../../../app/components/shared/ResponsiveOverlayPanel", () => ({
    ResponsiveOverlayPanel: ({
        children,
        open,
        ariaLabel,
    }: {
        children: ReactNode;
        open: boolean;
        ariaLabel: string;
    }) =>
        open ? (
            <div role="dialog" aria-label={ariaLabel}>
                {children}
            </div>
        ) : null,
}));
vi.mock("../../../app/hooks/auth/use-auth-state", () => ({
    useAuthState: () => ({ session: { user: { id: "a1b2c3d4", name: "Sam" } } }),
}));
vi.mock("../../../app/components/settings/SignOutButton", () => ({ SignOutButton: () => <button>Sign out</button> }));
vi.mock("../../../app/hooks/core/use-settings", () => ({
    flushAllPendingSettingsMutations: vi.fn(),
    useMyPicture: () => null,
    useSettings: () => ({ data: undefined }),
}));
vi.mock("../../../app/components/settings/tabs/AccountTab", () => ({ AccountTab: () => <p>Account controls</p> }));
vi.mock("../../../app/components/settings/tabs/AppearanceTab", () => ({
    AppearanceTab: () => <p>Appearance controls</p>,
}));
vi.mock("../../../app/components/settings/tabs/NotificationsTab", () => ({
    NotificationsTab: () => <p>Notification controls</p>,
}));
vi.mock("../../../app/components/settings/tabs/DateTimeTab", () => ({ DateTimeTab: () => null }));
vi.mock("../../../app/components/settings/tabs/AITab", () => ({ AITab: () => null }));
vi.mock("../../../app/components/settings/tabs/AssistantTab", () => ({ AssistantTab: () => null }));
vi.mock("../../../app/components/settings/tabs/ShortcutsTab", () => ({ ShortcutsTab: () => null }));
vi.mock("../../../app/components/settings/tabs/TasksTab", () => ({ TasksTab: () => null }));
vi.mock("../../../app/components/settings/tabs/IntegrationsTab", () => ({ IntegrationsTab: () => null }));
vi.mock("../../../app/components/settings/tabs/LocationTab", () => ({ LocationTab: () => null }));
vi.mock("../../../app/components/settings/tabs/DataPrivacyTab", () => ({ DataPrivacyTab: () => null }));
vi.mock("../../../app/components/settings/tabs/AboutTab", () => ({ AboutTab: () => null }));

function setup(tab = "menu") {
    render(
        <MemoryRouter
            initialEntries={[
                "/today?tag=work",
                { pathname: "/today", search: `?tag=work&settings=${tab}`, state: { utilitySheet: true } },
            ]}
            initialIndex={1}
        >
            <TooltipProvider>
                <Location />
                <SettingsSheet />
            </TooltipProvider>
        </MemoryRouter>,
    );
}
beforeAll(() => import("../../../app/components/settings/SettingsContent").then(() => undefined));

describe("Settings sheet hierarchy", () => {
    it("contains profile, every category, and sign-out in a single settings sheet", () => {
        setup();
        expect(screen.getByRole("dialog", { name: "Settings" })).toBeTruthy();
        expect(screen.getByRole("button", { name: /Sam\s*#a1b2\s*Profile & Security/ })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Appearance" })).toBeTruthy();
        expect(screen.getByRole("status").textContent).toBe("/today?tag=work&settings=menu");
    });
    it("drills into a category and back inside the same sheet", async () => {
        setup();
        fireEvent.click(screen.getByRole("button", { name: "Appearance" }));
        expect(screen.getByRole("dialog", { name: "Appearance" })).toBeTruthy();
        expect(await screen.findByText("Appearance controls")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Back to settings" }));
        expect(screen.getByRole("dialog", { name: "Settings" })).toBeTruthy();
        expect(screen.getByRole("status").textContent).toBe("/today?tag=work&settings=menu");
    });
    it("dismisses the whole sheet to its origin without leaving detail entries in history", async () => {
        setup();
        fireEvent.click(screen.getByRole("button", { name: /Profile & Security/ }));
        expect(await screen.findByText("Account controls")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Close Profile & Security" }));
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(screen.getByRole("status").textContent).toBe("/today?tag=work");
    });
    it("recovers an unknown category to the settings menu", () => {
        setup("unknown");
        expect(screen.getByRole("dialog", { name: "Settings" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Appearance" })).toBeTruthy();
    });
});
