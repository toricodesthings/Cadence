import { unwrapResponse } from "../../lib/api/helpers";
import { taskCache } from "./optimistic-helpers";
import { reconcileTaskInCaches } from "../../lib/api/cache-sync";
import { useRestoreTask } from "./use-restore-task";
import { toastName, toastUndo } from "../../lib/utils/undo-toast";
import { useCacheMutation } from "../core/use-cache-mutation";

export function useArchiveTask() {
    const restoreTask = useRestoreTask({ showSuccessToast: false, openDetailsOnSuccess: true });

    return useCacheMutation({
        cache: taskCache,
        queue: (id: string) => ({ type: "update_task", id, payload: { state: "ARCHIVED" } }),
        send: async (client, id) =>
            unwrapResponse(await client.api.tasks[":id"].$patch({ param: { id }, json: { state: "ARCHIVED" } })),
        edit: (id, queryClient) =>
            taskCache.edit(queryClient, (items) => items.filter((t) => t.id !== id && t.seriesId !== id)),
        onSuccess: (task, id, queryClient) => {
            if (task) reconcileTaskInCaches(queryClient, task);
            toastUndo("Task moved to Trash", () => restoreTask.mutate(id), {
                description: task ? toastName(task.title) : undefined,
            });
        },
        failure: "Couldn't move task to trash",
        refetch: "failed",
    });
}
