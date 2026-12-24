import type { Task } from "@cadence/contracts/task";

type Drag = {
    active: { rect: { current: { translated: { top: number } | null } } };
    over: { id: string | number; rect: { top: number; height: number }; data: { current?: Record<string, unknown> } };
    draggedTask: Task;
    tasks: Task[];
    sectionTaskMap: Map<string, Task[]>;
    ungroupedTasks: Task[];
};

type Drop = { sectionId: string | null; orderIndex: number };

const tasksIn = (sectionId: string | null, { sectionTaskMap, ungroupedTasks }: Drag) =>
    (sectionId ? sectionTaskMap.get(sectionId) : ungroupedTasks) || [];

function dropOnColumn(drag: Drag, overSectionId: string): Drop | null {
    const sectionId = overSectionId === "ungrouped" ? null : overSectionId;
    const targetTasks = tasksIn(sectionId, drag);
    const orderIndex = targetTasks.length > 0 ? Math.max(...targetTasks.map((t) => t.orderIndex || 0)) + 1000 : 1000;
    return drag.draggedTask.sectionId !== sectionId ? { sectionId, orderIndex } : null;
}

function orderNextTo(sorted: Task[], overTask: Task, overIndex: number, isBelow: boolean) {
    const order = overTask.orderIndex || 0;
    const step = isBelow ? 2000 : -2000;
    const neighbour = sorted[overIndex + (isBelow ? 1 : -1)];
    const neighbourOrder = neighbour ? neighbour.orderIndex || order + step : order + step;
    return (order + neighbourOrder) / 2;
}

function dropOnTask(drag: Drag): Drop | null {
    const { active, over, draggedTask, tasks } = drag;
    const overTask = tasks.find((t) => t.id === over.id);
    if (!overTask) return null;
    const sectionId = overTask.sectionId || null;
    const sorted = [...tasksIn(sectionId, drag)].sort((a, b) => (a.orderIndex || 0) - (b.orderIndex || 0));
    const overIndex = sorted.findIndex((t) => t.id === over.id);
    const activeRect = active.rect.current.translated;
    const isBelow = Boolean(activeRect && activeRect.top > over.rect.top + over.rect.height / 2);
    const orderIndex = orderNextTo(sorted, overTask, overIndex, isBelow);
    const moved = draggedTask.sectionId !== sectionId || Math.abs(draggedTask.orderIndex - orderIndex) > 0.001;
    return moved ? { sectionId, orderIndex } : null;
}

export function resolveDrop(drag: Drag): Drop | null {
    const overData = drag.over.data.current;
    return overData?.type === "Column" ? dropOnColumn(drag, (overData.section as { id: string }).id) : dropOnTask(drag);
}
