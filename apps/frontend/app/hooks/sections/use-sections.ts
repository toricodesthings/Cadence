import { queryOptions, useQueries, useMutation, useQueryClient } from "@tanstack/react-query";
import { useApiClient } from "../auth/use-api-client";
import { useAuthedQuery } from "../auth/use-authed-query";
import { unwrapResponse } from "../../lib/api/helpers";
import type { TaskSection } from "@cadence/contracts/section";
import { queryKeys } from "../../lib/api/query-keys";
import { useAuthState } from "../auth/use-auth-state";
import { transformListCache } from "../../lib/api/cache-guards";
import { clientIdFor } from "../../lib/api/optimistic-id";
import { withOfflineSupport } from "../../lib/api/offline-mutation";
import { isUndone, undoWindow } from "../../lib/utils/undo-toast";
import { toastError } from "../../lib/utils/error-toast";
import { createOptimisticHelpers } from "../../lib/api/optimistic-factory";
import { taskCache } from "../tasks/optimistic-helpers";

const sectionCache = (projectId?: string | null) =>
    createOptimisticHelpers<TaskSection>([queryKeys.sections(projectId)]);

function useSectionWrite(projectId?: string | null) {
    const client = useApiClient();
    const queryClient = useQueryClient();
    const cache = sectionCache(projectId);
    const ends = {
        onError: (_err: unknown, _input: unknown, context?: { snapshot: ReturnType<typeof cache.snapshot> }) =>
            context && cache.rollback(queryClient, context.snapshot),
        onSettled: (data: unknown, error: unknown) => cache.settle(queryClient, data, error),
    };
    return { client, queryClient, cache, ends };
}

const byOrder = (items: TaskSection[]) => items.sort((a, b) => a.orderIndex - b.orderIndex);

export function useSections(projectId?: string | null) {
    return useAuthedQuery((client) =>
        queryOptions({
            queryKey: queryKeys.sections(projectId),
            queryFn: async () =>
                unwrapResponse(await client.api.sections.$get({ query: projectId ? { projectId } : {} })),
        }),
    );
}

export function useAllSections(projectIds: string[], enabled = true): TaskSection[] {
    const client = useApiClient();
    const { authReady, isAuthenticated } = useAuthState();
    return useQueries({
        queries: projectIds.map((projectId) => ({
            queryKey: queryKeys.sections(projectId),
            enabled: enabled && authReady && isAuthenticated,
            queryFn: async () => unwrapResponse(await client.api.sections.$get({ query: { projectId } })),
        })),
        combine: (results) => results.flatMap((r) => (r.data ?? []) as TaskSection[]),
    });
}

export function useCreateSection(projectId?: string | null) {
    const { client, queryClient, cache, ends } = useSectionWrite(projectId);

    return useMutation({
        mutationFn: withOfflineSupport<{ name: string; orderIndex: number }, TaskSection>(
            (input) => ({
                type: "create_section",
                payload: { ...input, id: clientIdFor(input), projectId: projectId ?? null },
            }),
            async (input) => {
                const id = clientIdFor(input);
                const res = await client.api.sections.$post(
                    { json: { ...input, id, projectId: projectId ?? null } },
                    { headers: { "Idempotency-Key": id } },
                );
                return unwrapResponse(res);
            },
        ),
        onMutate: async (newSection) => {
            const optimistic: TaskSection = {
                id: clientIdFor(newSection),
                userId: "",
                projectId: projectId ?? null,
                name: newSection.name,
                orderIndex: newSection.orderIndex,
                createdBy: null,
                createdAt: new Date().toISOString(),
            };
            await cache.cancel(queryClient);
            const snapshot = cache.snapshot(queryClient);
            queryClient.setQueryData<TaskSection[]>(queryKeys.sections(projectId), (old) =>
                transformListCache(old, (items) => byOrder([...items, optimistic]), { initialize: true }),
            );
            return { snapshot };
        },
        ...ends,
    });
}

export function useUpdateSection(projectId?: string | null) {
    const { client, queryClient, cache, ends } = useSectionWrite(projectId);

    return useMutation({
        mutationFn: withOfflineSupport<{ id: string; name?: string; orderIndex?: number }, TaskSection>(
            ({ id, ...payload }) => ({ type: "update_section", id, payload }),
            async ({ id, ...updates }) =>
                unwrapResponse(await client.api.sections[":id"].$patch({ param: { id }, json: updates })),
        ),
        onMutate: (variables) =>
            cache.edit(queryClient, (items) =>
                byOrder(items.map((s) => (s.id === variables.id ? { ...s, ...variables } : s))),
            ),
        ...ends,
    });
}

export function useDeleteSection(projectId?: string | null) {
    const { client, queryClient, cache } = useSectionWrite(projectId);

    return useMutation({
        mutationFn: async ({ id, name }: { id: string; name: string }) => {
            await undoWindow(`Deleted ${name}`, { description: "Its tasks stay in the list." });
            const res = await client.api.sections[":id"].$delete({
                param: { id },
            });
            if (!res.ok) throw new Error("Failed to delete section");
        },
        onMutate: async ({ id }) => {
            const sections = await cache.edit(queryClient, (items) => byOrder(items.filter((s) => s.id !== id)));
            const tasks = await taskCache.edit(queryClient, (items) =>
                items.map((t) => (t.sectionId === id ? { ...t, sectionId: null } : t)),
            );
            return { previous: sections.snapshot, previousTasks: tasks.snapshot };
        },
        onError: (err, _input, context) => {
            if (context) cache.rollback(queryClient, context.previous);
            if (context) taskCache.rollback(queryClient, context.previousTasks);
            if (!isUndone(err)) toastError(err, "Couldn't delete section");
        },
        onSettled: () => {
            void cache.invalidate(queryClient);
            void taskCache.invalidate(queryClient);
        },
    });
}
