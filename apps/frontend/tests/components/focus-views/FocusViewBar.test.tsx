import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Provider as TooltipProvider } from "../../../app/components/primitives/Tooltip";
import { FocusViewBar } from "../../../app/components/focus-views/FocusViewBar";
import { useFocusViewStore } from "../../../app/stores/focus-view-store";

const mocks = vi.hoisted(() => ({ shell: { isCompact: false, isPhone: false, isTouch: false } }));

vi.mock("../../../app/hooks/ui/use-shell-mode", () => ({ useShellMode: () => mocks.shell }));
vi.mock("../../../app/hooks/core/use-settings", () => ({ useSettings: () => ({ data: {} }) }));
vi.mock("../../../app/hooks/projects/use-projects", () => ({ useProjects: () => ({ data: [] }) }));
vi.mock("../../../app/hooks/core/use-focus-views", () => {
    const mutation = () => ({ mutate: vi.fn() });
    return {
        useFocusViews: () => ({}),
        useCreateFocusView: mutation,
        useUpdateFocusView: mutation,
        useDeleteFocusView: mutation,
    };
});

const renderBar = (capture = false) =>
    render(
        <MemoryRouter>
            <TooltipProvider>
                <FocusViewBar capture={capture} />
            </TooltipProvider>
        </MemoryRouter>,
    );

describe("FocusViewBar trigger", () => {
    beforeEach(() => {
        useFocusViewStore.getState().clear();
        useFocusViewStore.getState().setCaptureOrder("newest");
    });

    it("shows a labelled header button that opens the Focus dialog", () => {
        mocks.shell = { isCompact: false, isPhone: false, isTouch: false };
        renderBar();
        const trigger = screen.getByRole("button", { name: "Focus" });
        expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
        expect(trigger.getAttribute("aria-expanded")).toBe("false");
        expect(trigger.textContent).toBe("Focus");
        fireEvent.click(trigger);
        expect(trigger.getAttribute("aria-expanded")).toBe("true");
        expect(screen.getByRole("dialog", { name: "Focus" })).toBeTruthy();
    });

    it("shows an icon button with the order label when compact", () => {
        mocks.shell = { isCompact: true, isPhone: false, isTouch: false };
        useFocusViewStore.getState().setCaptureOrder("oldest");
        renderBar(true);
        const trigger = screen.getByRole("button", { name: "Focus: Oldest" });
        expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
        expect(trigger.getAttribute("aria-expanded")).toBe("false");
        expect(trigger.textContent).toBe("Oldest");
        fireEvent.click(trigger);
        expect(trigger.getAttribute("aria-expanded")).toBe("true");
    });

    it("names the compact button plainly with no view or order", () => {
        mocks.shell = { isCompact: true, isPhone: false, isTouch: false };
        renderBar();
        const trigger = screen.getByRole("button", { name: "Focus" });
        expect(trigger.textContent).toBe("");
    });
});
