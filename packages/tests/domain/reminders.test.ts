import { describe, expect, it } from "vitest";
import { SETTINGS_DEFAULTS } from "@cadence/contracts/settings";
import {
    applyPresentationRules,
    computeDeferUntil,
    deadlineReminderAt,
    DEFAULT_REMINDER_PREFS,
    deriveReminders,
    dueAlert,
    nextPersonalEventDay,
    openReminderUrl,
    personalEventDay,
    type Reminder,
    type ReminderHabit,
    type ReminderTask,
} from "@cadence/domain/reminders";

const zone = "America/Toronto";
const fmt = { time: (i: string) => i.slice(11, 16), date: (d: string) => d };
const quiet = { enabled: false, start: "00:00", end: "23:59" };
const task = (over: Partial<ReminderTask>): ReminderTask => ({
    id: "t1",
    title: "Pay rent",
    state: "ACTIVE",
    projectId: null,
    dueDate: null,
    reminderAt: null,
    reminderSilenced: false,
    waitingOn: null,
    waitingReminder: null,
    ...over,
});
const derive = (tasks: ReminderTask[], now: string, habits: ReminderHabit[] = [], prefs = {}) =>
    deriveReminders({ tasks, habits }, new Date(now), zone, fmt, prefs);
const event = { id: "e1", label: "Mum's birthday", monthDay: "10-20", emoji: null, notify: true, startedOn: null };

describe("deriveReminders", () => {
    it("alerts a deadline at 09:00 on its day, not at midnight", () => {
        const [due] = derive([task({ dueDate: "2026-10-07" })], "2026-10-07T12:00:00-04:00");
        expect(due.triggerAt).toBe("2026-10-07T04:00:00.000Z");
        expect(due.alertAt).toBe("2026-10-07T13:00:00.000Z");
    });

    it("never calls a Fixed block due or overdue, even with a stray dueDate", () => {
        expect(
            derive([task({ dueDate: "2026-10-05", interactionMode: "timetable" })], "2026-10-07T12:00:00-04:00"),
        ).toEqual([]);
    });

    it("never alerts a deadline for a task made after the alert time", () => {
        const [due] = derive(
            [task({ dueDate: "2026-10-07", createdAt: "2026-10-07T10:00:00-04:00" })],
            "2026-10-07T12:00:00-04:00",
        );
        expect(due.alertAt).toBeNull();
    });

    it("routes a tap to the view that shows the task, not Capture", () => {
        const now = "2026-10-07T12:00:00-04:00";
        const route = (over: Partial<ReminderTask>) => derive([task({ dueDate: "2026-10-07", ...over })], now)[0].route;
        expect(route({})).toBe("/today");
        expect(route({ dueDate: "2026-10-05" })).toBe("/today");
        expect(route({ projectId: "p1" })).toBe("/project/p1");
        const [ahead] = derive([task({ dueDate: "2026-10-08" })], now, [], { dueHeadsUpDays: 1 });
        expect(ahead.route).toBe("/upcoming");
    });

    it("alerts a routine one lead time before its target", () => {
        const habit = {
            id: "h1",
            title: "Gym",
            archived: false,
            reminderEnabled: true,
            targetTime: "18:00",
            targetTimes: null,
            logs: [{ targetDate: "2026-10-07", status: "PENDING" }],
        } as ReminderHabit;
        const [r] = derive([], "2026-10-07T17:00:00-04:00", [habit], { habitReminderLeadMinutes: 30 });
        expect(Date.parse(r.triggerAt)).toBe(Date.parse("2026-10-07T18:00:00-04:00"));
        expect(Date.parse(r.alertAt!)).toBe(Date.parse("2026-10-07T17:30:00-04:00"));
    });

    describe("routine at set times", () => {
        const meds = (timeMarks: Record<string, { status: "COMPLETED" | "SKIPPED"; at: string }> | null) =>
            ({
                id: "h2",
                title: "Medication",
                archived: false,
                reminderEnabled: true,
                targetTime: null,
                targetTimes: null,
                times: ["08:00", "14:00", "20:00"],
                logs: [{ targetDate: "2026-10-07", status: "PENDING", timeMarks }],
            }) as ReminderHabit;

        it("reminds each open time on its own, with its own id", () => {
            const rs = derive([], "2026-10-07T13:00:00-04:00", [meds(null)]);
            expect(rs.map((r) => r.id)).toEqual(["habit-reminder::h2::2026-10-07::14:00"]);
        });

        it("stops reminding a time once it is marked, and leaves the others", () => {
            const marks = { "14:00": { status: "COMPLETED" as const, at: "2026-10-07T18:07:00.000Z" } };
            const rs = derive([], "2026-10-07T15:00:00-04:00", [meds(marks)]);
            expect(rs.map((r) => r.id)).not.toContain("habit-reminder::h2::2026-10-07::14:00");
        });

        it("reminds on an untouched day's virtual log, with no marks yet", () => {
            expect(derive([], "2026-10-07T07:30:00-04:00", [meds(null)]).map((r) => r.id)).toContain(
                "habit-reminder::h2::2026-10-07::08:00",
            );
        });
    });
});

describe("reminder prefs", () => {
    it("default prefs match the settings defaults", () => {
        for (const [key, value] of Object.entries(DEFAULT_REMINDER_PREFS)) {
            expect(SETTINGS_DEFAULTS.notifications[key as keyof typeof SETTINGS_DEFAULTS.notifications]).toEqual(value);
        }
    });

    it("alerts a deadline at the user's morning time", () => {
        const [due] = derive([task({ dueDate: "2026-10-07" })], "2026-10-07T12:00:00-04:00", [], {
            morningTime: "07:30",
        });
        expect(due.alertAt).toBe("2026-10-07T11:30:00.000Z");
    });

    it("lists a missed deadline only for the chosen days", () => {
        const t = task({ dueDate: "2026-10-04" });
        expect(derive([t], "2026-10-07T12:00:00-04:00", [], { overdueDays: 3 })).toHaveLength(1);
        expect(derive([t], "2026-10-07T12:00:00-04:00", [], { overdueDays: 1 })).toHaveLength(0);
    });

    it("adds a separate heads-up the chosen days before a deadline", () => {
        const t = task({ dueDate: "2026-10-14" });
        expect(derive([t], "2026-10-12T12:00:00-04:00")).toHaveLength(0);
        const [ahead] = derive([t], "2026-10-12T12:00:00-04:00", [], { dueHeadsUpDays: 2 });
        expect(ahead.id).toBe("task-due::t1::2026-10-14::ahead");
        expect(ahead.alertAt).toBe("2026-10-12T13:00:00.000Z");
        expect(derive([t], "2026-10-13T12:00:00-04:00", [], { dueHeadsUpDays: 2 })).toHaveLength(0);
    });
});

describe("timed blocks", () => {
    const block = (over: Partial<ReminderTask> = {}) =>
        task({ scheduledStart: "2026-10-07T14:00:00-04:00", scheduledEnd: "2026-10-07T15:00:00-04:00", ...over });

    it("alerts 10 minutes before a block, 30 before a Fixed one", () => {
        const [plain] = derive([block()], "2026-10-07T13:00:00-04:00");
        expect(Date.parse(plain.alertAt!)).toBe(Date.parse("2026-10-07T13:50:00-04:00"));
        const [fixed] = derive([block({ interactionMode: "timetable" })], "2026-10-07T13:00:00-04:00");
        expect(Date.parse(fixed.alertAt!)).toBe(Date.parse("2026-10-07T13:30:00-04:00"));
    });

    it("stays relevant until the block starts; a reminder until its day ends", () => {
        const [plain] = derive([block()], "2026-10-07T13:00:00-04:00");
        expect(Date.parse(plain.relevantUntil!)).toBe(Date.parse("2026-10-07T14:00:00-04:00"));
        const [reminded] = derive([block({ reminderAt: "2026-10-07T13:00:00-04:00" })], "2026-10-07T13:00:00-04:00");
        expect(Date.parse(reminded.relevantUntil!)).toBe(Date.parse("2026-10-08T00:00:00-04:00"));
    });

    it("skips far-off, finished and explicitly reminded blocks", () => {
        expect(derive([block()], "2026-10-07T08:00:00-04:00")).toHaveLength(0);
        expect(derive([block()], "2026-10-07T14:45:00-04:00")).toHaveLength(0);
        expect(
            derive([block({ reminderAt: "2026-10-07T13:00:00-04:00" })], "2026-10-07T13:00:00-04:00").map(
                (r) => r.kind,
            ),
        ).toEqual(["task-reminder"]);
    });

    it("expands a repeating block into today's occurrence at the same local time", () => {
        const weekly = block({
            scheduledStart: "2026-09-02T14:00:00-04:00",
            scheduledEnd: "2026-09-02T15:00:00-04:00",
            recurrenceRule: "FREQ=WEEKLY;BYDAY=WE",
            interactionMode: "timetable",
        });
        const [r] = derive([weekly], "2026-10-07T13:00:00-04:00");
        expect(r.id).toBe(`block-start::t1::${new Date("2026-10-07T14:00:00-04:00").toISOString()}`);
        expect(derive([weekly], "2026-10-08T13:00:00-04:00")).toHaveLength(0);
    });
});

describe("yearly events", () => {
    const events = (now: string, eventDaysBefore: number[]) =>
        deriveReminders({ tasks: [], habits: [], personalEvents: [event] }, new Date(now), zone, fmt, {
            eventDaysBefore,
        });

    it("nudges on each chosen day, each its own occurrence", () => {
        expect(events("2026-10-20T08:00:00-04:00", [0, 1, 7]).map((r) => r.body)).toEqual(["Today"]);
        expect(events("2026-10-19T08:00:00-04:00", [0, 1, 7]).map((r) => [r.id, r.body])).toEqual([
            ["personal-event::e1::2026-10-20::1d", "Tomorrow"],
        ]);
        expect(events("2026-10-13T08:00:00-04:00", [0, 1, 7]).map((r) => r.body)).toEqual(["In 7 days"]);
        expect(events("2026-10-13T08:00:00-04:00", [0])).toHaveLength(0);
    });

    it("looks ahead across New Year", () => {
        const jan = { ...event, monthDay: "01-03" };
        const [r] = deriveReminders(
            { tasks: [], habits: [], personalEvents: [jan] },
            new Date("2026-12-27T08:00:00-05:00"),
            zone,
            fmt,
            { eventDaysBefore: [7] },
        );
        expect(r.id).toBe("personal-event::e1::2027-01-03::7d");
    });
});

describe("dueAlert", () => {
    const reminder = (over: Partial<Reminder> = {}): Reminder => ({
        id: "task-reminder::t1::x",
        kind: "task-reminder",
        title: "t",
        body: "b",
        triggerAt: "2026-10-07T10:00:00-04:00",
        alertAt: "2026-10-07T10:00:00-04:00",
        entityId: "t1",
        route: "/",
        priority: "high",
        ...over,
    });
    const gate = (now: string, over = {}) => ({
        now: new Date(now),
        zone,
        quietHours: quiet,
        dismissed: false,
        ...over,
    });

    it("sends from the alert instant until the late bound", () => {
        expect(dueAlert(reminder(), gate("2026-10-07T09:59:00-04:00"))).toBeNull();
        expect(dueAlert(reminder(), gate("2026-10-07T10:00:30-04:00"))?.key).toBe("task-reminder::t1::x");
        expect(dueAlert(reminder(), gate("2026-10-07T10:16:00-04:00"))).toBeNull();
    });

    it("keeps a deadline alert alive until the day ends", () => {
        const due = reminder({ kind: "task-due", alertAt: "2026-10-07T09:00:00-04:00" });
        expect(dueAlert(due, gate("2026-10-07T20:00:00-04:00"))).not.toBeNull();
        expect(dueAlert(due, gate("2026-10-08T00:30:00-04:00"))).toBeNull();
    });

    it("is silent while paused, then resumes", () => {
        const pausedUntil = "2026-10-07T11:00:00-04:00";
        expect(dueAlert(reminder(), gate("2026-10-07T10:01:00-04:00", { pausedUntil }))).toBeNull();
        expect(
            dueAlert(reminder(), gate("2026-10-07T10:01:00-04:00", { pausedUntil: "2026-10-07T10:00:30-04:00" })),
        ).not.toBeNull();
    });

    it("silences every alert in quiet hours, high priority included", () => {
        const q = { enabled: true, start: "09:00", end: "11:00" };
        expect(dueAlert(reminder(), gate("2026-10-07T10:01:00-04:00", { quietHours: q }))).toBeNull();
    });

    describe("holds what quiet hours silenced until they end, while it is still relevant", () => {
        const night = { enabled: true, start: "22:00", end: "08:00" };
        const classAlert = reminder({
            kind: "block-start",
            alertAt: "2026-10-09T07:35:00-04:00",
            relevantUntil: "2026-10-09T08:35:00-04:00",
        });

        it("sends it when quiet hours end, within the late bound from then", () => {
            expect(dueAlert(classAlert, gate("2026-10-09T07:40:00-04:00", { quietHours: night }))).toBeNull();
            expect(dueAlert(classAlert, gate("2026-10-09T08:00:00-04:00", { quietHours: night }))?.key).toBe(
                "task-reminder::t1::x",
            );
            expect(dueAlert(classAlert, gate("2026-10-09T08:16:00-04:00", { quietHours: night }))).toBeNull();
        });

        it("still sends an unheld alert at a block's start (a lead of 0)", () => {
            const atStart = reminder({
                kind: "block-start",
                alertAt: "2026-10-09T14:00:00-04:00",
                relevantUntil: "2026-10-09T14:00:00-04:00",
            });
            expect(dueAlert(atStart, gate("2026-10-09T14:00:09-04:00", { quietHours: night }))).not.toBeNull();
        });

        it("drops a block that started before quiet hours ended", () => {
            const early = reminder({
                kind: "block-start",
                alertAt: "2026-10-09T07:00:00-04:00",
                relevantUntil: "2026-10-09T07:50:00-04:00",
            });
            expect(dueAlert(early, gate("2026-10-09T08:00:00-04:00", { quietHours: night }))).toBeNull();
        });

        it("drops a late-night routine time once its day is over", () => {
            const dose = reminder({
                kind: "habit-reminder",
                alertAt: "2026-10-09T23:30:00-04:00",
                relevantUntil: "2026-10-10T00:00:00-04:00",
            });
            expect(dueAlert(dose, gate("2026-10-10T08:00:00-04:00", { quietHours: night }))).toBeNull();
        });

        it("holds through a pause the same way", () => {
            const pausedUntil = "2026-10-07T10:30:00-04:00";
            const held = reminder({ relevantUntil: "2026-10-08T00:00:00-04:00" });
            expect(dueAlert(held, gate("2026-10-07T10:31:00-04:00", { pausedUntil }))).not.toBeNull();
            expect(dueAlert(held, gate("2026-10-07T10:46:00-04:00", { pausedUntil }))).toBeNull();
        });

        it("still sends a deferral past its original day", () => {
            const stale = reminder({ relevantUntil: "2026-10-08T00:00:00-04:00" });
            const deferredUntil = "2026-10-08T09:00:00-04:00";
            expect(dueAlert(stale, gate("2026-10-08T09:01:00-04:00", { deferredUntil }))?.key).toBe(
                `task-reminder::t1::x@${deferredUntil}`,
            );
        });
    });

    it("skips dismissed ones and re-delivers a deferral under a new key", () => {
        expect(dueAlert(reminder(), gate("2026-10-07T10:01:00-04:00", { dismissed: true }))).toBeNull();
        const deferred = "2026-10-07T12:00:00-04:00";
        expect(dueAlert(reminder(), gate("2026-10-07T11:00:00-04:00", { deferredUntil: deferred }))).toBeNull();
        expect(dueAlert(reminder(), gate("2026-10-07T12:02:00-04:00", { deferredUntil: deferred }))?.key).toBe(
            `task-reminder::t1::x@${deferred}`,
        );
    });
});

describe("yearly event dates", () => {
    it("clamps a day past the month's end", () => {
        expect(personalEventDay("02-29", 2025)).toBe("2025-02-28");
        expect(personalEventDay("04-31", 2026)).toBe("2026-04-30");
    });

    it("returns the next day on or after today", () => {
        expect(nextPersonalEventDay("11-04", "2026-03-24")).toBe("2026-11-04");
        expect(nextPersonalEventDay("01-10", "2026-03-24")).toBe("2027-01-10");
        expect(nextPersonalEventDay("02-29", "2026-03-01")).toBe("2027-02-28");
        expect(nextPersonalEventDay("02-29", "2027-03-01")).toBe("2028-02-29");
    });
});

describe("openReminderUrl", () => {
    it("adds focus params for tasks and habits, skips them for personal events", () => {
        expect(openReminderUrl({ route: null, entityId: "t1", kind: "task-reminder" })).toBeNull();
        expect(openReminderUrl({ route: "/today", entityId: null, kind: "task-reminder" })).toBe("/today");
        expect(openReminderUrl({ route: "/today", entityId: "t1", kind: "task-due" })).toBe(
            "/today?focusKind=task&focusId=t1&focusSource=notification",
        );
        expect(openReminderUrl({ route: "/routines", entityId: "h1", kind: "habit-reminder" })).toBe(
            "/routines?focusKind=habit&focusId=h1&focusSource=notification",
        );
        expect(openReminderUrl({ route: "/events", entityId: "e1", kind: "personal-event" })).toBe("/events");
    });
});

describe("deferral and deadline helpers", () => {
    it("computes deadline reminders and defers with evening rollover", () => {
        expect(deadlineReminderAt({ dueDate: "2026-10-07", scheduledStart: null }, zone, "09:00")).toBe(
            "2026-10-07T13:00:00.000Z",
        );
        expect(deadlineReminderAt({ dueDate: "2026-10-07", scheduledStart: "2026-10-07T16:00:00.000Z" }, zone)).toBe(
            "2026-10-07T16:00:00.000Z",
        );
        const now = new Date("2026-10-07T23:30:00.000Z");
        expect(computeDeferUntil("10_minutes", now, zone)).toBe("2026-10-07T23:40:00.000Z");
        expect(computeDeferUntil("this_evening", now, zone, { eveningTime: "19:00" })).toBe("2026-10-08T23:00:00.000Z");
        expect(computeDeferUntil("tomorrow", now, zone, { morningTime: "08:30" })).toBe("2026-10-08T12:30:00.000Z");
        expect(computeDeferUntil("this_evening", now, zone)).toBe("2026-10-08T23:00:00.000Z");
        expect(computeDeferUntil("tomorrow", now, zone)).toBe("2026-10-08T13:00:00.000Z");
    });

    it("filters dismissed and actively deferred notifications", () => {
        const now = new Date("2026-10-07T14:00:00.000Z");
        const items = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
        const kept = applyPresentationRules(
            items,
            {
                dismissedIds: new Set(["a"]),
                deferredUntil: new Map([
                    ["b", "2026-10-07T15:00:00.000Z"],
                    ["c", "2026-10-07T13:00:00.000Z"],
                ]),
            },
            now,
        );
        expect(kept.map((item) => item.id)).toEqual(["c", "d"]);
    });
});
