import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Project } from "@cadence/contracts/project";
import { Provider as TooltipProvider } from "../../../app/components/primitives/Tooltip";
import { SortMenu } from "../../../app/components/shared/SortMenu";
import { ShareHeader } from "../../../app/components/sharing/ShareHeader";

vi.mock("../../../app/components/layout/LayoutScaleMenu", () => ({
    ClaimHeaderMenu: () => null,
    LayoutScaleMenuRow: () => null,
}));
vi.mock("../../../app/hooks/auth/use-auth-state", () => ({
    useAuthState: () => ({ authReady: true, isAuthenticated: true, session: { user: { id: "u-1" } } }),
}));
vi.mock("../../../app/hooks/sharing/use-list-people", () => ({ useListPeople: () => ({ data: [] }) }));
vi.mock("../../../app/hooks/sharing/use-list-presence", () => ({ useListPresence: () => new Set() }));

describe("header buttons", () => {
    it("gives the ⋮ menu a name and a tooltip", async () => {
        render(
            <TooltipProvider>
                <SortMenu mode="smart" onModeChange={() => {}} />
            </TooltipProvider>,
        );
        const button = screen.getByLabelText("Page options");
        act(() => button.focus());
        expect((await screen.findAllByText("Page options")).length).toBeGreaterThan(0);
    });

    it("gives Share a name and a tooltip", async () => {
        render(
            <TooltipProvider>
                <ShareHeader project={{ access: "owner", members: [] } as unknown as Project} onOpen={() => {}} />
            </TooltipProvider>,
        );
        const button = screen.getByLabelText("Share list");
        act(() => button.focus());
        expect((await screen.findAllByText("Share this list")).length).toBeGreaterThan(0);
    });
});
