import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CreateTaskInput } from "@cadence/contracts/task";
import { buildOptimisticTask, useCreateTask } from "../../../app/hooks/tasks/use-create-task";
import { withClient } from "../../support/helpers";

const post = vi.fn();

vi.mock("../../../app/hooks/auth/use-api-client", () => ({
    useApiClient: () => ({ api: { tasks: { $post: post } } }),
}));
vi.mock("../../../app/hooks/core/use-settings", () => ({ useSettings: () => ({ data: {} }) }));

const bare = { id: "t1", title: "T", orderIndex: 1 } as CreateTaskInput;
const full = {
    ...bare,
    note: "n",
    state: "WAITING",
    projectId: "p",
    tagIds: ["g"],
    sectionId: null,
    scheduledStart: "2026-03-09T10:00:00.000Z",
    scheduledEnd: "2026-03-09T11:00:00.000Z",
    zone: "America/Toronto",
    dueDate: "2026-03-09",
    endDate: "2026-03-10",
    priority: 0,
    isPinned: false,
    reminderAt: "2026-03-09T09:00:00.000Z",
    reminderSilenced: false,
    recurrenceRule: "FREQ=DAILY",
    interactionMode: "task",
    waitingOn: null,
    waitingReminder: null,
    effort: null,
    effortOrigin: "user",
    notBefore: null,
    durationEstimate: null,
    nlp: { raw: "T" },
} as unknown as CreateTaskInput;

describe("useCreateTask", () => {
    afterEach(() => vi.useRealTimers());

    it("fills the optimistic task from the input", () => {
        vi.useFakeTimers({ now: new Date("2026-03-01T00:00:00Z"), toFake: ["Date"] });
        expect([buildOptimisticTask("a", bare), buildOptimisticTask("b", full)]).toMatchInlineSnapshot(`
          [
            {
              "completedAt": null,
              "createdAt": "2026-03-01T00:00:00.000Z",
              "dueDate": null,
              "durationEstimate": null,
              "effort": null,
              "endDate": null,
              "id": "a",
              "interactionMode": "task",
              "isPinned": false,
              "notBefore": null,
              "orderIndex": 1,
              "priority": 0,
              "projectId": null,
              "recurrenceRule": null,
              "reminderAt": null,
              "reminderSilenced": false,
              "scheduledEnd": null,
              "scheduledStart": null,
              "sectionId": null,
              "state": "ACTIVE",
              "tagIds": [],
              "title": "T",
              "updatedAt": "2026-03-01T00:00:00.000Z",
              "userId": "",
              "waitingOn": null,
              "waitingReminder": null,
              "zone": null,
            },
            {
              "completedAt": null,
              "createdAt": "2026-03-01T00:00:00.000Z",
              "dueDate": "2026-03-09",
              "durationEstimate": null,
              "effort": null,
              "endDate": "2026-03-10",
              "id": "b",
              "interactionMode": "task",
              "isPinned": false,
              "notBefore": null,
              "orderIndex": 1,
              "priority": 0,
              "projectId": "p",
              "recurrenceRule": "FREQ=DAILY",
              "reminderAt": "2026-03-09T09:00:00.000Z",
              "reminderSilenced": false,
              "scheduledEnd": "2026-03-09T11:00:00.000Z",
              "scheduledStart": "2026-03-09T10:00:00.000Z",
              "sectionId": null,
              "state": "WAITING",
              "tagIds": [
                "g",
              ],
              "title": "T",
              "updatedAt": "2026-03-01T00:00:00.000Z",
              "userId": "",
              "waitingOn": null,
              "waitingReminder": null,
              "zone": "America/Toronto",
            },
          ]
        `);
    });

    it("sends the same body for bare and full input", async () => {
        post.mockImplementation(async () => Response.json({ data: null }));
        const { result } = renderHook(() => useCreateTask(), { wrapper: withClient() });
        for (const input of [bare, full]) {
            await act(() => result.current.mutateAsync(input));
        }
        await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
        expect(post.mock.calls.map((call) => JSON.stringify(call))).toMatchInlineSnapshot(`
          [
            "[{"json":{"id":"t1","title":"T","orderIndex":1,"state":"ACTIVE"}},{"headers":{"Idempotency-Key":"t1"}}]",
            "[{"json":{"id":"t1","title":"T","orderIndex":1,"note":"n","state":"WAITING","projectId":"p","tagIds":["g"],"sectionId":null,"scheduledStart":"2026-03-09T10:00:00.000Z","scheduledEnd":"2026-03-09T11:00:00.000Z","zone":"America/Toronto","dueDate":"2026-03-09","endDate":"2026-03-10","priority":0,"isPinned":false,"reminderAt":"2026-03-09T09:00:00.000Z","reminderSilenced":false,"recurrenceRule":"FREQ=DAILY","interactionMode":"task","waitingOn":null,"waitingReminder":null,"effort":null,"effortOrigin":"user","notBefore":null,"durationEstimate":null,"nlp":{"raw":"T"}}},{"headers":{"Idempotency-Key":"t1"}}]",
          ]
        `);
    });
});
