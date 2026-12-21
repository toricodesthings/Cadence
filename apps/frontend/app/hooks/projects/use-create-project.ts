import { unwrapResponse } from "../../lib/api/helpers";
import { queryKeys } from "../../lib/api/query-keys";
import type { Project, CreateProjectInput } from "@cadence/contracts/project";
import { reconcileProjectInCaches } from "../../lib/api/cache-sync";
import { clientIdFor } from "../../lib/api/optimistic-id";
import { transformListCache } from "../../lib/api/cache-guards";
import { projectCache } from "./optimistic-helpers";
import { useCacheMutation } from "../core/use-cache-mutation";

export function useCreateProject() {
    return useCacheMutation({
        cache: projectCache,
        queue: (input: CreateProjectInput) => ({
            type: "create_project",
            payload: { ...input, id: clientIdFor(input) },
        }),
        send: async (client, input) => {
            const id = clientIdFor(input);
            return unwrapResponse(
                await client.api.projects.$post({ json: { ...input, id } }, { headers: { "Idempotency-Key": id } }),
            );
        },
        edit: async (input, queryClient) => {
            await projectCache.cancel(queryClient);
            const snapshot = projectCache.snapshot(queryClient);

            const optimisticProject: Project = {
                id: clientIdFor(input),
                userId: "",
                name: input.name,
                colorAccent: input.colorAccent || "luminous-amber",
                emoji: input.emoji || null,
                access: "owner",
                members: [],
                createdAt: new Date().toISOString(),
            };

            queryClient.setQueriesData<Project[]>({ queryKey: queryKeys.projects.all }, (old) =>
                transformListCache(old, (items) => [...items, optimisticProject], { initialize: true }),
            );

            return { snapshot, optimisticId: optimisticProject.id };
        },

        onSuccess: (project, _input, queryClient, context) => {
            if (project) reconcileProjectInCaches(queryClient, project, context?.optimisticId);
        },
        failure: "Couldn't create list",
    });
}
