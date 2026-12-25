import { unwrapResponse } from "../../lib/api/helpers";
import { taskCache } from "./optimistic-helpers";
import type { Task } from "@cadence/contracts/task";
import { reconcileTaskInCaches } from "../../lib/api/cache-sync";
import { transformListCache } from "../../lib/api/cache-guards";
import { useCacheMutation } from "../core/use-cache-mutation";

type Reorder = { id: string; orderIndex: number; orderedTaskIds: string[] };

export function useReorderTask() {
    return useCacheMutation({
        cache: taskCache,
        queue: ({ id, orderIndex, orderedTaskIds }: Reorder) => ({
            type: "reorder_task",
            id,
            payload: { orderIndex, orderedTaskIds },
        }),
        send: async (client, { id, orderIndex, orderedTaskIds }: Reorder) => {
            const res = await client.api.tasks[":id"].reorder.$patch({
                param: { id },
                json: { orderIndex, orderedTaskIds },
            });
            return unwrapResponse(res) as Promise<Task>;
        },
        edit: async ({ id, orderIndex, orderedTaskIds }, queryClient) => {
            await taskCache.cancel(queryClient);
            const snapshot = taskCache.snapshot(queryClient);
            const rank = new Map(orderedTaskIds.map((taskId, index) => [taskId, index] as const));

            queryClient.setQueriesData<Task[]>({ queryKey: ["tasks"] }, (old) =>
                transformListCache(old, (items) => {
                    const reorderedSubset = items
                        .filter((task) => rank.has(task.id))
                        .map((task) => (task.id === id ? { ...task, orderIndex } : task))
                        .sort(
                            (a, b) =>
                                (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
                                (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER),
                        );

                    let subsetIndex = 0;

                    return items.map((task) => {
                        if (!rank.has(task.id)) {
                            return task.id === id ? { ...task, orderIndex } : task;
                        }

                        const nextTask = reorderedSubset[subsetIndex];
                        subsetIndex += 1;
                        return nextTask ?? task;
                    });
                }),
            );
            return { snapshot };
        },
        onSuccess: (task, _input, queryClient) => {
            if (task) reconcileTaskInCaches(queryClient, task);
        },
        failure: "Couldn't reorder task",
        refetch: "failed",
    });
}
