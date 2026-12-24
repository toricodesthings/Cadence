import { describe, expect, it } from "vitest";
import { resolveDrop } from "../../../app/components/kanban/drop-position";

const task = (id: string, sectionId: string | null, orderIndex: number) => ({ id, sectionId, orderIndex });
const tasks = [task("a", "s1", 1000), task("b", "s1", 2000), task("c", null, 500)];

function drop(overId: string, translatedTop: number, column?: string) {
    return resolveDrop({
        active: { rect: { current: { translated: { top: translatedTop } } } },
        over: {
            id: overId,
            rect: { top: 100, height: 40 },
            data: { current: column ? { type: "Column", section: { id: column } } : undefined },
        },
        draggedTask: tasks[2] as never,
        tasks: tasks as never,
        sectionTaskMap: new Map([["s1", tasks.slice(0, 2) as never]]),
        ungroupedTasks: [tasks[2] as never],
    });
}

describe("resolveDrop", () => {
    it("appends to a column, and ignores the column the task is already in", () => {
        expect(drop("s1", 0, "s1")).toEqual({ sectionId: "s1", orderIndex: 3000 });
        expect(drop("ungrouped", 0, "ungrouped")).toBeNull();
    });

    it("places above or below the card it is dropped on", () => {
        expect(drop("b", 90)).toEqual({ sectionId: "s1", orderIndex: 1500 });
        expect(drop("b", 130)).toEqual({ sectionId: "s1", orderIndex: 3000 });
        expect(drop("a", 90)).toEqual({ sectionId: "s1", orderIndex: 0 });
        expect(drop("missing", 90)).toBeNull();
    });
});
