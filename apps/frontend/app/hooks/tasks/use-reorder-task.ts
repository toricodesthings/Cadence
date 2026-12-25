import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useApiClient } from "../auth/use-api-client";
import { unwrapResponse } from "../../lib/api/helpers";
import { taskCache } from "./optimistic-helpers";
import type { Task } from "@cadence/contracts/task";
import { reconcileTaskInCaches } from "../../lib/api/cache-sync";
import { transformListCache } from "../../lib/api/cache-guards";
import { withOfflineSupport } from "../../lib/api/offline-mutation";

type ReorderTask = { id: string; orderIndex: number; orderedTaskIds: string[]; onlyMoved?: boolean };

const saved = ({ orderIndex, orderedTaskIds, onlyMoved }: ReorderTask) =>
    onlyMoved ? { orderIndex } : { orderIndex, orderedTaskIds };

export function useReorderTask() {
    const client = useApiClient();
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: withOfflineSupport<ReorderTask, Task>(
            (move) => ({ type: "reorder_task", id: move.id, payload: saved(move) }),
            async (move) => {
                const res = await client.api.tasks[":id"].reorder.$patch({
                    param: { id: move.id },
                    json: saved(move),
                });
                return unwrapResponse(res);
            },
        ),
        onMutate: async ({ id, orderIndex, orderedTaskIds }) => {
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
        onSuccess: (task) => {
            if (!task) return;
            reconcileTaskInCaches(queryClient, task);
        },
        onError: (err, _vars, context) => taskCache.fail(queryClient, err, context, "Couldn't reorder task"),
    });
}
