import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "@cadence/contracts/task";
import { makeTask } from "../../support/helpers";

const state = vi.hoisted(() => ({
    task: null as unknown,
    subtasks: [] as { id: string; title: string; isComplete: boolean }[],
}));

vi.mock("../../../app/hooks/tasks/use-tasks", () => ({ useTask: () => state.task }));
vi.mock("../../../app/hooks/sharing/use-list-access", () => ({ useTaskAccess: () => ({ canEdit: true }) }));
vi.mock("../../../app/hooks/ui/use-shell-mode", () => ({ useShellMode: () => ({ isWide: true }) }));
vi.mock("../../../app/hooks/tasks/use-update-task", () => ({ useUpdateTask: () => ({ mutate: vi.fn() }) }));
vi.mock("../../../app/hooks/tasks/use-archive-task", () => ({
    useArchiveTask: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("../../../app/hooks/tasks/use-subtasks", () => ({ useSubtasks: () => ({ data: state.subtasks }) }));
vi.mock("../../../app/hooks/tasks/use-task-note", () => ({ useTaskNote: () => ({ state: { body: "" } }) }));
vi.mock("../../../app/components/shared/DetailPanelLayout", () => ({
    DetailPanelLayout: ({ children, title }: { children: ReactNode; title: string }) => (
        <div>
            <h1>{title}</h1>
            {children}
        </div>
    ),
}));
vi.mock("../../../app/components/shared/DetailTitle", () => ({ DetailTitle: () => null }));
vi.mock("../../../app/components/shared/AppPane", () => ({ AppPane: () => <p>app pane</p> }));
vi.mock("../../../app/components/shared/Reveal", () => ({ Reveal: () => null }));
vi.mock("../../../app/components/tasks/TaskCheckbox", () => ({ TaskCheckbox: () => null }));
vi.mock("../../../app/components/tasks/TaskMetadata", () => ({ TaskMetadata: () => null }));
vi.mock("../../../app/components/tasks/TaskNoteInline", () => ({ TaskNoteInline: () => null }));

import { TaskEditor } from "../../../app/components/tasks/TaskEditor";

const show = (overrides: Partial<Task>) => {
    state.task = makeTask(overrides);
    render(<TaskEditor taskId="t1" onClose={() => {}} />);
    return document.body.textContent;
};

beforeEach(() => {
    state.subtasks = [];
});

describe("the task editor summaries", () => {
    it("describes an empty task", () => {
        const text = show({ state: "ACTIVE", priority: 0 });
        expect(text).toContain("No subtasks yet");
        expect(screen.getByRole("button", { name: /Details/ }).textContent).toBe("DetailsActive · No schedule");
        expect(screen.getByRole("button", { name: /Move to Trash/ }).textContent).toContain("restore this task");
    });

    it("joins state, date and priority, and counts subtasks", () => {
        state.subtasks = [
            { id: "a", title: "a", isComplete: true },
            { id: "b", title: "b", isComplete: false },
        ];
        const text = show({ state: "WAITING", priority: 3, dueDate: "2026-11-21", recurrenceRule: "FREQ=DAILY" });
        expect(screen.getByRole("button", { name: /Details/ }).textContent).toMatch(
            /^DetailsWaiting · .+ · High priority$/,
        );
        expect(text).toContain("1/2 complete");
        expect(screen.getByRole("button", { name: /Trash/ }).textContent).toContain("Move series to Trash");
    });
});
