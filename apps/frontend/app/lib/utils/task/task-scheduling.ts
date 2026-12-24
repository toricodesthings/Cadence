import { formatDateSpan, formatShortDate, formatShortDateTime, formatTime, dayOfInstant } from "../date-format";
import { getUserZone, today } from "../user-zone";
import {
    classifyTaskReadShape,
    isPassiveTimetableTask,
    supportsManualTaskCompletion,
    type TaskReadShape,
} from "@cadence/domain/task-temporal";
import {
    getPassiveTimetableOccurrenceAnchor as getPassiveTimetableOccurrenceAnchorInZone,
    getTaskSeriesId,
    getTaskTimelineAnchor as getTaskTimelineAnchorInZone,
    isRecurringTask,
    isRecurringTaskInstance,
    taskDay,
} from "@cadence/domain/task-recurrence";
import { untilOf, type LocalDate } from "@cadence/domain/time";
import type { Task, TaskListQueryInput } from "@cadence/contracts/task";

export {
    getTaskSeriesId,
    isPassiveTimetableTask,
    isRecurringTask,
    isRecurringTaskInstance,
    supportsManualTaskCompletion,
};

export interface TaskScheduleSummary {
    kind: TaskReadShape;
    displayMode: "none" | "deadline" | "duration" | "timed";
    primaryLabel: string | null;
    secondaryLabel: string | null;
    isDeadline: boolean;
    isDuration: boolean;
    isTimed: boolean;
    anchorDate: string | null;
}

const RRULE_DAY_LABELS: Record<string, string> = {
    MO: "Mon",
    TU: "Tue",
    WE: "Wed",
    TH: "Thu",
    FR: "Fri",
    SA: "Sat",
    SU: "Sun",
};

export interface TaskRecurrenceSummary {
    label: string;
    cadenceLabel: string;
    detailLabel: string | null;
    weekdayLabel: string | null;
    endLabel: string | null;
}

function parseRRuleParts(rule: string | null | undefined) {
    if (!rule) return new Map<string, string>();

    return new Map(
        rule
            .split(";")
            .map((part) => part.split("="))
            .filter((part): part is [string, string] => part.length === 2),
    );
}

function formatWeekdayLabel(byDay: string | null | undefined) {
    if (!byDay) return null;
    const labels = byDay
        .split(",")
        .map((value) => RRULE_DAY_LABELS[value] ?? value)
        .filter(Boolean);

    if (labels.length === 0) return null;
    if (labels.length === 1) return labels[0];
    if (labels.length === 2) return `${labels[0]} & ${labels[1]}`;
    return `${labels.slice(0, -1).join(", ")} & ${labels.at(-1)}`;
}

function cadenceLabelOf(freq: string | undefined, interval: number, weekdayLabel: string | null) {
    if (freq === "DAILY") return interval > 1 ? `Repeats every ${interval} days` : "Repeats daily";
    if (freq === "MONTHLY") return "Repeats monthly";
    if (freq !== "WEEKLY") return "Repeats";
    const every = interval === 2 ? "every other week" : interval > 2 ? `every ${interval} weeks` : null;
    if (every) return `Repeats ${every}${weekdayLabel ? ` on ${weekdayLabel}` : ""}`;
    return weekdayLabel ? `Repeats ${weekdayLabel}` : "Repeats weekly";
}

function timeRangeLabel({ scheduledStart, scheduledEnd }: Pick<Task, "scheduledStart" | "scheduledEnd">) {
    if (!scheduledStart) return null;
    return `${formatTime(scheduledStart)}${scheduledEnd ? ` – ${formatTime(scheduledEnd)}` : ""}`;
}

export function getTaskRecurrenceSummary(
    task: Pick<Task, "recurrenceRule" | "scheduledStart" | "scheduledEnd">,
): TaskRecurrenceSummary | null {
    if (!task.recurrenceRule) return null;

    const parts = parseRRuleParts(task.recurrenceRule);
    const freq = parts.get("FREQ");
    const weekdayLabel = formatWeekdayLabel(parts.get("BYDAY"));
    const until = untilOf(task.recurrenceRule, getUserZone());
    const endLabel = until ? formatShortDate(until) : null;
    const timeLabel = timeRangeLabel(task);
    const cadenceLabel = cadenceLabelOf(freq, Number(parts.get("INTERVAL") ?? 1), weekdayLabel);

    const detailParts = [
        weekdayLabel ? `every ${weekdayLabel}` : null,
        timeLabel,
        endLabel ? `until ${endLabel}` : null,
    ].filter(Boolean);

    return {
        label: [cadenceLabel, timeLabel, endLabel ? `until ${endLabel}` : null].filter(Boolean).join(", "),
        cadenceLabel,
        detailLabel: detailParts.length > 0 ? detailParts.join(", ") : null,
        weekdayLabel,
        endLabel,
    };
}

export function getPassiveTimetableOccurrenceAnchor(
    task: Pick<
        Task,
        | "interactionMode"
        | "recurrenceRule"
        | "scheduledStart"
        | "dueDate"
        | "scheduledEnd"
        | "endDate"
        | "zone"
        | "id"
        | "title"
        | "orderIndex"
        | "isPinned"
        | "durationEstimate"
    >,
    referenceDay: LocalDate = today(),
): LocalDate | null {
    return getPassiveTimetableOccurrenceAnchorInZone(task, referenceDay, getUserZone());
}

function timedSummary(task: Pick<Task, "scheduledStart" | "scheduledEnd" | "interactionMode">): TaskScheduleSummary {
    const start = task.scheduledStart!;
    const end = task.scheduledEnd;
    const startLabel = formatShortDateTime(start);
    return {
        kind: "timed",
        displayMode: "timed",
        primaryLabel: end ? `${startLabel} – ${formatTime(end)}` : startLabel,
        secondaryLabel: isPassiveTimetableTask(task) ? "Fixed" : "Time block",
        isDeadline: false,
        isDuration: false,
        isTimed: true,
        anchorDate: dayOfInstant(start),
    };
}

export function getTaskScheduleSummary(
    task: Pick<Task, "dueDate" | "endDate" | "scheduledStart" | "scheduledEnd" | "interactionMode">,
): TaskScheduleSummary {
    const kind = classifyTaskReadShape(task);

    switch (kind) {
        case "timed":
            return timedSummary(task);
        case "days":
            return {
                kind,
                displayMode: "duration",
                primaryLabel: formatDateSpan(task.dueDate!, task.endDate!),
                secondaryLabel: "Duration",
                isDeadline: false,
                isDuration: true,
                isTimed: false,
                anchorDate: task.dueDate!,
            };
        case "day":
            return {
                kind,
                displayMode: "deadline",
                primaryLabel: formatShortDate(task.dueDate!),
                secondaryLabel: "Deadline",
                isDeadline: true,
                isDuration: false,
                isTimed: false,
                anchorDate: task.dueDate!,
            };
        default:
            return {
                kind: "unscheduled",
                displayMode: "none",
                primaryLabel: null,
                secondaryLabel: null,
                isDeadline: false,
                isDuration: false,
                isTimed: false,
                anchorDate: null,
            };
    }
}

export function getTaskEffectiveAnchor(
    task: Pick<Task, "dueDate" | "endDate" | "scheduledStart" | "scheduledEnd" | "interactionMode">,
): LocalDate | null {
    return taskDay(task, getUserZone());
}

export function getTaskTimelineAnchor(
    task: Parameters<typeof getPassiveTimetableOccurrenceAnchor>[0],
    referenceDay: LocalDate = today(),
): LocalDate | null {
    return getTaskTimelineAnchorInZone(task, referenceDay, getUserZone());
}

export type UseTasksFilterInput = Pick<TaskListQueryInput, "state" | "projectId" | "effectiveOnOrBeforeDate"> & {
    range?: { from: LocalDate; to: LocalDate };
    limit?: number;
    offset?: number;
    hasNoProject?: boolean;
    hasNoDate?: boolean;
};

const queryFlag = (value: boolean) => (value ? ("true" as const) : ("false" as const));

export function buildTasksQuery(filters: UseTasksFilterInput) {
    return {
        ...(filters.state && { state: filters.state }),
        ...(filters.projectId && { projectId: filters.projectId }),
        ...(filters.range && { from: filters.range.from, to: filters.range.to }),
        ...(filters.hasNoProject !== undefined && { hasNoProject: queryFlag(filters.hasNoProject) }),
        ...(filters.hasNoDate !== undefined && { hasNoDate: queryFlag(filters.hasNoDate) }),
        ...(filters.effectiveOnOrBeforeDate && { effectiveOnOrBeforeDate: filters.effectiveOnOrBeforeDate }),
        ...(filters.limit !== undefined && { limit: String(filters.limit) }),
        ...(filters.offset !== undefined && { offset: String(filters.offset) }),
    };
}

export function scheduleFieldLabelOf(task: Task) {
    const summary = getTaskScheduleSummary(task);
    if (isRecurringTask(task)) return "Series";
    if (summary?.isDuration) return "Duration";
    if (summary?.isTimed) return isPassiveTimetableTask(task) ? "Fixed time" : "Time block";
    return "Deadline";
}
