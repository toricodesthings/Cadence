import type { Task } from "@cadence/contracts/task";
import type { Habit, TimeMarks } from "@cadence/contracts/habit";
import type { PersonalEvent } from "@cadence/contracts/personal-event";
import { routineTimesOn, timeMarksOn } from "./repeats";
import {
    addDays,
    atLocal,
    daysBetween,
    dayOf,
    expandSeries,
    todayIn,
    wallTimeOf,
    type Instant,
    type LocalDate,
    type WallTime,
    type Zone,
} from "./time";

export type ReminderKind =
    | "task-reminder"
    | "task-due"
    | "block-start"
    | "habit-reminder"
    | "waiting-followup"
    | "personal-event"
    | "system";

export interface Reminder {
    id: string;
    kind: ReminderKind;
    title: string;
    body: string;
    triggerAt: Instant;
    alertAt: Instant | null;
    relevantUntil?: Instant | null;
    entityId: string | null;
    route: string | null;
    priority: "normal" | "high";
}

export interface ReminderFormat {
    time: (instant: Instant) => string;
    date: (day: LocalDate) => string;
}

export type ReminderTask = Pick<
    Task,
    | "id"
    | "title"
    | "state"
    | "projectId"
    | "dueDate"
    | "reminderAt"
    | "reminderSilenced"
    | "waitingOn"
    | "waitingReminder"
> &
    Partial<Pick<Task, "scheduledStart" | "scheduledEnd" | "recurrenceRule" | "interactionMode">> & {
        createdAt?: Instant;
    };
export type ReminderHabit = Pick<
    Habit,
    "id" | "title" | "archived" | "reminderEnabled" | "targetTime" | "targetTimes"
> & { times?: string[] | null; logs?: Array<{ targetDate: LocalDate; status: string; timeMarks?: TimeMarks | null }> };

export interface ReminderPrefs {
    taskReminders: boolean;
    habitReminders: boolean;
    dueDateAlerts: boolean;
    followUps: boolean;
    scheduleAlerts: boolean;
    habitReminderLeadMinutes: number;
    blockLeadMinutes: number;
    fixedLeadMinutes: number;
    dueHeadsUpDays: number;
    overdueDays: number;
    eventDaysBefore: number[];
    morningTime: WallTime;
}

export const DEFAULT_REMINDER_PREFS: ReminderPrefs = {
    taskReminders: true,
    habitReminders: true,
    dueDateAlerts: true,
    followUps: true,
    scheduleAlerts: true,
    habitReminderLeadMinutes: 15,
    blockLeadMinutes: 10,
    fixedLeadMinutes: 30,
    dueHeadsUpDays: 1,
    overdueDays: 3,
    eventDaysBefore: [0],
    morningTime: "09:00",
};
export const LATE_ALERT_MS = 15 * 60_000;

const HOUR = 60 * 60_000;

const endOfDay = (instant: Instant, zone: Zone): Instant => atLocal(addDays(dayOf(instant, zone), 1), "00:00", zone);

export function personalEventDay(monthDay: string, year: number): LocalDate {
    const [mm, dd] = monthDay.split("-").map(Number);
    const day = Math.min(dd, new Date(Date.UTC(year, mm, 0)).getUTCDate());
    return `${year}-${String(mm).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function nextPersonalEventDay(monthDay: string, today: LocalDate): LocalDate {
    const year = Number(today.slice(0, 4));
    const thisYear = personalEventDay(monthDay, year);
    return thisYear >= today ? thisYear : personalEventDay(monthDay, year + 1);
}

function taskRoute(task: ReminderTask, today: LocalDate, zone: Zone): string {
    if (task.projectId) return `/project/${task.projectId}`;
    if (task.interactionMode === "timetable") return "/schedule";
    const day = task.dueDate ?? (task.scheduledStart ? dayOf(task.scheduledStart, zone) : null);
    if (!day) return "/";
    return day <= today ? "/today" : "/upcoming";
}

export function isPaused(now: Date, pausedUntil: Instant | null | undefined): boolean {
    return !!pausedUntil && Date.parse(pausedUntil) > now.getTime();
}

export function isInQuietHours(
    now: Date,
    zone: Zone,
    enabled: boolean,
    start: WallTime | null,
    end: WallTime | null,
): boolean {
    if (!enabled || !start || !end) return false;
    return inWindow(minutesOf(wallTimeOf(now, zone)), minutesOf(start), minutesOf(end));
}

function minutesOf(time: string): number {
    const [h, m] = time.split(":").map(Number);
    return h * 60 + m;
}

function inWindow(current: number, from: number, to: number): boolean {
    if (from <= to) return current >= from && current < to;
    return current >= from || current < to;
}

export function reminderKindEnabled(
    kind: ReminderKind,
    prefs: Partial<
        Pick<ReminderPrefs, "taskReminders" | "habitReminders" | "dueDateAlerts" | "followUps" | "scheduleAlerts">
    >,
): boolean {
    const on = { ...DEFAULT_REMINDER_PREFS, ...prefs };
    if (kind === "task-reminder") return on.taskReminders;
    if (kind === "waiting-followup") return on.taskReminders && on.followUps;
    if (kind === "task-due") return on.dueDateAlerts;
    if (kind === "block-start") return on.scheduleAlerts;
    if (kind === "habit-reminder") return on.habitReminders;
    return true;
}

interface DeriveContext {
    now: Date;
    zone: Zone;
    fmt: ReminderFormat;
    prefs: ReminderPrefs;
    today: LocalDate;
}

const inReminderWindow = (diffMs: number) => diffMs <= HOUR && diffMs > -24 * HOUR;

function explicitReminder(task: ReminderTask, { now, zone, fmt, today }: DeriveContext): Reminder | null {
    if (!task.reminderAt || task.reminderSilenced) return null;
    const diffMs = Date.parse(task.reminderAt) - now.getTime();
    if (!inReminderWindow(diffMs)) return null;
    return {
        id: `task-reminder::${task.id}::${task.reminderAt}`,
        kind: "task-reminder",
        title: task.title,
        body: diffMs > 0 ? `Reminder at ${fmt.time(task.reminderAt)}` : `Reminder was at ${fmt.time(task.reminderAt)}`,
        triggerAt: task.reminderAt,
        alertAt: task.reminderAt,
        relevantUntil: endOfDay(task.reminderAt, zone),
        entityId: task.id,
        route: taskRoute(task, today, zone),
        priority: diffMs <= 0 ? "high" : "normal",
    };
}

function waitingFollowUp(task: ReminderTask, { now, zone, fmt, today }: DeriveContext): Reminder | null {
    if (task.state !== "WAITING" || !task.waitingOn || !task.waitingReminder) return null;
    const diffMs = Date.parse(task.waitingReminder) - now.getTime();
    if (!inReminderWindow(diffMs)) return null;
    return {
        id: `waiting-followup::${task.id}::${task.waitingReminder}`,
        kind: "waiting-followup",
        title: task.title,
        body:
            diffMs > 0
                ? `Follow up with ${task.waitingOn} at ${fmt.time(task.waitingReminder)}`
                : `Time to follow up with ${task.waitingOn}`,
        triggerAt: task.waitingReminder,
        alertAt: task.waitingReminder,
        relevantUntil: endOfDay(task.waitingReminder, zone),
        entityId: task.id,
        route: taskRoute(task, today, zone),
        priority: "normal",
    };
}

function deadlineReminders(task: ReminderTask, ctx: DeriveContext): Reminder[] {
    if (!task.dueDate || task.interactionMode === "timetable") return [];
    const { zone, fmt, prefs, today } = ctx;
    const dueDate = task.dueDate;
    const items: Reminder[] = [];
    const overdueDays = daysBetween(dueDate, today);
    const alertAt = atLocal(dueDate, prefs.morningTime, zone);
    const madeAfter = (at: Instant) => (task.createdAt && Date.parse(task.createdAt) > Date.parse(at) ? null : at);
    if (overdueDays >= 0 && overdueDays <= prefs.overdueDays) {
        items.push({
            id: `task-due::${task.id}::${dueDate}`,
            kind: "task-due",
            title: task.title,
            body: overdueDays === 0 ? "Due today" : `Overdue since ${fmt.date(dueDate)}`,
            triggerAt: atLocal(dueDate, "00:00", zone),
            alertAt: madeAfter(alertAt),
            relevantUntil: endOfDay(alertAt, zone),
            entityId: task.id,
            route: taskRoute(task, today, zone),
            priority: "high",
        });
    }
    if (prefs.dueHeadsUpDays > 0 && daysBetween(today, dueDate) === prefs.dueHeadsUpDays) {
        const headsUpAt = atLocal(today, prefs.morningTime, zone);
        items.push({
            id: `task-due::${task.id}::${dueDate}::ahead`,
            kind: "task-due",
            title: task.title,
            body: prefs.dueHeadsUpDays === 1 ? "Due tomorrow" : `Due ${fmt.date(dueDate)}`,
            triggerAt: atLocal(today, "00:00", zone),
            alertAt: madeAfter(headsUpAt),
            relevantUntil: endOfDay(headsUpAt, zone),
            entityId: task.id,
            route: taskRoute(task, today, zone),
            priority: "normal",
        });
    }
    return items;
}

function blockStarts(task: ReminderTask & { scheduledStart: Instant }, zone: Zone, today: LocalDate): Instant[] {
    if (!task.recurrenceRule) return [task.scheduledStart];
    return expandSeries({
        rule: task.recurrenceRule,
        start: { instant: task.scheduledStart, end: task.scheduledEnd ?? undefined },
        zone,
        range: { from: today, to: addDays(today, 1) },
    }).flatMap((occurrence) => (occurrence.start ? [occurrence.start] : []));
}

function blockReminders(task: ReminderTask, ctx: DeriveContext): Reminder[] {
    if (!task.scheduledStart || (task.reminderAt && !task.reminderSilenced)) return [];
    const { now, zone, fmt, prefs, today } = ctx;
    const lead = (task.interactionMode === "timetable" ? prefs.fixedLeadMinutes : prefs.blockLeadMinutes) * 60_000;
    const items: Reminder[] = [];
    for (const start of blockStarts({ ...task, scheduledStart: task.scheduledStart }, zone, today)) {
        const diffMs = Date.parse(start) - now.getTime();
        if (diffMs > lead + HOUR || diffMs <= -30 * 60_000) continue;
        items.push({
            id: `block-start::${task.id}::${start}`,
            kind: "block-start",
            title: task.title,
            body: diffMs > 0 ? `Starts at ${fmt.time(start)}` : "Started",
            triggerAt: new Date(Date.parse(start) - lead).toISOString(),
            alertAt: new Date(Date.parse(start) - lead).toISOString(),
            relevantUntil: start,
            entityId: task.id,
            route: taskRoute(task, today, zone),
            priority: "normal",
        });
    }
    return items;
}

function taskReminders(task: ReminderTask, ctx: DeriveContext): Reminder[] {
    if (task.state === "COMPLETE" || task.state === "ARCHIVED") return [];
    const own = [explicitReminder(task, ctx), waitingFollowUp(task, ctx)].filter(
        (item): item is Reminder => item !== null,
    );
    return [...own, ...deadlineReminders(task, ctx), ...blockReminders(task, ctx)];
}

function habitReminders(habit: ReminderHabit, { now, zone, prefs, today }: DeriveContext): Reminder[] {
    if (habit.archived || !habit.reminderEnabled) return [];
    const log = habit.logs?.find((entry) => entry.targetDate === today);
    if (!log) return [];
    const times = routineTimesOn(habit, today);
    const marks = timeMarksOn(times, log);
    const setTimes = Boolean(habit.times?.length);
    const items: Reminder[] = [];
    for (const time of times) {
        if (setTimes ? marks[time] : log.status !== "PENDING") continue;
        const target = atLocal(today, time, zone);
        const diffMs = Date.parse(target) - now.getTime();
        if (Math.abs(diffMs) > 2 * HOUR) continue;
        const timePart = setTimes ? `::${time}` : "";
        items.push({
            id: `habit-reminder::${habit.id}::${today}${timePart}`,
            kind: "habit-reminder",
            title: habit.title,
            body: diffMs > 0 ? `Due at ${time.slice(0, 5)}` : "Due now",
            triggerAt: target,
            alertAt: new Date(Date.parse(target) - prefs.habitReminderLeadMinutes * 60_000).toISOString(),
            relevantUntil: endOfDay(target, zone),
            entityId: habit.id,
            route: "/routines",
            priority: "normal",
        });
    }
    return items;
}

function aheadLabel(ahead: number) {
    if (ahead === 0) return "Today";
    return ahead === 1 ? "Tomorrow" : `In ${ahead} days`;
}

function eventReminders(event: PersonalEvent, { zone, prefs, today }: DeriveContext): Reminder[] {
    if (!event.notify) return [];
    const year = Number(today.slice(0, 4));
    const items: Reminder[] = [];
    for (const ahead of prefs.eventDaysBefore) {
        const day = [year, year + 1]
            .map((y) => personalEventDay(event.monthDay, y))
            .find((d) => daysBetween(today, d) === ahead);
        if (!day) continue;
        const at = atLocal(today, prefs.morningTime, zone);
        const aheadPart = ahead ? `::${ahead}d` : "";
        items.push({
            id: `personal-event::${event.id}::${day}${aheadPart}`,
            kind: "personal-event",
            title: event.label,
            body: aheadLabel(ahead),
            triggerAt: at,
            alertAt: at,
            relevantUntil: endOfDay(at, zone),
            entityId: event.id,
            route: "/events",
            priority: "normal",
        });
    }
    return items;
}

export function deriveReminders(
    input: { tasks: ReminderTask[]; habits: ReminderHabit[]; personalEvents?: PersonalEvent[] },
    now: Date,
    zone: Zone,
    fmt: ReminderFormat,
    given: Partial<ReminderPrefs> = {},
): Reminder[] {
    const ctx: DeriveContext = {
        now,
        zone,
        fmt,
        prefs: { ...DEFAULT_REMINDER_PREFS, ...given },
        today: todayIn(zone, now),
    };
    return [
        ...input.tasks.flatMap((task) => taskReminders(task, ctx)),
        ...input.habits.flatMap((habit) => habitReminders(habit, ctx)),
        ...(input.personalEvents ?? []).flatMap((event) => eventReminders(event, ctx)),
    ];
}

export interface AlertGate {
    now: Date;
    zone: Zone;
    quietHours: { enabled: boolean; start: WallTime | null; end: WallTime | null };
    pausedUntil?: Instant | null;
    dismissed: boolean;
    deferredUntil?: Instant | null;
}

function releasedAt(at: Instant, gate: AlertGate): number {
    const { enabled, start, end } = gate.quietHours;
    let ms = Date.parse(at);
    for (let step = 0; step < 3; step++) {
        const moment = new Date(ms);
        if (isPaused(moment, gate.pausedUntil)) {
            ms = Date.parse(gate.pausedUntil!);
        } else if (isInQuietHours(moment, gate.zone, enabled, start, end)) {
            const day = dayOf(moment, gate.zone);
            const endToday = Date.parse(atLocal(day, end!, gate.zone));
            ms = endToday > ms ? endToday : Date.parse(atLocal(addDays(day, 1), end!, gate.zone));
        } else {
            break;
        }
    }
    return ms;
}

function deferralOf(alertAt: Instant, deferredUntil: Instant | null | undefined): Instant | null {
    return deferredUntil && Date.parse(deferredUntil) > Date.parse(alertAt) ? deferredUntil : null;
}

function sendableNow(at: Instant, gate: AlertGate): boolean {
    if (gate.now.getTime() < Date.parse(at)) return false;
    if (isPaused(gate.now, gate.pausedUntil)) return false;
    return !isInQuietHours(gate.now, gate.zone, gate.quietHours.enabled, gate.quietHours.start, gate.quietHours.end);
}

function isLate(reminder: Reminder, at: Instant, deferred: Instant | null, released: number, gate: AlertGate): boolean {
    if (reminder.kind === "task-due" && !deferred) return dayOf(at, gate.zone) !== todayIn(gate.zone, gate.now);
    return gate.now.getTime() - released > LATE_ALERT_MS;
}

export function dueAlert(reminder: Reminder, gate: AlertGate): { key: string; at: Instant } | null {
    if (!reminder.alertAt || gate.dismissed) return null;
    const deferred = deferralOf(reminder.alertAt, gate.deferredUntil);
    const at = deferred ?? reminder.alertAt;
    if (!sendableNow(at, gate)) return null;
    const released = releasedAt(at, gate);
    if (isLate(reminder, at, deferred, released, gate)) return null;
    const held = released > Date.parse(at);
    if (held && !deferred && reminder.relevantUntil && gate.now.getTime() >= Date.parse(reminder.relevantUntil))
        return null;
    return { key: deferred ? `${reminder.id}@${deferred}` : reminder.id, at };
}

export function openReminderUrl(reminder: Pick<Reminder, "route" | "entityId" | "kind">): string | null {
    if (!reminder.route) return null;
    if (!reminder.entityId || reminder.kind === "personal-event") return reminder.route;
    const focus = new URLSearchParams({
        focusKind: reminder.kind === "habit-reminder" ? "habit" : "task",
        focusId: reminder.entityId,
        focusSource: "notification",
    });
    return `${reminder.route}?${focus}`;
}

export function deadlineReminderAt(
    task: { scheduledStart?: Instant | null; dueDate?: LocalDate | null },
    zone: Zone,
    morningTime: WallTime = "09:00",
): Instant | null {
    return task.scheduledStart ?? (task.dueDate ? atLocal(task.dueDate, morningTime, zone) : null);
}

export type DeferChoice = "10_minutes" | "this_evening" | "tomorrow";

export function computeDeferUntil(
    choice: DeferChoice,
    now: Date,
    zone: Zone,
    times: { morningTime?: WallTime; eveningTime?: WallTime } = {},
): Instant {
    const { morningTime = "09:00", eveningTime = "19:00" } = times;
    const today = todayIn(zone, now);
    switch (choice) {
        case "10_minutes":
            return new Date(now.getTime() + 10 * 60_000).toISOString();
        case "this_evening": {
            const evening = atLocal(today, eveningTime, zone);
            return Date.parse(evening) > now.getTime() ? evening : atLocal(addDays(today, 1), eveningTime, zone);
        }
        case "tomorrow":
            return atLocal(addDays(today, 1), morningTime, zone);
    }
}

export interface NotificationDismissalState {
    dismissedIds: Set<string>;
    deferredUntil: Map<string, string>;
}

export function applyPresentationRules<T extends { id: string }>(
    candidates: T[],
    state: NotificationDismissalState,
    now: Date,
): T[] {
    return candidates.filter((n) => {
        if (state.dismissedIds.has(n.id)) return false;
        const deferUntil = state.deferredUntil.get(n.id);
        if (deferUntil && Date.parse(deferUntil) > now.getTime()) return false;
        return true;
    });
}
