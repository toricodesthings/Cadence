import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { useConvertRepeat } from "../../../app/hooks/habits/use-convert-repeat";
import { makeTask, withClient } from "../../support/helpers";

const mocks = vi.hoisted(() => ({
    patchTask: vi.fn(),
    deleteHabit: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: mocks.success, error: mocks.error } }));
vi.mock("../../../app/hooks/auth/use-api-client", () => ({
    useApiClient: () => ({
        api: { tasks: { ":id": { $patch: mocks.patchTask } }, habits: { ":id": { $delete: mocks.deleteHabit } } },
    }),
}));
vi.mock("../../../app/hooks/tasks/use-create-task", () => ({ useCreateTask: () => ({ mutateAsync: vi.fn() }) }));
vi.mock("../../../app/hooks/habits/use-create-habit", () => ({
    useCreateHabit: () => ({ mutateAsync: () => Promise.resolve({ id: "new-routine" }) }),
}));

const ok = () => Response.json({ data: null });
const refused = () => Response.json({ error: { code: "INTERNAL_ERROR", message: "down" } }, { status: 500 });
const task = makeTask({ id: "t1", title: "Stretch", recurrenceRule: "FREQ=DAILY" });
const convert = () => renderHook(() => useConvertRepeat(), { wrapper: withClient() }).result.current;

beforeEach(() => vi.clearAllMocks());

test("an undo the server refuses says so and keeps the new routine", async () => {
    mocks.patchTask.mockResolvedValueOnce(ok()).mockResolvedValueOnce(refused());
    const { taskToRoutine } = convert();
    await act(() => taskToRoutine(task));
    act(() => mocks.success.mock.calls[0][1].action.onClick());
    await waitFor(() => expect(mocks.error).toHaveBeenCalledOnce());
    expect(mocks.deleteHabit).not.toHaveBeenCalled();
});

test("a conversion the server refuses is never reported as done", async () => {
    mocks.patchTask.mockResolvedValueOnce(refused());
    const { taskToRoutine } = convert();
    await act(() => expect(taskToRoutine(task)).rejects.toThrow("down"));
    expect(mocks.success).not.toHaveBeenCalled();
});
