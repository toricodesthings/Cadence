import { describe, expect, it } from "vitest";
import { SETTINGS_DEFAULTS } from "@cadence/contracts/settings";
import { planAlerts, sampleReminders, type PlanInput } from "@cadence/domain/reminder-plan";

describe("reminder-plan", () => {
    const baseInput: PlanInput = {
        zone: "America/Toronto",
        prefs: { ...SETTINGS_DEFAULTS.notifications, browser: true },
        hour12: true,
        tasks: [
            {
                id: "t1",
                title: "Call dentist",
                state: "ACTIVE",
                projectId: null,
                dueDate: null,
                reminderAt: "2026-10-07T14:00:00.000Z",
                reminderSilenced: false,
                waitingOn: null,
                waitingReminder: null,
            },
        ],
        habits: [],
        logs: new Map(),
        personalEvents: [],
    };

    it("samples reminders and plans alerts with notification focus route", () => {
        const now = Date.parse("2026-10-07T13:00:00.000Z");
        const until = Date.parse("2026-10-07T16:00:00.000Z");
        const sampled = sampleReminders(baseInput, now, until);
        expect(sampled).toHaveLength(1);
        const planned = planAlerts(baseInput, sampled, new Map(), now, until);
        expect(planned).toHaveLength(1);
        expect(planned[0]?.message.route).toBe("/?focusKind=task&focusId=t1&focusSource=notification");
    });

    it("skips dismissed alerts", () => {
        const now = Date.parse("2026-10-07T13:00:00.000Z");
        const until = Date.parse("2026-10-07T16:00:00.000Z");
        const sampled = sampleReminders(baseInput, now, until);
        const states = new Map([[sampled[0].id, { dismissedAt: "2026-10-07T13:30:00.000Z", deferredUntil: null }]]);
        expect(planAlerts(baseInput, sampled, states, now, until)).toEqual([]);
    });
});
