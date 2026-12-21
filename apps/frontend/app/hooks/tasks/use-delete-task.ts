import { unwrapResponse } from "../../lib/api/helpers";
import { taskCache } from "./optimistic-helpers";
import { removeTaskFromCaches } from "../../lib/api/cache-sync";
import { useCacheMutation } from "../core/use-cache-mutation";

export function useDeleteTask() {
    return useCacheMutation({
        cache: taskCache,
        queue: (id: string) => ({ type: "delete_task", id }),
        send: async (client, id) => unwrapResponse(await client.api.tasks[":id"].$delete({ param: { id } })),
        edit: (id, queryClient) => taskCache.edit(queryClient, (items) => items.filter((t) => t.id !== id)),
        onSuccess: (_task, id, queryClient) => removeTaskFromCaches(queryClient, id),
        failure: "Couldn't delete task",
        refetch: "failed",
    });
}

export function useEmptyTrash() {
    return useCacheMutation({
        cache: taskCache,
        send: async (client, _input: void) => unwrapResponse(await client.api.tasks.trash.$delete()),
        edit: (_input, queryClient) =>
            taskCache.edit(queryClient, (items) => items.filter((t) => t.state !== "ARCHIVED")),
        failure: "Couldn't empty Trash",
    });
}
