import { isLocalDate } from "@cadence/domain/time";
import { useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../../../lib/api/query-keys";
import { formatShortDate, formatShortDateTime } from "../../../lib/utils/date-format";
import type { Task } from "@cadence/contracts/task";
import type { Habit } from "@cadence/contracts/habit";
import type { Tag } from "@cadence/contracts/tag";
import type { TaskSection } from "@cadence/contracts/section";
import type { InboxItem } from "@cadence/contracts/inbox";

function useCacheFinder<T extends { id: string }>(queryKey: readonly unknown[]) {
    const queryClient = useQueryClient();
    return (id: string): T | undefined => {
        for (const [, rows] of queryClient.getQueriesData<T[]>({ queryKey })) {
            const found = Array.isArray(rows) ? rows.find((row) => row.id === id) : undefined;
            if (found) return found;
        }
        return undefined;
    };
}

export const useTaskLookup = () => useCacheFinder<Task>(queryKeys.tasks.all);

export function useTaskTitleLookup() {
    const lookup = useTaskLookup();
    return (id: string): string => lookup(id)?.title ?? `Task ${id.slice(0, 6)}`;
}

export function useTagsLookup() {
    const queryClient = useQueryClient();
    return (ids: string[]): Tag[] => {
        const all = queryClient.getQueryData<Tag[]>(queryKeys.tags.all) ?? [];
        return ids.flatMap((id) => all.find((t) => t.id === id) ?? []);
    };
}

export const useSectionLookup = () => useCacheFinder<TaskSection>(["sections"]);

export const useCaptureLookup = () => useCacheFinder<InboxItem>(queryKeys.inbox.all);

export const useHabitLookup = () => useCacheFinder<Habit>(queryKeys.habits.all);

export function formatWhen(value?: string | null): string | null {
    if (!value) return null;
    if (isLocalDate(value)) return formatShortDate(value);
    return Number.isNaN(Date.parse(value)) ? null : formatShortDateTime(value);
}
