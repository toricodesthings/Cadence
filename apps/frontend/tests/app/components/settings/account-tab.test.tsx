import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SETTINGS_DEFAULTS } from "../../../../app/types/settings";

const mocks = vi.hoisted(() => ({
    mutate: vi.fn(),
    completeSignOut: vi.fn(async () => {}),
    openExternalUrl: vi.fn(async () => {}),
    image: null as string | null,
    own: null as string | null,
    clear: vi.fn(),
}));

vi.mock("../../../../app/hooks/core/use-settings", () => ({
    useSettings: () => ({
        data: { ...SETTINGS_DEFAULTS, profile: { ...SETTINGS_DEFAULTS.profile, name: "Ada", picture: mocks.own } },
    }),
    useMyPicture: () => mocks.own ?? mocks.image,
    useUpdateSettings: () => ({ mutate: mocks.mutate }),
}));
vi.mock("../../../../app/hooks/ui/use-profile-picture", () => ({
    useSetProfilePicture: () => ({ isPending: false, mutateAsync: vi.fn() }),
    useClearProfilePicture: () => ({ isPending: false, mutate: mocks.clear }),
}));
vi.mock("../../../../app/hooks/auth/use-auth-state", () => ({
    useAuthState: () => ({
        authReady: true,
        session: {
            user: { id: "11111111-1111-4111-8111-111111111111", email: "ada@example.test", image: mocks.image },
            session: { token: "t" },
        },
        completeSignOut: mocks.completeSignOut,
    }),
}));
vi.mock("../../../../app/platform/runtime", () => ({
    openExternalUrl: mocks.openExternalUrl,
}));

import { AccountTab } from "../../../../app/components/settings/tabs/AccountTab";

describe("AccountTab", () => {
    it("saves username via settings mutation and shows no password or delete controls", () => {
        render(<AccountTab />);

        expect(screen.queryByText(/Delete account/i)).toBeNull();
        expect(screen.queryByText(/Password/i)).toBeNull();
        expect(screen.getByRole("button", { name: "Change your picture in Cadence" })).toBeTruthy();
        expect(screen.getByText("From your Mistwood account")).toBeTruthy();
        expect(screen.getByRole("button", { name: /Manage your Mistwood account/i })).toBeTruthy();

        const editButtons = screen.getAllByRole("button", { name: "Edit" });
        fireEvent.click(editButtons[0]!);

        const input = screen.getByPlaceholderText("Your name in Cadence");
        fireEvent.change(input, { target: { value: "Grace" } });
        fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));

        expect(mocks.mutate).toHaveBeenCalledWith({ profile: { name: "Grace" } });
    });

    it("renders provider avatars with no-referrer and falls back when loading fails", () => {
        mocks.image = "https://lh3.googleusercontent.com/a/example";
        try {
            render(<AccountTab />);
            const img = screen.getByAltText("Ada");
            expect(img.getAttribute("referrerpolicy")).toBe("no-referrer");

            fireEvent.error(img);
            expect(screen.queryByAltText("Ada")).toBeNull();
        } finally {
            mocks.image = null;
        }
    });

    it("shows the Cadence-only picture over Mistwood's and can switch back", () => {
        mocks.image = "https://accounts.mistwood.link/api/picture/x";
        mocks.own = "http://localhost:8787/api/v1/avatars/u/p";
        try {
            render(<AccountTab />);
            expect(screen.getByAltText("Ada").getAttribute("src")).toBe(mocks.own);
            expect(screen.getByText("Only in Cadence")).toBeTruthy();
            fireEvent.click(screen.getByRole("button", { name: "Use Mistwood's" }));
            expect(mocks.clear).toHaveBeenCalled();
        } finally {
            mocks.image = null;
            mocks.own = null;
        }
    });
});
