import type { Task } from "@cadence/contracts/task";
import type { QueryClient } from "@tanstack/react-query";
import { queryKeys } from "../api/query-keys";
import { computeNextOrderIndex as nextOrderIndexFromIndices, computeMidpointIndex } from "@cadence/domain/ordering";

export { computeMidpointIndex };

export function computeNextOrderIndex(tasks: Task[]): number {
    return nextOrderIndexFromIndices(tasks.map((t) => t.orderIndex));
}

export function newTaskOrderIndex(siblings: Task[], placement: "top" | "bottom" = "bottom"): number {
    if (placement === "bottom" || siblings.length === 0) return computeNextOrderIndex(siblings);
    return computeMidpointIndex(undefined, Math.min(...siblings.map((t) => t.orderIndex)), 1);
}

export function cachedNextOrderIndex(queryClient: QueryClient): number {
    const lists = queryClient.getQueriesData<Task[]>({ queryKey: queryKeys.tasks.all });
    return computeNextOrderIndex(
        lists.flatMap(([, list]) => (Array.isArray(list) ? list.filter((t) => "orderIndex" in t) : [])),
    );
}

export function nextSectionOrder(sections: ReadonlyArray<{ orderIndex: number }>): number {
    return Math.max(0, ...sections.map((section) => section.orderIndex)) + 1;
}
