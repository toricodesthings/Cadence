import { OPEN_TASK_STATES } from "@cadence/contracts/task";
import { and, between, eq, inArray, isNotNull, ne, or, sql } from "drizzle-orm";
import {
    planAlerts,
    sampleReminders,
    type PlanEntry,
    type PlanHabitRow,
    type PlanInput,
} from "@cadence/domain/reminder-plan";
import type { ReminderHabit, ReminderTask } from "@cadence/domain/reminders";
import { addDays, todayIn, type LocalDate } from "@cadence/domain/time";
import { normalizeSettings } from "@cadence/contracts/settings";
import { withRls } from "../../platform/rls";
import { userZone } from "../../platform/user-zone";
import { devices, habitLogs, notificationState, taskPersonal, tasks, users } from "../../db/schema";
import { listEvents } from "../personal-events/personal-events.service";
import { loadHabitsForCaller } from "../habits/habits.service";
import { hydrateHabitLogs } from "../habits/habits.service";
import type { PushOutcome } from "./web-push";
import type { DbClient } from "../../platform/db";
import type { Tx } from "../../types/db";

export { planAlerts, sampleReminders, type PlanEntry, type PlanInput };

export const PLAN_HORIZON_MS = 7 * 24 * 3600_000;
const MAX_FAILURES = 10;
const HOUR = 3600_000;

export interface PushTarget {
    id: string;
    endpoint: string;
    p256dh: string;
    auth: string;
}
type Log = NonNullable<ReminderHabit["logs"]>[number];
export interface ReminderPlan {
    targets: PushTarget[];
    entries: PlanEntry[];
    until: number;
    zone?: string;
}

async function loadHabitLogs(tx: Tx, userId: string, habitRows: PlanHabitRow[], today: LocalDate, lastDay: LocalDate) {
    const logs = new Map<string, Map<string, Log>>();
    if (habitRows.length === 0) return logs;
    const turnsIds = habitRows.filter((h) => h.shareMode === "turns").map((h) => h.id);
    const soloIds = habitRows.filter((h) => h.shareMode !== "turns").map((h) => h.id);
    const fetchLogs = async (ids: string[], onlyMine: boolean) => {
        if (ids.length === 0) return [];
        const raw = await tx
            .select()
            .from(habitLogs)
            .where(
                and(
                    ...(onlyMine ? [eq(habitLogs.userId, userId)] : []),
                    inArray(habitLogs.habitId, ids),
                    between(habitLogs.targetDate, today, lastDay),
                ),
            );
        return hydrateHabitLogs(tx, raw);
    };
    const [soloLogs, turnsLogs] = await Promise.all([fetchLogs(soloIds, true), fetchLogs(turnsIds, false)]);
    for (const { habitId, status, targetDate, timeMarks } of [...soloLogs, ...turnsLogs]) {
        if (!logs.has(habitId)) logs.set(habitId, new Map());
        const existing = logs.get(habitId)!.get(targetDate);
        if (!existing || status === "COMPLETED" || status === "SKIPPED") {
            logs.get(habitId)!.set(targetDate, { targetDate, status, timeMarks });
        }
    }
    return logs;
}

export async function loadReminderPlan(db: DbClient, userId: string, now: Date): Promise<ReminderPlan | null> {
    const until = now.getTime() + PLAN_HORIZON_MS;
    return withRls(db, userId, async (tx) => {
        const [row] = await tx.select({ settings: users.settings }).from(users).where(eq(users.id, userId));
        if (!row) return null;
        const settings = normalizeSettings(row.settings ?? {});
        const prefs = settings.notifications;
        const zone = await userZone(tx, userId);
        if (!prefs.browser) return { targets: [], entries: [], until, zone };

        const targets = (await tx
            .select({ id: devices.id, endpoint: devices.endpoint, p256dh: devices.p256dh, auth: devices.auth })
            .from(devices)
            .where(
                and(eq(devices.userId, userId), eq(devices.enabled, true), isNotNull(devices.endpoint)),
            )) as PushTarget[];
        if (targets.length === 0) return { targets, entries: [], until, zone };

        const today = todayIn(zone, now);
        const lastDay = todayIn(zone, new Date(until));
        const iso = (ms: number) => new Date(ms).toISOString();
        const from = iso(now.getTime() - 24 * HOUR);
        const to = iso(until + HOUR);
        const ahead = prefs.dueHeadsUpDays;
        const taskRows: ReminderTask[] = await tx
            .select({
                id: tasks.id,
                title: tasks.title,
                state: tasks.state,
                projectId: tasks.projectId,
                dueDate: tasks.dueDate,
                reminderAt: tasks.reminderAt,
                reminderSilenced: tasks.reminderSilenced,
                waitingOn: tasks.waitingOn,
                waitingReminder: tasks.waitingReminder,
                createdAt: tasks.createdAt,
                scheduledStart: tasks.scheduledStart,
                scheduledEnd: tasks.scheduledEnd,
                recurrenceRule: tasks.recurrenceRule,
                interactionMode: tasks.interactionMode,
            })
            .from(tasks)
            .where(
                and(
                    eq(tasks.userId, userId),
                    inArray(tasks.state, OPEN_TASK_STATES),
                    or(
                        sql`${tasks.reminderAt} BETWEEN ${from}::timestamptz AND ${to}::timestamptz`,
                        sql`${tasks.waitingReminder} BETWEEN ${from}::timestamptz AND ${to}::timestamptz`,
                        between(tasks.dueDate, today, lastDay),
                        ...(ahead ? [between(tasks.dueDate, addDays(today, ahead), addDays(lastDay, ahead))] : []),
                        sql`${tasks.scheduledStart} BETWEEN ${from}::timestamptz AND ${iso(until + 4 * HOUR)}::timestamptz`,
                        and(isNotNull(tasks.recurrenceRule), isNotNull(tasks.scheduledStart)),
                    ),
                ),
            );

        const personalRows = await tx
            .select({
                id: tasks.id,
                title: tasks.title,
                state: tasks.state,
                projectId: tasks.projectId,
                reminderAt: taskPersonal.reminderAt,
                reminderSilenced: taskPersonal.reminderSilenced,
                createdAt: taskPersonal.createdAt,
                interactionMode: tasks.interactionMode,
            })
            .from(taskPersonal)
            .innerJoin(tasks, eq(taskPersonal.taskId, tasks.id))
            .where(
                and(
                    eq(taskPersonal.userId, userId),
                    ne(tasks.userId, userId),
                    eq(tasks.state, "ACTIVE"),
                    sql`${taskPersonal.reminderAt} BETWEEN ${from}::timestamptz AND ${to}::timestamptz`,
                ),
            );
        for (const row of personalRows) {
            taskRows.push({
                ...row,
                dueDate: null,
                waitingOn: null,
                waitingReminder: null,
                scheduledStart: null,
                scheduledEnd: null,
                recurrenceRule: null,
            });
        }

        const { rows: allActiveHabits } = await loadHabitsForCaller(tx, userId, { archived: false, zone });
        const habitRows: PlanHabitRow[] = allActiveHabits
            .filter((h) => h.access !== "view" && h.reminderEnabled)
            .map((h) => ({ ...h, callerId: userId, ownerId: h.userId }));
        const logs = await loadHabitLogs(tx, userId, habitRows, today, lastDay);

        const personal = settings.calendar.personalEvents;
        const input: PlanInput = {
            zone,
            prefs,
            hour12: settings.dateTime.timeDisplay !== "24h",
            tasks: taskRows,
            habits: habitRows,
            logs,
            personalEvents: personal.enabled ? await listEvents(tx, userId) : [],
        };
        const sampled = sampleReminders(input, now.getTime(), until);
        if (sampled.length === 0) return { targets, entries: [], until, zone };

        const states = await tx
            .select({
                triggerId: notificationState.triggerId,
                dismissedAt: notificationState.dismissedAt,
                deferredUntil: notificationState.deferredUntil,
            })
            .from(notificationState)
            .where(
                and(
                    eq(notificationState.userId, userId),
                    inArray(
                        notificationState.triggerId,
                        sampled.map((reminder) => reminder.id),
                    ),
                    or(isNotNull(notificationState.dismissedAt), isNotNull(notificationState.deferredUntil)),
                ),
            );
        const stateOf = new Map(states.map(({ triggerId, ...state }) => [triggerId, state]));
        return { targets, entries: planAlerts(input, sampled, stateOf, now.getTime(), until), until, zone };
    });
}

export interface DeviceOutcome {
    lastSuccessAt?: string;
    failures: number;
    gone?: boolean;
}

export function recordOutcome(
    outcomes: Record<string, DeviceOutcome>,
    deviceId: string,
    outcome: PushOutcome,
    at: Date,
) {
    const seen = outcomes[deviceId] ?? { failures: 0 };
    if (outcome === "accepted") outcomes[deviceId] = { lastSuccessAt: at.toISOString(), failures: 0 };
    else if (outcome === "gone") outcomes[deviceId] = { ...seen, gone: true };
    else outcomes[deviceId] = { ...seen, failures: seen.failures + 1 };
}

export function mergeOutcomes(
    older: Record<string, DeviceOutcome>,
    newer: Record<string, DeviceOutcome>,
): Record<string, DeviceOutcome> {
    const merged = { ...older };
    for (const [id, next] of Object.entries(newer)) {
        const prev = merged[id];
        merged[id] =
            prev && !next.lastSuccessAt
                ? {
                      lastSuccessAt: prev.lastSuccessAt,
                      failures: prev.failures + next.failures,
                      gone: prev.gone || next.gone,
                  }
                : { ...next, gone: prev?.gone || next.gone };
    }
    return merged;
}

export async function settleOutcomes(db: DbClient, userId: string, outcomes: Record<string, DeviceOutcome>) {
    const entries = Object.entries(outcomes);
    if (entries.length === 0) return;
    await withRls(db, userId, async (tx) => {
        for (const [id, outcome] of entries) {
            const mine = and(eq(devices.id, id), eq(devices.userId, userId));
            if (outcome.gone) await tx.delete(devices).where(mine);
            else if (outcome.lastSuccessAt)
                await tx
                    .update(devices)
                    .set({ lastSuccessAt: outcome.lastSuccessAt, failureCount: outcome.failures })
                    .where(mine);
            else
                await tx
                    .update(devices)
                    .set({ failureCount: sql`${devices.failureCount} + ${outcome.failures}` })
                    .where(mine);
        }
        await tx
            .delete(devices)
            .where(and(eq(devices.userId, userId), sql`${devices.failureCount} >= ${MAX_FAILURES}`));
    });
}

export const deliveryKey = (key: string, deviceId: string) => `${key}|${deviceId}`;
