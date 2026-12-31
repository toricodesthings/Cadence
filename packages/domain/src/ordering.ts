import { DomainError } from "./errors";

export const ORDER_INDEX_GAP = 1024;

export type TaskPlacement = { to: "top" | "bottom" } | { beforeTaskId: string } | { afterTaskId: string };

export function placementBounds(
    siblings: readonly { id: string; orderIndex: number }[],
    placement: TaskPlacement,
): [number | undefined, number | undefined] {
    if ("to" in placement) {
        return placement.to === "top" ? [undefined, siblings[0]?.orderIndex] : [siblings.at(-1)?.orderIndex, undefined];
    }
    const anchorId = "beforeTaskId" in placement ? placement.beforeTaskId : placement.afterTaskId;
    const at = siblings.findIndex((row) => row.id === anchorId);
    if (at === -1)
        throw new DomainError(
            "VALIDATION_ERROR",
            "The task to place next to must be another open task in the same list",
            400,
        );
    return "beforeTaskId" in placement
        ? [siblings[at - 1]?.orderIndex, siblings[at].orderIndex]
        : [siblings[at].orderIndex, siblings[at + 1]?.orderIndex];
}

export function computePlacementIndices(
    siblings: readonly { id: string; orderIndex: number }[],
    count: number,
    placement: TaskPlacement,
): number[] {
    const [lo, hi] = placementBounds(siblings, placement);
    return Array.from({ length: count }, (_, i) =>
        lo !== undefined && hi !== undefined
            ? lo + ((hi - lo) * (i + 1)) / (count + 1)
            : lo !== undefined
              ? lo + ORDER_INDEX_GAP * (i + 1)
              : hi !== undefined
                ? hi - ORDER_INDEX_GAP * (count - i)
                : ORDER_INDEX_GAP * i,
    );
}

export function computeNextOrderIndex(indices: number[]): number {
    if (indices.length === 0) return 1;
    return Math.max(...indices) + 1;
}

export function computeMidpointIndex(
    prevIndex: number | undefined,
    nextIndex: number | undefined,
    fallback: number,
): number {
    if (prevIndex !== undefined && nextIndex !== undefined) {
        return (prevIndex + nextIndex) / 2;
    }
    if (prevIndex !== undefined) return prevIndex + 1;
    if (nextIndex !== undefined) return nextIndex - 1;
    return fallback;
}

export function computeGappedOrderIndex(position: number): number {
    return position * ORDER_INDEX_GAP;
}

function midpointAt(items: { order: number }[], at: number): number | null {
    const prev = items[at - 1]?.order;
    const after = items[at + 1]?.order;
    const mid = computeMidpointIndex(prev, after, 0);
    return mid > (prev ?? -Infinity) && mid < (after ?? Infinity) ? mid : null;
}

export function reorderWrites(
    items: { id: string; order: number }[],
    id: string,
    to: number,
): { id: string; order: number }[] {
    const from = items.findIndex((item) => item.id === id);
    if (from < 0 || to < 0 || to >= items.length || from === to) return [];
    const next = [...items];
    next.splice(to, 0, next.splice(from, 1)[0]);
    const mid = midpointAt(next, to);
    if (mid !== null) return [{ id, order: mid }];
    return next
        .map((item, index) => ({ id: item.id, order: computeGappedOrderIndex(index + 1) }))
        .filter((write, index) => next[index].order !== write.order);
}

const SLOT_STEP = 0.001;

export function reorderSlots(current: readonly number[]): number[] {
    const slots: number[] = [];
    for (const value of [...current].sort((a, b) => a - b))
        slots.push(Math.max(value, (slots.at(-1) ?? -Infinity) + SLOT_STEP));
    return slots;
}
