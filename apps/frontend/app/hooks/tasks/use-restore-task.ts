import { unwrapResponse } from "../../lib/api/helpers";
import { taskCache } from "./optimistic-helpers";
import type { Task } from "@cadence/contracts/task";
import { toast } from "sonner";
import { transformListCache } from "../../lib/api/cache-guards";
import { queryKeys } from "../../lib/api/query-keys";
import { openTaskDetails } from "../../lib/actions/task-details";
import { reconcileTaskInCaches } from "../../lib/api/cache-sync";
import { useCacheMutation } from "../core/use-cache-mutation";

export function useRestoreTask(options?: { showSuccessToast?: boolean; openDetailsOnSuccess?: boolean }) {
    const showSuccessToast = options?.showSuccessToast ?? true;

    return useCacheMutation({
        cache: taskCache,
        queue: (id: string) => ({ type: "update_task", id, payload: { state: "ACTIVE" } }),
        send: async (client, id) =>
            unwrapResponse(await client.api.tasks[":id"].$patch({ param: { id }, json: { state: "ACTIVE" } })),
        edit: async (id, queryClient) => {
            await taskCache.cancel(queryClient);
            const snapshot = taskCache.snapshot(queryClient);
            const trashed = snapshot
                .flatMap(([, list]) => (Array.isArray(list) ? (list as Task[]) : []))
                .find((t) => t.id === id);

            queryClient.setQueriesData<Task[]>({ queryKey: queryKeys.tasks.all }, (old) =>
                transformListCache(old, (items) => items.filter((t) => t.id !== id)),
            );

            return { snapshot, trashed };
        },
        onSuccess: (task, id, queryClient, context) => {
            const restored = task ?? (context?.trashed && { ...context.trashed, state: "ACTIVE" as const });
            if (restored) reconcileTaskInCaches(queryClient, restored);
            if (options?.openDetailsOnSuccess) openTaskDetails(id);
            if (showSuccessToast) toast.success("Task restored");
        },
        failure: "Couldn't restore task",
        refetch: "failed",
    });
}
