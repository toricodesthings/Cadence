import { unwrapResponse } from "../../lib/api/helpers";
import type { ApiClient } from "../../lib/api/client";
import { queryKeys } from "../../lib/api/query-keys";
import { transformListCache } from "../../lib/api/cache-guards";
import { taskCache } from "../tasks/optimistic-helpers";
import type { Task } from "@cadence/contracts/task";
import { useCacheMutation } from "../core/use-cache-mutation";

interface TaskTagVars {
    taskId: string;
    tagId: string;
}

function useTaskTagMutation(adding: boolean, request: (client: ApiClient, vars: TaskTagVars) => Promise<unknown>) {
    return useCacheMutation({
        cache: taskCache,
        queue: ({ taskId, tagId }: TaskTagVars) => ({
            type: adding ? "add_task_tag" : "remove_task_tag",
            id: taskId,
            tagId,
        }),
        send: request,
        edit: async ({ taskId, tagId }, queryClient) => {
            await taskCache.cancel(queryClient);
            const snapshot = taskCache.snapshot(queryClient);
            queryClient.setQueriesData<Task[]>({ queryKey: queryKeys.tasks.all }, (old) =>
                transformListCache(old, (items) =>
                    items.map((t) => {
                        if (t.id !== taskId) return t;
                        const rest = (t.tagIds ?? []).filter((id) => id !== tagId);
                        return { ...t, tagIds: adding ? [...rest, tagId] : rest };
                    }),
                ),
            );
            return { snapshot };
        },
        failure: adding ? "Couldn't add tag" : "Couldn't remove tag",
        refetch: "failed",
    });
}

export const useAddTaskTag = () =>
    useTaskTagMutation(true, async (client, { taskId, tagId }) =>
        unwrapResponse(await client.api.tasks[":id"].tags.$post({ param: { id: taskId }, json: { tagId } })),
    );

export const useRemoveTaskTag = () =>
    useTaskTagMutation(false, async (client, { taskId, tagId }) =>
        unwrapResponse(await client.api.tasks[":id"].tags[":tagId"].$delete({ param: { id: taskId, tagId } })),
    );
