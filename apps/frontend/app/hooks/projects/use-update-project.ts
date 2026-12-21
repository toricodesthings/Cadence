import { unwrapResponse } from "../../lib/api/helpers";
import { reconcileProjectInCaches } from "../../lib/api/cache-sync";
import { projectCache } from "./optimistic-helpers";
import { useCacheMutation } from "../core/use-cache-mutation";

type ProjectUpdate = { id: string; name?: string; colorAccent?: string; emoji?: string | null };

export function useUpdateProject() {
    return useCacheMutation({
        cache: projectCache,
        queue: ({ id, ...payload }: ProjectUpdate) => ({ type: "update_project", id, payload }),
        send: async (client, { id, ...updates }) =>
            unwrapResponse(await client.api.projects[":id"].$patch({ param: { id }, json: updates })),
        edit: ({ id, ...updates }, queryClient) =>
            projectCache.edit(queryClient, (items) => items.map((p) => (p.id === id ? { ...p, ...updates } : p))),
        onSuccess: (project, _input, queryClient) => {
            if (project) reconcileProjectInCaches(queryClient, project);
        },
        failure: "Couldn't update list",
    });
}
