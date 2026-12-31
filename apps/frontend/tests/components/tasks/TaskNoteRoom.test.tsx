import { act, render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Provider } from "../../../app/components/primitives/Tooltip";
import { TaskNoteRoom } from "../../../app/components/tasks/TaskNoteRoom";
import { useNoteRoomStore } from "../../../app/stores/note-room-store";
import { makeTask } from "../../support/helpers";

const shell = { isPhone: false, isTablet: false, isDesktop: true, isTouch: false };
vi.mock("../../../app/hooks/ui/use-shell-mode", () => ({ useShellMode: () => shell }));
vi.mock("../../../app/hooks/ui/use-reduced-motion", () => ({ useReducedMotionSetting: () => true }));
vi.mock("../../../app/hooks/ui/use-device-flag", () => ({ useDeviceFlag: () => [false, vi.fn()] }));
vi.mock("../../../app/hooks/tasks/use-task-note", () => ({
    useTaskNote: () => ({
        task: makeTask({ title: "Trip plan" }),
        noteOwnerTask: null,
        session: null,
        state: { loaded: true, body: "hello" },
        status: "saved",
        isLoading: false,
        loadFailed: false,
    }),
}));
vi.mock("../../../app/hooks/tasks/use-collab-note", () => ({
    useCollabNote: () => ({ collab: false, collabUser: null, collabStatus: null, peers: [] }),
}));
vi.mock("../../../app/hooks/sharing/use-list-access", () => ({
    useTaskAccess: () => ({ isShared: false, canEdit: true }),
}));
vi.mock("../../../app/components/tasks/note/NoteEditor", () => ({ NoteEditor: () => <div>editor</div> }));
vi.mock("../../../app/components/tasks/note/NoteStatus", () => ({
    NoteStatus: ({ status }: { status: string }) => <span>status:{status}</span>,
    CollabNoteStatus: () => <span>collab</span>,
}));

vi.mock("../../../app/components/tasks/note/NoteConvertSheet", () => ({ NoteConvertSheet: () => null }));
vi.mock("../../../app/components/tasks/note/NoteConflictSheet", () => ({ NoteConflictSheet: () => null }));

describe("TaskNoteRoom chrome", () => {
    beforeAll(() => import("../../../app/components/tasks/TaskNoteRoomContents").then(() => undefined));
    beforeEach(() => act(() => useNoteRoomStore.getState().open("task-1", "Trip plan")));

    it.each([false, true])("shows the title, save state and close control (phone: %s)", async (isPhone) => {
        shell.isPhone = isPhone;
        render(
            <Provider>
                <TaskNoteRoom />
            </Provider>,
        );
        expect(screen.getAllByText("Trip plan").length).toBeGreaterThan(0);
        expect(screen.getByRole("button", { name: "Close note" })).toBeTruthy();
        expect(await screen.findByText("status:saved")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Close note" })).toBeTruthy();
    });
});
