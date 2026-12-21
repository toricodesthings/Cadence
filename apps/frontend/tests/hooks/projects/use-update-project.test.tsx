import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Project } from "@cadence/contracts/project";
import { useDeleteProject } from "../../../app/hooks/projects/use-delete-project";
import { useUpdateProject } from "../../../app/hooks/projects/use-update-project";
import { queryKeys } from "../../../app/lib/api/query-keys";
import { testQueryClient, withClient } from "../../support/helpers";

const { patch, del, message, error } = vi.hoisted(() => ({
    patch: vi.fn(),
    del: vi.fn(),
    message: vi.fn(),
    error: vi.fn(),
}));
vi.mock("../../../app/hooks/auth/use-api-client", () => ({
    useApiClient: () => ({ api: { projects: { ":id": { $patch: patch, $delete: del } } } }),
}));
vi.mock("sonner", () => ({ toast: { message, error } }));

const home: Project = {
    id: "01970000-0000-7000-8000-000000000001",
    userId: "user-1",
    name: "Home",
    colorAccent: "luminous-amber",
    emoji: null,
    access: "owner",
    members: [],
    createdAt: "2026-01-01T00:00:00.000Z",
};

function seeded() {
    const client = testQueryClient();
    client.setQueryData(queryKeys.projects.all, [home]);
    return client;
}

describe("project mutations", () => {
    beforeEach(() => [patch, del, message, error].forEach((fn) => fn.mockReset()));

    it("rolls back a failed rename and says so", async () => {
        const client = seeded();
        let fail!: () => void;
        patch.mockReturnValue(new Promise((resolve) => (fail = () => resolve(new Response("{}", { status: 500 })))));
        const { result } = renderHook(() => useUpdateProject(), { wrapper: withClient(client) });
        act(() => result.current.mutate({ id: home.id, name: "Away" }));
        await waitFor(() => expect(client.getQueryData<Project[]>(queryKeys.projects.all)?.[0].name).toBe("Away"));
        await waitFor(() => expect(patch).toHaveBeenCalled());
        fail();
        await waitFor(() => expect(error).toHaveBeenCalled());
        expect(error.mock.calls[0][0]).toBe("Couldn't update list");
        expect(client.getQueryData<Project[]>(queryKeys.projects.all)?.[0].name).toBe("Home");
    });

    it("restores a list on Undo without an error toast or a request", async () => {
        const client = seeded();
        const { result } = renderHook(() => useDeleteProject(), { wrapper: withClient(client) });
        act(() => result.current.mutate({ id: home.id, name: home.name }));
        await waitFor(() => expect(message).toHaveBeenCalled());
        expect(client.getQueryData<Project[]>(queryKeys.projects.all)).toEqual([]);
        await act(async () => message.mock.calls[0][1].action.onClick());
        await waitFor(() => expect(client.getQueryData<Project[]>(queryKeys.projects.all)).toEqual([home]));
        expect(del).not.toHaveBeenCalled();
        expect(error).not.toHaveBeenCalled();
    });
});
