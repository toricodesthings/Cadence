import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useProcessInboxToTask } from "../../../app/hooks/inbox/use-process-inbox-to-task";
import { testQueryClient, withClient } from "../../support/helpers";
import { queryKeys } from "../../../app/lib/api/query-keys";
import type { InboxItem } from "@cadence/contracts/inbox";
import type { Task } from "@cadence/contracts/task";

const inboxProcessMock = vi.fn();

vi.mock("../../../app/hooks/auth/use-api-client", () => ({
    useApiClient: () => ({ api: { inbox: { ":id": { process: { $post: inboxProcessMock } } } } }),
}));

const { toastMessage, toastError } = vi.hoisted(() => ({ toastMessage: vi.fn(), toastError: vi.fn() }));
vi.mock("sonner", () => ({
    toast: { success: vi.fn(), error: toastError, message: toastMessage },
}));

describe("useProcessInboxToTask", () => {
    beforeEach(() => {
        inboxProcessMock.mockReset();
    });

    it("passes through scheduling metadata when placing an inbox item", async () => {
        inboxProcessMock.mockResolvedValue(
            Response.json({ data: { id: "task-2", title: "Meeting notes" } }, { status: 201 }),
        );

        const { result } = renderHook(() => useProcessInboxToTask(), { wrapper: withClient() });

        result.current.mutate({
            inboxItemId: "10000000-0000-4000-8000-000000000002",
            rawText: "Meeting notes",
            dueDate: "2026-03-27",
            scheduledStart: "2026-03-27T15:30:00.000Z",
            scheduledEnd: "2026-03-27T16:00:00.000Z",
            priority: 2,
        });

        await waitFor(() => expect(result.current.isSuccess).toBe(true));

        expect(inboxProcessMock).toHaveBeenCalledOnce();
        expect(inboxProcessMock).toHaveBeenCalledWith({
            param: { id: "10000000-0000-4000-8000-000000000002" },
            json: expect.objectContaining({
                title: "Meeting notes",
                dueDate: "2026-03-27",
                scheduledStart: "2026-03-27T15:30:00.000Z",
                scheduledEnd: "2026-03-27T16:00:00.000Z",
                priority: 2,
            }),
        });
    });

    it("puts the capture back, drops the task and says so when the server refuses", async () => {
        const { promise, resolve } = Promise.withResolvers<Response>();
        inboxProcessMock.mockReturnValue(promise);
        const client = testQueryClient();
        const capture = { id: "10000000-0000-4000-8000-000000000003", rawText: "Broken" } as InboxItem;
        const tasksKey = [...queryKeys.tasks.all, { state: "ACTIVE", hasNoProject: true, hasNoDate: true }];
        client.setQueryData(queryKeys.inbox.all, [capture]);
        client.setQueryData<Task[]>(tasksKey, []);

        const { result } = renderHook(() => useProcessInboxToTask(), { wrapper: withClient(client) });
        result.current.mutate({ inboxItemId: capture.id, rawText: "Broken" });
        await waitFor(() => expect(client.getQueryData<Task[]>(tasksKey)).toHaveLength(1));
        expect(client.getQueryData(queryKeys.inbox.all)).toEqual([]);

        resolve(Response.json({ error: { message: "Server error" } }, { status: 500 }));
        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(client.getQueryData(queryKeys.inbox.all)).toEqual([capture]);
        expect(client.getQueryData(tasksKey)).toEqual([]);
        expect(toastError).toHaveBeenCalledWith("Couldn't process capture", expect.anything());
    });
    it("shows the task in its list at once, then names it in the toast with where it went", async () => {
        const { promise, resolve } = Promise.withResolvers<Response>();
        inboxProcessMock.mockReturnValue(promise);
        const client = testQueryClient();
        const key = [...queryKeys.tasks.all, { state: "ACTIVE", hasNoProject: true, hasNoDate: true }];
        client.setQueryData<Task[]>(key, []);

        const { result } = renderHook(() => useProcessInboxToTask(), { wrapper: withClient(client) });
        result.current.mutate({ inboxItemId: "10000000-0000-4000-8000-000000000004", rawText: "Call Maya" });

        await waitFor(() => expect(client.getQueryData<Task[]>(key)?.map((task) => task.title)).toEqual(["Call Maya"]));

        resolve(
            Response.json(
                {
                    data: {
                        id: "task-4",
                        title: "Call Maya",
                        state: "ACTIVE",
                        projectId: null,
                        dueDate: null,
                        scheduledStart: null,
                    },
                },
                { status: 201 },
            ),
        );
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(client.getQueryData<Task[]>(key)?.map((task) => task.id)).toEqual(["task-4"]);
        expect(toastMessage).toHaveBeenCalledWith("Call Maya", expect.objectContaining({ description: "No day yet" }));
    });
});
