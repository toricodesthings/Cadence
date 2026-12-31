import type { QueryClient } from "@tanstack/react-query";
import type { OpenTaskState, TaskBatch } from "@cadence/contracts/task";
import type { ApiClient } from "./client";
import { unwrapResponse } from "./helpers";
import { STALE_TIMES } from "./query-keys";
import { REQUEST_TIMEOUT_MS } from "./request-deadline";
import { getWalSnapshot } from "./offline-wal";
import { tasksQueryOptions } from "../../hooks/tasks/use-tasks";
import { buildTasksQuery, type UseTasksFilterInput } from "../utils/task/task-scheduling";

export async function prefetchTaskBatch(
    client: ApiClient,
    queryClient: QueryClient,
    filters: (UseTasksFilterInput & { state: OpenTaskState })[],
    signal: AbortSignal,
) {
    if (getWalSnapshot().some((entry) => entry.status !== "failed")) return;
    const pending = filters
        .map((filter) => ({ filter, options: tasksQueryOptions(client, filter) }))
        .filter(({ options }) => {
            const state = queryClient.getQueryState(options.queryKey);
            return (
                state?.fetchStatus !== "fetching" &&
                state?.fetchStatus !== "paused" &&
                (!state?.data || state.isInvalidated || Date.now() - state.dataUpdatedAt >= STALE_TIMES.OFFLINE_WINDOW)
            );
        });
    if (!pending.length || signal.aborted) return;

    let response: Promise<TaskBatch> | undefined;
    await Promise.all(
        pending.map(({ options }, index) => {
            let batchUsed = false;
            return queryClient
                .query({
                    ...options,
                    staleTime: STALE_TIMES.OFFLINE_WINDOW,
                    retry: false,
                    queryFn: async (context) => {
                        if (batchUsed && typeof options.queryFn === "function") return options.queryFn(context);
                        batchUsed = true;
                        response ??= fetchBatch().then(unwrapResponse);
                        const batch = await response;
                        return batch.lists[index].map((taskIndex) => batch.tasks[taskIndex]);
                    },
                })
                .catch(() => undefined);
        }),
    );

    function fetchBatch() {
        return client.api.tasks.batch.$get(
            {
                query: { queries: JSON.stringify(pending.map(({ filter }) => buildTasksQuery(filter))) },
            },
            { init: { signal: AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]) } },
        );
    }
}
