import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as DropdownMenu from "../../../app/components/primitives/DropdownMenu";
import { Provider } from "../../../app/components/primitives/Tooltip";
import { TaskContextMenu } from "../../../app/components/tasks/TaskContextMenu";
import { TaskMenuItems } from "../../../app/components/tasks/TaskMenuItems";
import { makeTask } from "../../support/helpers";

const mutate = vi.fn();
const track = vi.fn();
vi.mock("../../../app/hooks/tasks/use-update-task", () => ({ useUpdateTask: () => ({ mutate }) }));
vi.mock("../../../app/hooks/tasks/use-archive-task", () => ({ useArchiveTask: () => ({ mutate }) }));
vi.mock("../../../app/hooks/tasks/use-duplicate-task", () => ({ useDuplicateTask: () => ({ mutate }) }));
vi.mock("../../../app/hooks/tags/use-task-tags", () => ({
    useAddTaskTag: () => ({ mutate }),
    useRemoveTaskTag: () => ({ mutate }),
}));
vi.mock("../../../app/hooks/tasks/use-find-time", async () => {
    const { createContext } = await import("react");
    return { canFindTime: () => false, FindTimeDayContext: createContext(null), useFindTime: () => ({ run: vi.fn() }) };
});
vi.mock("../../../app/hooks/ai/use-planning-offers", () => ({ OFFER_LABEL: {}, useShownOffer: () => null }));
const access = { role: "owner", isShared: false, canEdit: true, isOwner: true };
vi.mock("../../../app/hooks/sharing/use-list-access", () => ({
    useTaskAccess: () => access,
    isSharedList: () => false,
}));
vi.mock("../../../app/hooks/projects/use-own-projects", () => ({ useEditableProjects: () => ({ data: [] }) }));
vi.mock("../../../app/hooks/sharing/use-list-people", () => ({ usePersonInList: () => ({ person: null }) }));
vi.mock("../../../app/hooks/auth/use-auth-state", () => ({ useAuthState: () => ({ session: null }) }));
vi.mock("../../../app/hooks/ui/use-shell-mode", () => ({
    useShellMode: () => ({ isCompact: true, isPhone: true, isTouch: true }),
}));
vi.mock("../../../app/hooks/core/use-settings", () => ({ useSettings: () => ({ data: undefined }) }));
vi.mock("../../../app/hooks/sections/use-sections", () => ({ useSections: () => ({ data: [] }) }));
vi.mock("../../../app/components/tasks/TagPickerSubmenu", () => ({ TagPickerSubmenu: () => <div>Tags</div> }));
vi.mock("../../../app/lib/api/track-event", () => ({ trackUsageEvent: (...a: unknown[]) => track(...a) }));
vi.mock("../../../app/lib/utils/user-zone", () => ({
    today: () => "2026-12-16",
    getUserZone: () => "UTC",
    useToday: () => "2026-12-16",
}));

const task = makeTask({ title: "Water plants", dueDate: "2026-12-10" });

function renderMenu(holdingContext = false) {
    render(
        <Provider>
            <DropdownMenu.Root open>
                <DropdownMenu.Trigger>t</DropdownMenu.Trigger>
                <DropdownMenu.Content>
                    <TaskMenuItems task={task} MenuComponents={DropdownMenu} holdingContext={holdingContext} />
                </DropdownMenu.Content>
            </DropdownMenu.Root>
        </Provider>,
    );
}
const items = () => screen.getAllByRole("menuitem").map((i) => i.textContent);

describe("TaskMenuItems", () => {
    beforeEach(() => {
        mutate.mockClear();
        track.mockClear();
    });

    it("lists the full menu", () => {
        renderMenu();
        expect(items()).toEqual([
            "Rescheduler",
            "Set Reminder",
            "Move to list",
            "Pin to topp",
            "Renamee",
            "Duplicate",
            "Move to TrashDel",
        ]);
        expect(screen.getByText("Tags")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Urgent" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "High effort" })).toBeTruthy();
    });

    it("lists the holding menu", () => {
        renderMenu(true);
        expect(items()).toEqual(["Rescheduler", "Pin to top", "Rename", "Move to list", "Move to Trash"]);
    });

    it("picks priority and effort from their grids", () => {
        renderMenu();
        const labels = () => screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"));
        expect(labels()).toEqual([
            "None",
            "Low",
            "Medium",
            "High",
            "Urgent",
            "None",
            "Low effort",
            "Medium effort",
            "High effort",
        ]);
        expect(screen.getAllByRole("button", { name: "None" })[0].className).toContain("border-accent-primary");
        fireEvent.click(screen.getByRole("button", { name: "Urgent" }));
        expect(mutate).toHaveBeenLastCalledWith({ id: "task-1", priority: 4 });
        fireEvent.click(screen.getByRole("button", { name: "Medium effort" }));
        expect(mutate).toHaveBeenLastCalledWith({ id: "task-1", effort: 2, effortOrigin: "manual" });
    });

    it("pins with its analytics outcome", () => {
        renderMenu();
        fireEvent.click(screen.getByRole("menuitem", { name: /Pin to top/ }));
        expect(track).toHaveBeenCalledWith("task.context_menu_action", { object_type: "task", outcome: "pin" });
        expect(mutate).toHaveBeenCalledWith({ id: "task-1", isPinned: true });
    });

    it.each([
        ["Today", "reschedule_today", "2026-12-16"],
        ["Tomorrow", "reschedule_tomorrow", "2026-12-17"],
        ["Next week", "reschedule_next_week", "2026-12-21"],
        ["Weekend", "reschedule_weekend", "2026-12-19"],
        ["3 days", "reschedule_3_days", "2026-12-19"],
    ])("preset %s tracks %s and moves to %s", (label, outcome, day) => {
        renderMenu();
        fireEvent.click(screen.getByRole("menuitem", { name: /Reschedule/ }));
        expect(screen.getByText("Reschedule task")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: label }));
        expect(track).toHaveBeenLastCalledWith("task.context_menu_action", { object_type: "task", outcome });
        expect(mutate).toHaveBeenLastCalledWith(expect.objectContaining({ id: "task-1", dueDate: day }));
    });
});

describe("TaskContextMenu on a compact screen", () => {
    it("reschedules from plain rows and opens Custom as a sheet", async () => {
        render(
            <Provider>
                <TaskContextMenu task={task} />
            </Provider>,
        );
        const trigger = screen.getByRole("button", { name: "Open actions for Water plants" });
        const openRows = async () => {
            fireEvent.keyDown(trigger, { key: "Enter" });
            fireEvent.click(await screen.findByRole("menuitem", { name: "Reschedule" }));
        };
        await openRows();
        expect(items()).toEqual([
            "Back",
            "Today",
            "Tomorrow",
            "Next week",
            "Weekend",
            "3 days",
            "Custom",
            "Remove date",
        ]);
        fireEvent.click(screen.getByRole("menuitem", { name: "Tomorrow" }));
        expect(mutate).toHaveBeenLastCalledWith(expect.objectContaining({ dueDate: "2026-12-17" }));
        await openRows();
        fireEvent.click(screen.getByRole("menuitem", { name: "Custom" }));
        expect(await screen.findByRole("dialog", { name: "Custom schedule" })).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Close Custom schedule" }));
        await waitFor(() => expect(document.activeElement).toBe(trigger));
    });
});
