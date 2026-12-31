import { DomainError } from "./errors";
import {
    addDays,
    atLocal,
    dayOf,
    daysBetween,
    isLocalDate,
    isZone,
    todayIn,
    wallTimeOf,
    type Instant,
    type LocalDate,
    type Zone,
} from "./time";

export interface TaskTemporalFields {
    dueDate?: string | null;
    endDate?: string | null;
    scheduledStart?: string | null;
    scheduledEnd?: string | null;
    zone?: string | null;
}

export interface TaskTemporal {
    dueDate: LocalDate | null;
    endDate: LocalDate | null;
    scheduledStart: Instant | null;
    scheduledEnd: Instant | null;
    zone: Zone | null;
}

export type TaskReadShape = "unscheduled" | "day" | "days" | "timed";

export function classifyTaskReadShape(
    fields: Pick<TaskTemporal, "dueDate" | "endDate" | "scheduledStart">,
): TaskReadShape {
    if (fields.scheduledStart) return "timed";
    if (fields.dueDate && fields.endDate) return "days";
    return fields.dueDate ? "day" : "unscheduled";
}

export function hasTaskTemporalMutation(fields: Partial<TaskTemporalFields>) {
    return ["dueDate", "endDate", "scheduledStart", "scheduledEnd", "zone"].some((key) => key in fields);
}

function assertInstant(value: string, field: string) {
    if (isLocalDate(value) || !Number.isFinite(Date.parse(value))) {
        throw new DomainError("INVALID_TASK_SCHEDULE", `${field} must be a date and time with an offset`);
    }
}

function assertDay(value: string | null | undefined, field: string): LocalDate | null {
    if (!value) return null;
    if (!isLocalDate(value)) throw new DomainError("INVALID_TASK_SCHEDULE", `${field} must be a day (YYYY-MM-DD)`);
    return value;
}

function timedTemporal(
    start: string,
    end: string | null,
    { dueDate, endDate, zone }: { dueDate: LocalDate | null; endDate: LocalDate | null; zone: string },
): TaskTemporal {
    assertInstant(start, "scheduledStart");
    if (end) {
        assertInstant(end, "scheduledEnd");
        if (Date.parse(end) < Date.parse(start))
            throw new DomainError("INVALID_TASK_SCHEDULE", "scheduledEnd must not be earlier than scheduledStart");
    }
    if (endDate) throw new DomainError("INVALID_TASK_SCHEDULE", "A timed task has no endDate; use scheduledEnd");
    if (!isZone(zone)) throw new DomainError("INVALID_TASK_SCHEDULE", "zone must be an IANA time zone");
    return { dueDate, endDate: null, scheduledStart: start, scheduledEnd: end, zone };
}

function assertSpan(dueDate: LocalDate | null, endDate: LocalDate) {
    if (!dueDate) throw new DomainError("INVALID_TASK_SCHEDULE", "All-day tasks require a dueDate");
    if (endDate < dueDate) throw new DomainError("INVALID_TASK_SCHEDULE", "endDate must not be earlier than dueDate");
}

export function normalizeTaskTemporalFields(fields: TaskTemporalFields, zone: Zone): TaskTemporal {
    if (!isZone(zone)) throw new DomainError("INVALID_TASK_SCHEDULE", "A time zone is required");
    const [start, end] = [fields.scheduledStart || null, fields.scheduledEnd || null];
    const dueDate = assertDay(fields.dueDate, "dueDate");
    const endDate = assertDay(fields.endDate, "endDate");

    if (start) return timedTemporal(start, end, { dueDate, endDate, zone: fields.zone ?? zone });
    if (end) throw new DomainError("INVALID_TASK_SCHEDULE", "scheduledEnd needs a scheduledStart");

    if (endDate) assertSpan(dueDate, endDate);
    return { dueDate, endDate, scheduledStart: null, scheduledEnd: null, zone: null };
}

export function rescheduleToDay(row: TaskTemporal, newDay: LocalDate, zone: Zone): TaskTemporal {
    if (row.scheduledStart) {
        const oldDay = dayOf(row.scheduledStart, zone);
        const shift = daysBetween(oldDay, newDay);
        return {
            dueDate: row.dueDate,
            endDate: null,
            scheduledStart: atLocal(newDay, wallTimeOf(row.scheduledStart, zone), zone),
            scheduledEnd: row.scheduledEnd
                ? atLocal(addDays(dayOf(row.scheduledEnd, zone), shift), wallTimeOf(row.scheduledEnd, zone), zone)
                : null,
            zone,
        };
    }
    const shift = row.dueDate ? daysBetween(row.dueDate, newDay) : 0;
    return {
        dueDate: newDay,
        endDate: row.endDate ? addDays(row.endDate, shift) : null,
        scheduledStart: null,
        scheduledEnd: null,
        zone: null,
    };
}

export function normalizeHiddenUntil(value: string | null | undefined): LocalDate | null {
    return assertDay(value, "notBefore");
}

export function temporalColumns(fields: TaskTemporalFields & { notBefore?: string | null }, zone: Zone) {
    const temporal = normalizeTaskTemporalFields(fields, zone);
    return "notBefore" in fields ? { ...temporal, notBefore: normalizeHiddenUntil(fields.notBefore) } : temporal;
}

export function isTimedFixedSeries(t: {
    interactionMode?: string | null;
    recurrenceRule?: string | null;
    scheduledStart?: string | null;
}): boolean {
    return t.interactionMode === "timetable" && Boolean(t.recurrenceRule && t.scheduledStart);
}

export function movedEndDate(
    existing: Pick<TaskTemporal, "dueDate" | "endDate">,
    dueDate: string | null | undefined,
): LocalDate | null {
    return dueDate && existing.dueDate && existing.endDate
        ? addDays(existing.endDate, daysBetween(existing.dueDate, dueDate))
        : existing.endDate;
}

function mergedEndDate(existing: TaskTemporal, body: TaskTemporalFields) {
    if (body.endDate !== undefined) return body.endDate;
    return body.scheduledStart ? null : movedEndDate(existing, body.dueDate);
}

function mergedEnd(existing: TaskTemporal, body: TaskTemporalFields) {
    if (body.scheduledEnd !== undefined) return body.scheduledEnd;
    return body.scheduledStart === null ? null : existing.scheduledEnd;
}

export function mergeTemporal(existing: TaskTemporal, body: TaskTemporalFields): TaskTemporalFields {
    const timeEdit = body.scheduledStart !== undefined || body.scheduledEnd !== undefined;
    return {
        dueDate: body.dueDate !== undefined ? body.dueDate : existing.dueDate,
        endDate: mergedEndDate(existing, body),
        scheduledStart: body.scheduledStart !== undefined ? body.scheduledStart : existing.scheduledStart,
        scheduledEnd: mergedEnd(existing, body),
        zone: body.zone ?? (timeEdit ? undefined : existing.zone),
    };
}

export function isPassiveTimetableTask(task: { interactionMode?: string | null }): boolean {
    return task.interactionMode === "timetable";
}

export function supportsManualTaskCompletion(task: { interactionMode?: string | null }): boolean {
    return !isPassiveTimetableTask(task);
}

export function hasPassed(
    task: TaskTemporalFields & { interactionMode?: string | null; recurrenceRule?: string | null; seriesId?: string },
    now: Instant,
    zone: Zone,
): boolean {
    // A series row stands for its future occurrences too; only an expanded occurrence (seriesId) can pass.
    if (!isPassiveTimetableTask(task) || (task.recurrenceRule && !task.seriesId)) return false;
    if (task.scheduledStart) return Date.parse(task.scheduledEnd ?? task.scheduledStart) <= Date.parse(now);
    const last = task.endDate ?? task.dueDate;
    return !!last && last < todayIn(zone, new Date(now));
}

export type ScheduleKind = "fixed" | "routine" | "task";

export function scheduleKind(task: { isHabit?: boolean | null; interactionMode?: string | null }): ScheduleKind {
    if (task.isHabit) return "routine";
    return isPassiveTimetableTask(task) ? "fixed" : "task";
}

export function temporalOf(task: TaskTemporal): TaskTemporal {
    return {
        dueDate: task.dueDate,
        endDate: task.endDate,
        scheduledStart: task.scheduledStart,
        scheduledEnd: task.scheduledEnd,
        zone: task.zone,
    };
}
