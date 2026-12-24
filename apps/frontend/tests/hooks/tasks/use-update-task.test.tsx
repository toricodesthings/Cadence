import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { makeTask, testQueryClient, withClient } from "../../support/helpers";

const m = vi.hoisted(() => ({ patch: vi.fn() }));

vi.mock("../../../app/hooks/auth/use-api-client", () => ({
    useApiClient: () => ({ api: { tasks: { ":id": { $patch: m.patch } } } }),
}));
vi.mock("../../../app/hooks/core/use-settings", () => ({ useSettings: () => ({ data: undefined }) }));
vi.mock("../../../app/hooks/ai/use-memory", () => ({ useDurationApi: () => ({}) }));
vi.mock("../../../app/hooks/ai/use-duration-guess", () => ({ useDurationGuesser: () => () => null }));

import { useUpdateTask } from "../../../app/hooks/tasks/use-update-task";

const v1 = "2026-10-20T10:00:00.000Z";
const v2 = "2026-10-20T10:00:01.000Z";

describe("useUpdateTask", () => {
    it("sends a second quick edit with the version the first one saved", async () => {
        m.patch.mockImplementation(async () => Response.json({ data: makeTask({ id: "a", updatedAt: v2 }) }));
        const client = testQueryClient();
        client.setQueryData(["tasks", {}], [makeTask({ id: "a", updatedAt: v1 })]);
        const { result } = renderHook(() => useUpdateTask(), { wrapper: withClient(client) });

        await act(() =>
            Promise.all([
                result.current.mutateAsync({ id: "a", title: "One" }),
                result.current.mutateAsync({ id: "a", priority: 2 }),
            ]),
        );

        expect(m.patch.mock.calls.map(([request]) => request.json.expectedUpdatedAt)).toEqual([v1, v2]);
    });
});
