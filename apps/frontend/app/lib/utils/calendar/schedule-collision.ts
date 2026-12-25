import { closestCorners, pointerWithin, type CollisionDetection } from "@dnd-kit/core";
import {
    CALENDAR_COLUMN_DROP_PREFIX,
    CALENDAR_SLOT_COUNT,
    CALENDAR_SLOT_MINUTES,
    buildCalendarTimedDropId,
} from "./calendar-dnd";
import { SLOT_PX } from "./calendar-utils";

const nearestToPointer: CollisionDetection = ({ droppableContainers, droppableRects, pointerCoordinates, ...rest }) => {
    if (!pointerCoordinates)
        return closestCorners({ droppableContainers, droppableRects, pointerCoordinates, ...rest });
    const { x, y } = pointerCoordinates;
    return droppableContainers
        .flatMap((droppableContainer) => {
            const rect = droppableRects.get(droppableContainer.id);
            if (!rect) return [];
            const value = Math.hypot(
                Math.max(rect.left - x, 0, x - rect.right),
                Math.max(rect.top - y, 0, y - rect.bottom),
            );
            return [{ id: droppableContainer.id, data: { droppableContainer, value } }];
        })
        .sort((a, b) => a.data.value - b.data.value);
};

function slotMinutes(offset: number) {
    return Math.min(CALENDAR_SLOT_COUNT - 1, Math.max(0, Math.floor(offset / SLOT_PX))) * CALENDAR_SLOT_MINUTES;
}

const rawHits: CollisionDetection = (args) => {
    const hits = pointerWithin(args);
    if (hits.length > 0) return hits;
    const timed = args.droppableContainers.some(({ id }) => String(id).startsWith(CALENDAR_COLUMN_DROP_PREFIX));
    return timed ? nearestToPointer(args) : closestCorners(args);
};

export const scheduleCollision: CollisionDetection = (args) => {
    const hits = rawHits(args);
    const [first, ...others] = hits;
    const id = String(first?.id);
    const rect = args.droppableRects.get(id);
    if (!rect || !id.startsWith(CALENDAR_COLUMN_DROP_PREFIX)) return hits;
    const minutes = slotMinutes((args.pointerCoordinates?.y ?? args.collisionRect.top) - rect.top);
    const dropId = buildCalendarTimedDropId(id.slice(CALENDAR_COLUMN_DROP_PREFIX.length), minutes);
    return [{ ...first!, data: { ...first!.data, dropId } }, ...others];
};
