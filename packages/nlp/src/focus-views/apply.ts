import type { FocusViewDefinition } from "./index.js";
import { addDaysLocal, endOfMonthLocal, weekdayLocal, type LocalDate, type NlpClock } from "../core/index.js";

type FocusTask = {
    state: string;
    projectId: string | null;
    dueDate: LocalDate | null;
    scheduledStart: string | null;
    priority: number;
    effort: number | null;
    durationEstimate?: number | null | undefined;
    waitingOn?: string | null | undefined;
};

function inChosen<T>(chosen: readonly T[], value: T): boolean {
    return chosen.length === 0 || chosen.includes(value);
}

function lacksWhatIsNeeded(task: FocusTask, definition: FocusViewDefinition): boolean {
    const hasDate = Boolean(task.dueDate || task.scheduledStart);
    if (definition.needsDate && hasDate) return false;
    if (definition.needsProject && task.projectId) return false;
    return !(definition.missingStructureOnly && hasDate && task.projectId);
}

function matchesPlacement(task: FocusTask, definition: FocusViewDefinition): boolean {
    if (definition.waitingOnly && task.state !== "WAITING") return false;
    return (
        inChosen(definition.states, task.state) &&
        inChosen(definition.projectIds, task.projectId ?? "") &&
        lacksWhatIsNeeded(task, definition)
    );
}

const inEffort = (effort: number | null, { effortMin, effortMax }: FocusViewDefinition) =>
    effort === null || (effort >= (effortMin ?? -Infinity) && effort <= (effortMax ?? Infinity));

function matchesSize(task: FocusTask, definition: FocusViewDefinition): boolean {
    const { priorityMin, durationMaxMinutes } = definition;
    if (priorityMin !== null && task.priority < priorityMin) return false;
    if (!inEffort(task.effort, definition)) return false;
    return durationMaxMinutes === null || (task.durationEstimate ?? Infinity) <= durationMaxMinutes;
}

function inDueWindow(
    day: LocalDate | null,
    window: NonNullable<FocusViewDefinition["dueWindow"]>,
    today: LocalDate,
): boolean {
    if (!day) return window !== "overdue";
    switch (window) {
        case "overdue":
            return day < today;
        case "today":
            return day <= today;
        case "this_week":
            return day <= addDaysLocal(today, 7 - weekdayLocal(today));
        case "this_month":
            return day <= endOfMonthLocal(today);
    }
}

export function applyFocusView<T extends FocusTask>(
    tasks: T[],
    definition: FocusViewDefinition,
    ctx: { clock: NlpClock; dayOf: (instant: string) => LocalDate },
): T[] {
    const { dueWindow } = definition;
    return tasks.filter(
        (task) =>
            matchesPlacement(task, definition) &&
            matchesSize(task, definition) &&
            (!dueWindow ||
                inDueWindow(
                    task.dueDate ?? (task.scheduledStart ? ctx.dayOf(task.scheduledStart) : null),
                    dueWindow,
                    ctx.clock.today,
                )),
    );
}
