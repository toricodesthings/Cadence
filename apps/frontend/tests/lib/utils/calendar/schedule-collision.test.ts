import { describe, expect, it } from "vitest";
import { SLOT_PX } from "../../../../app/lib/utils/calendar/calendar-utils";
import { scheduleCollision } from "../../../../app/lib/utils/calendar/schedule-collision";

const rect = (left: number, top: number, width: number, height: number) => ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
});

function over(pointer: { x: number; y: number }) {
    const rects = new Map([
        ["column-2026-11-02", rect(100, -200, 100, 2304)],
        ["allday-2026-11-03", rect(200, 0, 100, 40)],
    ]);
    const hit = scheduleCollision({
        droppableContainers: [...rects.keys()].map((id) => ({ id })),
        droppableRects: rects,
        pointerCoordinates: pointer,
        collisionRect: rect(pointer.x, pointer.y, 10, 10),
    } as never)[0]!;
    return hit.data?.dropId ?? hit.id;
}

describe("scheduleCollision", () => {
    it("turns a column hit into the quarter hour under the pointer", () => {
        expect(over({ x: 150, y: -200 + 37 * SLOT_PX + 5 })).toBe("slot-2026-11-02__555");
    });

    it("clamps to the column's first and last slot when the pointer is outside it", () => {
        expect(over({ x: 90, y: -500 })).toBe("slot-2026-11-02__0");
        expect(over({ x: 90, y: 90_000 })).toBe("slot-2026-11-02__1425");
    });

    it("leaves other drop targets as they are", () => {
        expect(over({ x: 250, y: 20 })).toBe("allday-2026-11-03");
    });
});
