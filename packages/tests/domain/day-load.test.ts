import { describe, expect, it } from "vitest";
import { dayLoads, dayMinutes, lightestDay, loadWord } from "@cadence/domain/day-load";

describe("day-load", () => {
    it("scores loads per local day and picks the lightest day", () => {
        const loads = dayLoads(
            [
                {
                    dueDate: "2026-10-20",
                    scheduledStart: null,
                    scheduledEnd: null,
                    effort: 3,
                    isHabit: false,
                },
                {
                    dueDate: null,
                    scheduledStart: "2026-10-21T02:00:00.000Z",
                    scheduledEnd: "2026-10-21T03:00:00.000Z",
                    effort: 1,
                    isHabit: false,
                },
            ],
            "2026-10-20",
            "America/Toronto",
            3,
        );
        expect(loads.get("2026-10-20")).toBe(4);
        expect(loads.get("2026-10-21")).toBe(0);
        expect(lightestDay(loads)).toBe("2026-10-21");
        expect([0, 2, 5, 6].map(loadWord)).toEqual(["free", "light", "steady", "busy"]);
    });

    it("sums known minutes and counts unsized non-span tasks", () => {
        const result = dayMinutes(
            [
                {
                    dueDate: "2026-10-20",
                    endDate: null,
                    scheduledStart: null,
                    scheduledEnd: null,
                    durationEstimate: 30,
                    isHabit: false,
                },
                {
                    dueDate: "2026-10-20",
                    endDate: null,
                    scheduledStart: null,
                    scheduledEnd: null,
                    durationEstimate: null,
                    isHabit: false,
                },
                {
                    dueDate: "2026-10-20",
                    endDate: "2026-10-22",
                    scheduledStart: null,
                    scheduledEnd: null,
                    durationEstimate: 60,
                    isHabit: false,
                },
                {
                    dueDate: null,
                    endDate: null,
                    scheduledStart: "2026-10-20T14:00:00.000Z",
                    scheduledEnd: "2026-10-20T15:30:00.000Z",
                    durationEstimate: null,
                    isHabit: false,
                },
                {
                    dueDate: "2026-10-20",
                    endDate: null,
                    scheduledStart: null,
                    scheduledEnd: null,
                    durationEstimate: 30,
                    isHabit: true,
                },
            ],
            () => null,
        );
        expect(result).toEqual({ minutes: 120, unsized: 1 });
    });

    it("counts a guess only once it is supported", () => {
        const task = {
            dueDate: "2026-10-20",
            endDate: null,
            scheduledStart: null,
            scheduledEnd: null,
            durationEstimate: null,
            isHabit: false,
        };
        expect(dayMinutes([task], () => ({ state: "supported", minutes: 45 }))).toEqual({ minutes: 45, unsized: 0 });
        expect(dayMinutes([task], () => ({ state: "tentative", minutes: 30 }))).toEqual({ minutes: 0, unsized: 1 });
    });
});
