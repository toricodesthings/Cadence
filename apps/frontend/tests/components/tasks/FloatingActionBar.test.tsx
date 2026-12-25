import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FloatingActionBar } from "../../../app/components/tasks/FloatingActionBar";
import { SharedMoveConfirmHost } from "../../../app/components/sharing/MoveToSharedConfirm";
import { useTaskSelectionStore } from "../../../app/stores/task-selection-store";

const state = vi.hoisted(() => ({
    move: vi.fn(() => Promise.resolve()),
    projects: [] as Record<string, unknown>[],
    taskProjectId: null as string | null,
}));

const idle = vi.hoisted(() => () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }));
vi.mock("../../../app/hooks/tasks/use-batch-state", () => ({
    useBatchStateTransition: idle,
    useBatchDeleteTasks: idle,
    useBatchRescheduleTasks: idle,
    useTrashTasks: () => vi.fn(),
}));
vi.mock("../../../app/hooks/tasks/use-update-task", () => ({ useUpdateTask: () => ({ mutateAsync: state.move }) }));
vi.mock("../../../app/hooks/tags/use-tags", () => ({ useTags: () => ({ data: [] }) }));
vi.mock("../../../app/hooks/tags/use-task-tags", () => ({ useAddTaskTag: idle }));
vi.mock("../../../app/hooks/projects/use-own-projects", () => ({
    useEditableProjects: () => ({ data: state.projects }),
}));
vi.mock("../../../app/hooks/projects/use-projects", () => ({ useProjects: () => ({ data: state.projects }) }));
vi.mock("../../../app/components/assistant/widgets/card-lookups", () => ({
    useTaskLookup: () => () => ({ projectId: state.taskProjectId }),
}));

function openMove() {
    useTaskSelectionStore.setState({ selectedTaskIds: new Set(["t1", "t2"]) });
    render(
        <>
            <FloatingActionBar />
            <SharedMoveConfirmHost />
        </>,
    );
}

describe("bulk move", () => {
    beforeEach(() => {
        state.move.mockClear();
        state.taskProjectId = null;
        state.projects = [{ id: "team", name: "Team", access: "owner", members: [{ userId: "b" }] }];
    });

    it("asks before moving private tasks into a shared list", () => {
        openMove();
        fireEvent.click(screen.getByText("Move"));
        fireEvent.click(screen.getByText("Team"));
        expect(state.move).not.toHaveBeenCalled();
        fireEvent.click(screen.getByText("Move to shared list"));
        expect(state.move).toHaveBeenCalledTimes(2);
    });

    it("offers no move for tasks in someone else's list", () => {
        state.taskProjectId = "theirs";
        state.projects = [{ id: "theirs", name: "Theirs", access: "edit" }];
        openMove();
        expect(screen.queryByText("Move")).toBeNull();
    });
});
