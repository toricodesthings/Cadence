import { beforeEach, describe, expect, it } from "vitest";
import { setUserZone } from "../../../../app/lib/utils/user-zone";
import { dayLoads, formatDayMinutes, lightestDay } from "../../../../app/lib/utils/task/day-load";

describe("day load", () => {
    const start = "2026-09-21";
    beforeEach(() => setUserZone("America/Toronto"));

    it("weights by effort and picks the earliest lightest day", () => {
        const loads = dayLoads(
            [
                { dueDate: "2026-09-21", scheduledStart: null, scheduledEnd: null, effort: 3 },
                { dueDate: "2026-09-22", scheduledStart: null, scheduledEnd: null, effort: null },
                { dueDate: "2026-09-22", scheduledStart: null, scheduledEnd: null, effort: 1 },
                { dueDate: null, scheduledStart: "2026-09-23T13:00:00Z", scheduledEnd: null, effort: 1 },
                { dueDate: "2026-10-30", scheduledStart: null, scheduledEnd: null, effort: 3 },
            ],
            start,
            3,
        );
        expect([...loads.values()]).toEqual([3, 3, 1]);
        expect(lightestDay(loads)).toBe("2026-09-23");
        expect(lightestDay(dayLoads([], start))).toBe("2026-09-21");
    });

    it("weighs each task by its load share, never a routine", () => {
        const day = { dueDate: start, scheduledStart: null, scheduledEnd: null, effort: 2 as const, isHabit: false };
        const loads = dayLoads(
            [
                { ...day, share: 0.5 },
                { ...day, share: 0 },
                { ...day, share: 0, isHabit: true },
            ],
            start,
            1,
            undefined,
            (t) => t.share,
        );
        expect(loads.get(start)).toBe(2);
    });

    it("weighs a timed block by its hours, so a long class is not light", () => {
        const loads = dayLoads(
            [
                {
                    dueDate: null,
                    scheduledStart: "2026-09-21T13:00:00Z",
                    scheduledEnd: "2026-09-21T16:00:00Z",
                    effort: 1,
                },
            ],
            start,
            2,
        );
        expect([...loads.values()]).toEqual([3, 0]);
    });

    it("counts each routine block as 1, so a day full of routines is not free", () => {
        const loads = dayLoads(
            [
                { dueDate: "2026-09-21", scheduledStart: null, scheduledEnd: null, effort: null, isHabit: true },
                {
                    dueDate: null,
                    scheduledStart: "2026-09-21T12:00:00Z",
                    scheduledEnd: null,
                    effort: null,
                    isHabit: true,
                },
            ],
            start,
            2,
        );
        expect([...loads.values()]).toEqual([2, 0]);
        expect(lightestDay(loads)).toBe("2026-09-22");
    });

    it("weighs an unset effort by its guess, and a chosen effort over it", () => {
        const loads = dayLoads(
            [
                { dueDate: "2026-09-21", scheduledStart: null, scheduledEnd: null, effort: null },
                { dueDate: "2026-09-22", scheduledStart: null, scheduledEnd: null, effort: 3 },
            ],
            start,
            2,
            () => 1,
        );
        expect([...loads.values()]).toEqual([1, 3]);
    });

    it("reads as about 4 h", () => {
        expect([45, 240, 250, 90].map(formatDayMinutes)).toEqual(["45 min", "4 h", "4 h 15 min", "1 h 30 min"]);
    });
});
