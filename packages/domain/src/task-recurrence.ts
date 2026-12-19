import {
    addDays,
    dayOf,
    daysBetween,
    expandSeries,
    parseRecurrenceRule,
    nextOccurrence,
    type Instant,
    type SeriesStart,
    type LocalDate,
    type Zone,
} from "./time";

export interface ScheduleScopeFilters {
    from?: LocalDate;
    to?: LocalDate;
    limit?: number;
    offset?: number;
}

interface TaskRow {
    id: string;
    title: string;
    dueDate: LocalDate | null;
    endDate: LocalDate | null;
    scheduledStart: Instant | null;
    scheduledEnd: Instant | null;
    zone: Zone | null;
    durationEstimate: number | null;
    recurrenceRule: string | null;
    interactionMode: "task" | "timetable";
    orderIndex: number;
    isPinned: boolean;
    tagIds?: string[];
    [key: string]: unknown;
}

export type RecurringTaskInstance<T extends TaskRow> = T & {
    seriesId?: string;
    isRecurringInstance?: true;
    occurrenceDay?: LocalDate;
    occurrenceStart?: Instant;
    occurrenceEnd?: Instant | null;
};

export function isScheduleScopedTaskQuery(filters: Pick<ScheduleScopeFilters, "from" | "to">) {
    return Boolean(filters.from && filters.to);
}

export function taskDay(task: Pick<TaskRow, "dueDate" | "scheduledStart">, zone: Zone): LocalDate | null {
    return task.scheduledStart ? dayOf(task.scheduledStart, zone) : task.dueDate;
}

export function validateTaskRecurrenceRule(recurrenceRule: string | null | undefined, zone: Zone = "UTC") {
    if (recurrenceRule) parseRecurrenceRule(recurrenceRule, zone);
}

function seriesStart(task: TaskRow, userZone: Zone): { zone: Zone; start: SeriesStart | null } {
    const zone = task.zone ?? userZone;
    return {
        zone,
        start: task.scheduledStart
            ? { instant: task.scheduledStart, end: task.scheduledEnd }
            : task.dueDate
              ? { day: task.dueDate }
              : null,
    };
}

export function resolveOccurrenceAnchor(
    task: TaskRow & { recurrenceRule: string },
    reference: LocalDate,
    userZone: Zone,
): LocalDate | null {
    const { zone, start } = seriesStart(task, userZone);
    if (!start) return null;
    const first = "day" in start ? start.day : dayOf(start.instant, zone);
    const after = nextOccurrence({ rule: task.recurrenceRule, start, zone, from: reference });
    if (after) return after.day;
    const before = expandSeries({ rule: task.recurrenceRule, start, zone, range: { from: first, to: reference } }).at(
        -1,
    );
    return before?.day ?? first;
}

export const SCHEDULE_WINDOW_MAX = 5000;

export function expandScheduleScopedTasks<T extends TaskRow>(
    tasks: T[],
    filters: Pick<ScheduleScopeFilters, "from" | "to" | "limit" | "offset">,
    userZone: Zone,
) {
    const { from, to } = filters;
    if (!from || !to) return tasks;

    const items: RecurringTaskInstance<T>[] = [];

    for (const task of tasks) {
        const series = task.recurrenceRule ? seriesStart(task, userZone) : null;
        if (!task.recurrenceRule || !series?.start) {
            const day = taskDay(task, userZone);
            if (day && day >= from && day <= to) items.push(task);
            continue;
        }

        const span = task.endDate && task.dueDate ? daysBetween(task.dueDate, task.endDate) : 0;
        for (const occurrence of expandSeries({
            rule: task.recurrenceRule,
            start: series.start,
            zone: series.zone,
            range: { from, to },
        })) {
            items.push({
                ...task,
                id: `${task.id}::${occurrence.day}`,
                seriesId: task.id,
                isRecurringInstance: true,
                occurrenceDay: occurrence.day,
                ...(occurrence.start
                    ? {
                          occurrenceStart: occurrence.start,
                          occurrenceEnd: occurrence.end,
                          scheduledStart: occurrence.start,
                          scheduledEnd: occurrence.end,
                      }
                    : { dueDate: occurrence.day, endDate: task.endDate ? addDays(occurrence.day, span) : null }),
            });
        }
    }

    items.sort((a, b) => {
        if (a.isPinned !== b.isPinned) {
            return Number(b.isPinned) - Number(a.isPinned);
        }

        const aDay = taskDay(a, userZone) ?? "";
        const bDay = taskDay(b, userZone) ?? "";
        if (aDay !== bDay) return aDay.localeCompare(bDay);
        const aStart = a.scheduledStart ?? "";
        const bStart = b.scheduledStart ?? "";
        if (aStart !== bStart) return aStart.localeCompare(bStart);

        return a.orderIndex - b.orderIndex;
    });

    const offset = filters.offset ?? 0;
    return items.slice(offset, offset + (filters.limit ?? SCHEDULE_WINDOW_MAX));
}

export function isRecurringTask(task: { recurrenceRule?: string | null }): boolean {
    return Boolean(task.recurrenceRule);
}

export function isRecurringTaskInstance(task: {
    isRecurringInstance?: boolean | null;
    seriesId?: string | null;
}): boolean {
    return Boolean(task.isRecurringInstance || task.seriesId);
}

export function getTaskSeriesId(task: { id: string; seriesId?: string | null }): string {
    return task.seriesId ?? task.id;
}

export function getPassiveTimetableOccurrenceAnchor(
    task: TaskRow,
    referenceDay: LocalDate,
    userZone: Zone,
): LocalDate | null {
    const own = taskDay(task, userZone);
    if (task.interactionMode !== "timetable" || !task.recurrenceRule || !task.scheduledStart) return own;
    return resolveOccurrenceAnchor({ ...task, recurrenceRule: task.recurrenceRule }, referenceDay, userZone) ?? own;
}

export function getTaskTimelineAnchor(task: TaskRow, referenceDay: LocalDate, userZone: Zone): LocalDate | null {
    if (task.interactionMode === "timetable") return getPassiveTimetableOccurrenceAnchor(task, referenceDay, userZone);
    return taskDay(task, userZone);
}
