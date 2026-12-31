import type { QueryFilters } from "@tanstack/react-query";
import { unwrapResponse } from "../../lib/api/helpers";
import { habitCache } from "./optimistic-helpers";
import { isLastWrite } from "../../lib/api/write-gate";
import type { Habit, UpdateHabit } from "@cadence/contracts/habit";
import { reconcileHabitInCaches } from "../../lib/api/cache-sync";
import { transformListCache } from "../../lib/api/cache-guards";
import { queryKeys } from "../../lib/api/query-keys";
import { useCacheMutation } from "../core/use-cache-mutation";

export function useUpdateHabit() {
    return useCacheMutation({
        cache: habitCache,
        scope: { id: "habit-updates" },
        queue: ({ id, ...patch }: UpdateHabit & { id: string }) => ({ type: "update_habit", id, payload: patch }),
        send: async (client, { id, ...patch }) =>
            unwrapResponse(await client.api.habits[":id"].$patch({ param: { id }, json: patch })),
        edit: async ({ id, ...patch }, queryClient) => {
            await habitCache.cancel(queryClient);
            const snapshot = habitCache.snapshot(queryClient);

            const findIn = (filters: QueryFilters) =>
                queryClient
                    .getQueriesData<Habit[]>(filters)
                    .flatMap(([, data]) => data?.find((h) => h.id === id) ?? [])
                    .at(-1);
            const fullHabit =
                findIn({ queryKey: queryKeys.habits.all, exact: true }) ??
                findIn({ queryKey: queryKeys.habits.weeklyAll });

            const apply = (old: Habit[] | undefined): Habit[] | undefined => {
                return transformListCache(old, (items) => {
                    const exists = items.some((h) => h.id === id);
                    if (patch.archived === false && !exists && fullHabit) {
                        return [{ ...fullHabit, ...patch }, ...items];
                    }
                    return items.map((h) => (h.id === id ? { ...h, ...patch } : h));
                });
            };

            queryClient.setQueriesData<Habit[]>({ queryKey: queryKeys.habits.all, exact: true }, apply);

            queryClient.getQueriesData<Habit[]>({ queryKey: queryKeys.habits.weeklyAll }).forEach(([key, old]) => {
                const archivedFlag = key.at(-1);
                const shouldInclude = patch.archived === undefined || archivedFlag === patch.archived;
                const withoutTarget = transformListCache(old, (items) => items.filter((habit) => habit.id !== id));

                if (!shouldInclude) {
                    queryClient.setQueryData(key, withoutTarget);
                    return;
                }

                queryClient.setQueryData(
                    key,
                    transformListCache(withoutTarget, (items) => {
                        const existing = old?.find((habit) => habit.id === id) || fullHabit;
                        if (!existing) return items;
                        return [...items, { ...existing, ...patch }];
                    }),
                );
            });

            return { snapshot };
        },

        onSuccess: (habit, _input, queryClient) => {
            if (!habit || !isLastWrite(queryClient)) return;
            reconcileHabitInCaches(queryClient, habit);
        },
        failure: "Couldn't update routine",
    });
}
