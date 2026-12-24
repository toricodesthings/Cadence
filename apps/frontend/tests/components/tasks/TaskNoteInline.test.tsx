import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeTask } from "../../support/helpers";

const state = vi.hoisted(() => ({
    note: { loaded: true, body: "" } as { loaded: boolean; body: string } | null,
    loadFailed: false,
    load: vi.fn(),
    open: vi.fn(),
}));
const task = makeTask({ id: "t1", title: "Pack" });

vi.mock("../../../app/hooks/tasks/use-task-note", () => ({
    useTaskNote: () => ({
        task,
        noteOwnerTask: task,
        session: { load: state.load, branch: "main" },
        state: state.note,
        status: "saved",
        isLoading: false,
        loadFailed: state.loadFailed,
    }),
}));
vi.mock("../../../app/hooks/tasks/use-collab-note", () => ({ useCollabNote: () => ({ collab: null, peers: [] }) }));
vi.mock("../../../app/hooks/sharing/use-list-access", () => ({ useTaskAccess: () => ({ isShared: false }) }));
vi.mock("../../../app/stores/note-room-store", () => ({
    useNoteRoomStore: (select: (s: { open: unknown }) => unknown) => select({ open: state.open }),
}));
vi.mock("../../../app/components/tasks/note/NoteEditor", () => ({ NoteEditor: () => <p>rich editor</p> }));
vi.mock("../../../app/components/tasks/note/NoteSourceEditor", () => ({
    NoteSourceEditor: () => <p>source editor</p>,
}));
vi.mock("../../../app/components/tasks/note/NoteStatusChip", () => ({ NoteStatusChip: () => null }));
vi.mock("../../../app/components/tasks/note/NoteToolbar", () => ({ NoteToolbar: () => null }));
vi.mock("../../../app/components/tasks/note/NoteConvertSheet", () => ({ NoteConvertSheet: () => null }));
vi.mock("../../../app/components/shared/Reveal", () => ({ Reveal: () => null }));

import { TaskNoteInline } from "../../../app/components/tasks/TaskNoteInline";

beforeEach(() => {
    state.note = { loaded: true, body: "" };
    state.loadFailed = false;
});

describe("the inline task note", () => {
    it("offers a retry when the note could not load", () => {
        state.note = null;
        state.loadFailed = true;
        render(<TaskNoteInline taskId="t1" />);
        fireEvent.click(screen.getByRole("button", { name: "Retry" }));
        expect(state.load).toHaveBeenCalled();
    });

    it("edits richly and opens the writing room", () => {
        const onOpenRoom = vi.fn();
        render(<TaskNoteInline taskId="t1" onOpenRoom={onOpenRoom} />);
        expect(screen.getByText("rich editor")).toBeTruthy();
        expect(screen.queryByText(/into subtasks/)).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Open writing room" }));
        expect(onOpenRoom).toHaveBeenCalled();
        expect(state.open).toHaveBeenCalledWith("t1", "Pack");
    });

    it("counts convertible lines and hides writing actions when read only", () => {
        state.note = { loaded: true, body: "- [ ] socks\n- [ ] charger" };
        const { unmount } = render(<TaskNoteInline taskId="t1" />);
        expect(screen.getByRole("button", { name: "Turn 2 lines into subtasks" })).toBeTruthy();
        unmount();
        render(<TaskNoteInline taskId="t1" readOnly />);
        expect(screen.queryByRole("button")).toBeNull();
    });
});
