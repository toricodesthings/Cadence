import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { ApiClient } from "../../lib/api/client";
import type { CacheSnapshot, createOptimisticHelpers } from "../../lib/api/optimistic-factory";
import { withOfflineSupport } from "../../lib/api/offline-mutation";
import type { MutationOp } from "../../lib/api/offline-wal";
import { useApiClient } from "../auth/use-api-client";

type CacheEdit = { snapshot: CacheSnapshot[] };

interface CacheMutation<TInput, TResult, TItem, TContext extends CacheEdit> {
    cache: ReturnType<typeof createOptimisticHelpers<TItem>>;
    send: (client: ApiClient, input: TInput) => Promise<TResult>;
    queue?: (input: TInput) => MutationOp;
    edit?: (input: TInput, queryClient: QueryClient) => Promise<TContext>;
    onSuccess?: (data: TResult | undefined, input: TInput, queryClient: QueryClient, context?: TContext) => void;
    failure: string;
    refetch?: "settled" | "failed";
    scope?: { id: string };
}

export function useCacheMutation<TInput, TResult, TItem, TContext extends CacheEdit = CacheEdit>({
    cache,
    send,
    queue,
    edit,
    onSuccess,
    failure,
    refetch = "settled",
    scope,
}: CacheMutation<TInput, TResult, TItem, TContext>) {
    const client = useApiClient();
    const queryClient = useQueryClient();
    const run = (input: TInput): Promise<TResult | undefined> => send(client, input);

    return useMutation<TResult | undefined, Error, TInput, TContext | undefined>({
        scope,
        mutationFn: queue ? withOfflineSupport(queue, run) : run,
        onMutate: (input) => edit?.(input, queryClient),
        onSuccess: (data, input, context) => onSuccess?.(data, input, queryClient, context),
        onError: (err, _input, context) =>
            refetch === "failed"
                ? cache.fail(queryClient, err, context, failure)
                : cache.undo(queryClient, err, context, failure),
        onSettled: (data, error) => {
            if (refetch === "failed") return;
            if (queue) cache.settle(queryClient, data, error);
            else void cache.invalidate(queryClient);
        },
    });
}
