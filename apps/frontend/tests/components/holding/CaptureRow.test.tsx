import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { CaptureRow } from "../../../app/components/holding/CaptureRow";
import type { InboxItem } from "@cadence/contracts/inbox";
import { stubTouch } from "../../support/helpers";
const mocks = vi.hoisted(() => ({ process: vi.fn(), status: vi.fn() }));
vi.mock("../../../app/hooks/inbox/use-process-inbox-to-task", () => ({
    useProcessInboxToTask: () => ({ mutate: mocks.process }),
    todayISO: () => "2026-09-23",
    tomorrowISO: () => "2026-09-24",
}));
vi.mock("../../../app/hooks/inbox/use-capture-actions", () => ({
    useCaptureActions: () => ({ setStatus: mocks.status }),
}));
vi.mock("../../../app/hooks/inbox/use-thought-parse", () => ({
    useThoughtParse: () => ({
        cleanedTitle: "Dentist",
        tagIds: [],
        fields: {},
        scheduledStart: "2026-09-24T15:00:00.000Z",
    }),
}));
vi.mock("../../../app/hooks/projects/use-projects", () => ({ useProjects: () => ({ data: [] }) }));
vi.mock("../../../app/hooks/sections/use-sections", () => ({ useSections: () => ({ data: [] }) }));
vi.mock("../../../app/hooks/tasks/use-update-task", () => ({ useUpdateTask: () => ({ mutate: vi.fn() }) }));
vi.mock("../../../app/hooks/tags/use-tags", () => ({ useTags: () => ({ data: [] }) }));
vi.mock("../../../app/hooks/tags/use-task-tags", () => ({ useAddTaskTag: () => ({ mutate: vi.fn() }) }));
vi.mock("../../../app/hooks/inbox/use-update-inbox-item", () => ({ useUpdateInboxItem: () => ({ mutate: vi.fn() }) }));
vi.mock("../../../app/hooks/core/use-settings", () => ({ useSettings: () => ({ data: null }) }));
vi.mock("../../../app/hooks/inbox/use-create-inbox-item", () => ({ useCreateInboxItem: () => ({ mutate: vi.fn() }) }));
vi.mock("../../../app/hooks/inbox/use-delete-inbox-item", () => ({ useDeleteInboxItem: () => ({ mutate: vi.fn() }) }));
stubTouch(false);
vi.mock("../../../app/components/holding/PlaceSheet", () => ({
    PlaceDraggable: ({ children }: any) => children,
    usePlaceTask: () => vi.fn(),
}));
vi.mock("../../../app/components/primitives/Tooltip", () => ({ Tip: ({ children }: any) => children }));
const item = {
    id: "10000000-0000-4000-8000-000000000001",
    rawText: "Dentist tomorrow at 3pm",
    captureStatus: "clarifying",
    createdAt: new Date().toISOString(),
} as InboxItem;
beforeEach(() => {
    vi.clearAllMocks();
    mocks.status.mockResolvedValue(undefined);
});
it("runs focused row shortcuts, with explicit no-day fields and completion", () => {
    const open = vi.fn(),
        select = vi.fn();
    render(<CaptureRow item={item} lightest="2026-09-25" onOpen={open} onToggleSelection={select} />);
    const row = screen.getByRole("article");
    row.focus();
    fireEvent.keyDown(row, { key: "2" });
    expect(mocks.process).toHaveBeenLastCalledWith(expect.objectContaining({ scheduledDay: "2026-09-24" }));
    fireEvent.keyDown(row, { key: "3" });
    expect(mocks.process).toHaveBeenLastCalledWith(
        expect.objectContaining({ dueDate: null, scheduledStart: null, scheduledEnd: null }),
    );
    fireEvent.keyDown(row, { key: "x" });
    expect(mocks.process).toHaveBeenLastCalledWith(expect.objectContaining({ complete: true }));
    fireEvent.keyDown(row, { key: "Enter" });
    expect(open).toHaveBeenCalledOnce();
    fireEvent.keyDown(row, { key: " " });
    expect(select).toHaveBeenCalledOnce();
    fireEvent.keyDown(row, { key: "Backspace" });
    expect(mocks.status).toHaveBeenCalledWith(item, "discarded");
});
it("lets Enter activate a nested button without opening details too", () => {
    const open = vi.fn();
    render(<CaptureRow item={item} lightest="2026-09-25" onOpen={open} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "Tick off thought" }), { key: "Enter" });
    expect(open).not.toHaveBeenCalled();
});
it("leaves browser shortcuts alone", () => {
    render(<CaptureRow item={item} lightest="2026-09-25" onOpen={vi.fn()} />);
    const row = screen.getByRole("article");
    fireEvent.keyDown(row, { key: "1", metaKey: true });
    fireEvent.keyDown(row, { key: "x", ctrlKey: true });
    expect(mocks.process).not.toHaveBeenCalled();
});
