import type { PersonalEvent } from "@cadence/contracts/personal-event";
import type { SettingsView } from "@cadence/contracts/settings";
import {
    deriveReminders,
    dueAlert,
    openReminderUrl,
    reminderKindEnabled,
    type Reminder,
    type ReminderHabit,
    type ReminderTask,
} from "./reminders";
import { habitDays } from "./repeats";
import { turnFor, turnOrderOf } from "./routine-turns";
import { addDays, atLocal, formatInZone, todayIn, type Zone } from "./time";

const HOUR = 3600_000;

export interface PushMessage {
    title: string;
    body: string;
    route: string | null;
    tag: string;
}

export interface PlanEntry {
    at: number;
    key: string;
    message: PushMessage;
}

export type PlanHabitRow = Omit<ReminderHabit, "logs"> & {
    recurrenceRule: string;
    createdAt: string;
    pausedUntil: string | null;
    shareMode?: "together" | "turns" | null;
    turnOrder?: string[] | null;
    turnsFrom?: string | null;
    participants?: string[];
    callerId?: string;
    ownerId?: string;
};

type Log = NonNullable<ReminderHabit["logs"]>[number];
export type AlertState = { dismissedAt: string | null; deferredUntil: string | null };

export interface PlanInput {
    zone: Zone;
    prefs: SettingsView["notifications"];
    hour12: boolean;
    tasks: ReminderTask[];
    habits: PlanHabitRow[];
    logs: Map<string, Map<string, Log>>;
    personalEvents: PersonalEvent[];
}

function reminderDeriver(input: PlanInput) {
    const { zone, prefs } = input;
    const routinesByDay = new Map<string, ReminderHabit[]>();
    const routinesOn = (day: string) => {
        let routines = routinesByDay.get(day);
        if (!routines) {
            routines = input.habits.flatMap(
                ({
                    recurrenceRule,
                    createdAt,
                    pausedUntil,
                    shareMode,
                    turnOrder,
                    turnsFrom,
                    participants,
                    callerId,
                    ownerId,
                    ...habit
                }) => {
                    if (
                        habitDays({ recurrenceRule, createdAt, pausedUntil }, new Map(), day, day, zone, day).length ===
                        0
                    )
                        return [];
                    if (shareMode === "turns" && callerId && participants && participants.length > 0) {
                        const order = turnOrderOf(
                            { userId: ownerId ?? callerId, turnOrder: turnOrder ?? null },
                            participants,
                        );
                        if (
                            turnFor({ recurrenceRule, createdAt, turnsFrom: turnsFrom ?? null }, order, day, zone) !==
                            callerId
                        )
                            return [];
                    }
                    const log = input.logs.get(habit.id)?.get(day) ?? {
                        targetDate: day,
                        status: "PENDING",
                        timeMarks: null,
                    };
                    return [{ ...habit, logs: [log] }];
                },
            );
            routinesByDay.set(day, routines);
        }
        return routines;
    };
    const fmt = {
        time: (instant: string) =>
            formatInZone(instant, zone, { hour: "numeric", minute: "2-digit", hour12: input.hour12 }),
        date: (day: string) => formatInZone(day, zone, { month: "short", day: "numeric" }),
    };
    return (t: number): Reminder[] => {
        const now = new Date(t);
        return deriveReminders(
            { tasks: input.tasks, habits: routinesOn(todayIn(zone, now)), personalEvents: input.personalEvents },
            now,
            zone,
            fmt,
            prefs,
        ).filter((reminder) => reminder.alertAt && reminderKindEnabled(reminder.kind, prefs));
    };
}

export function sampleReminders(input: PlanInput, now: number, until: number): Reminder[] {
    const derive = reminderDeriver(input);
    const seen = new Map<string, Reminder>();
    for (let t = now; t <= until + HOUR; t += HOUR) for (const reminder of derive(t)) seen.set(reminder.id, reminder);
    return [...seen.values()];
}

export function planAlerts(
    input: PlanInput,
    sampled: Reminder[],
    states: Map<string, AlertState>,
    now: number,
    until: number,
): PlanEntry[] {
    const { zone, prefs } = input;
    const instants = new Set<number>([now]);
    for (const reminder of sampled) {
        instants.add(Date.parse(reminder.alertAt!));
        const deferred = states.get(reminder.id)?.deferredUntil;
        if (deferred) instants.add(Date.parse(deferred));
    }
    if (prefs.pausedUntil) instants.add(Date.parse(prefs.pausedUntil));
    if (prefs.quietHoursEnabled && prefs.quietHoursEnd) {
        const last = todayIn(zone, new Date(until));
        for (let day = addDays(todayIn(zone, new Date(now)), -1); day <= last; day = addDays(day, 1))
            instants.add(Date.parse(atLocal(day, prefs.quietHoursEnd, zone)));
    }

    const derive = reminderDeriver(input);
    const quietHours = { enabled: prefs.quietHoursEnabled, start: prefs.quietHoursStart, end: prefs.quietHoursEnd };
    const planned = new Set<string>();
    const entries: PlanEntry[] = [];
    for (const t of [...instants].filter((ms) => ms >= now && ms <= until).sort((a, b) => a - b)) {
        for (const reminder of derive(t)) {
            const state = states.get(reminder.id);
            const due = dueAlert(reminder, {
                now: new Date(t),
                zone,
                quietHours,
                pausedUntil: prefs.pausedUntil,
                dismissed: !!state?.dismissedAt,
                deferredUntil: state?.deferredUntil,
            });
            if (!due || planned.has(due.key)) continue;
            planned.add(due.key);
            entries.push({
                at: t,
                key: due.key,
                message: { title: reminder.title, body: reminder.body, route: openReminderUrl(reminder), tag: due.key },
            });
        }
    }
    return entries;
}
