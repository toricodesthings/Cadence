import { describe, expect, it } from "vitest";
import { DomainError } from "@cadence/domain/errors";
import {
    classifyTaskReadShape,
    hasPassed,
    hasTaskTemporalMutation,
    isPassiveTimetableTask,
    isTimedFixedSeries,
    mergeTemporal,
    normalizeHiddenUntil,
    normalizeTaskTemporalFields,
    rescheduleToDay,
    scheduleKind,
    supportsManualTaskCompletion,
    temporalOf,
    type TaskReadShape,
    type TaskTemporal,
} from "@cadence/domain/task-temporal";

const TORONTO = "America/Toronto";

describe("normalizeTaskTemporalFields", () => {
    it("keeps a deadline as a LocalDate", () => {
        expect(normalizeTaskTemporalFields({ dueDate: "2026-03-10" }, TORONTO)).toEqual({
            dueDate: "2026-03-10",
            endDate: null,
            scheduledStart: null,
            scheduledEnd: null,
            zone: null,
        });
    });

    it("keeps a multi-day all-day task on LocalDates", () => {
        expect(normalizeTaskTemporalFields({ dueDate: "2026-03-10", endDate: "2026-03-12" }, TORONTO)).toMatchObject({
            dueDate: "2026-03-10",
            endDate: "2026-03-12",
        });
    });

    it("stores a timed block as instants plus the zone it was planned in", () => {
        expect(
            normalizeTaskTemporalFields(
                {
                    scheduledStart: "2026-03-10T14:00:00.000Z",
                    scheduledEnd: "2026-03-10T15:30:00.000Z",
                    dueDate: "2026-03-10",
                },
                TORONTO,
            ),
        ).toEqual({
            dueDate: "2026-03-10",
            endDate: null,
            scheduledStart: "2026-03-10T14:00:00.000Z",
            scheduledEnd: "2026-03-10T15:30:00.000Z",
            zone: TORONTO,
        });
        expect(
            normalizeTaskTemporalFields({ scheduledStart: "2026-03-10T14:00:00Z", zone: "Asia/Tokyo" }, TORONTO).zone,
        ).toBe("Asia/Tokyo");
    });

    it("clears everything when nothing is given", () => {
        expect(normalizeTaskTemporalFields({}, TORONTO)).toEqual({
            dueDate: null,
            endDate: null,
            scheduledStart: null,
            scheduledEnd: null,
            zone: null,
        });
    });

    it("rejects bad shapes", () => {
        expect(() => normalizeTaskTemporalFields({ endDate: "2026-03-10" }, TORONTO)).toThrow(DomainError);
        expect(() => normalizeTaskTemporalFields({ dueDate: "2026-03-12", endDate: "2026-03-10" }, TORONTO)).toThrow(
            DomainError,
        );
        expect(() => normalizeTaskTemporalFields({ scheduledStart: "2026-03-10" }, TORONTO)).toThrow(DomainError);
        expect(() => normalizeTaskTemporalFields({ dueDate: "2026-03-10T12:00:00Z" }, TORONTO)).toThrow(DomainError);
        expect(() =>
            normalizeTaskTemporalFields({ dueDate: "2026-03-10", scheduledEnd: "2026-03-10T13:00:00Z" }, TORONTO),
        ).toThrow(DomainError);
        expect(() =>
            normalizeTaskTemporalFields(
                { scheduledStart: "2026-03-10T14:00:00Z", scheduledEnd: "2026-03-10T13:00:00Z" },
                TORONTO,
            ),
        ).toThrow(DomainError);
        expect(() =>
            normalizeTaskTemporalFields({ scheduledStart: "2026-03-10T14:00:00Z", endDate: "2026-03-12" }, TORONTO),
        ).toThrow(DomainError);
        expect(() =>
            normalizeTaskTemporalFields(
                { dueDate: "2026-03-10", scheduledStart: "2026-03-10T14:00:00Z", zone: "Not/AZone" },
                TORONTO,
            ),
        ).toThrow(DomainError);
        expect(() => normalizeTaskTemporalFields({ dueDate: "2026-03-10" }, "Not/AZone")).toThrow(DomainError);
    });

    it("hide-until is a day", () => {
        expect(normalizeHiddenUntil("2026-03-10")).toBe("2026-03-10");
        expect(normalizeHiddenUntil(null)).toBeNull();
        expect(() => normalizeHiddenUntil("2026-03-10T04:00:00.000Z")).toThrow(DomainError);
    });
});

describe("rescheduleToDay", () => {
    const timed: TaskTemporal = {
        dueDate: null,
        endDate: null,
        scheduledStart: "2026-10-30T18:35:00.000Z",
        scheduledEnd: "2026-10-30T19:50:00.000Z",
        zone: TORONTO,
    };

    it("keeps the wall time across a DST change", () => {
        const moved = rescheduleToDay(timed, "2026-11-03", TORONTO);
        expect(moved.scheduledStart).toBe("2026-11-03T19:35:00.000Z");
        expect(moved.scheduledEnd).toBe("2026-11-03T20:50:00.000Z");
        expect(moved.zone).toBe(TORONTO);
    });

    it("moves an all-day task and its end by the same number of days", () => {
        const day: TaskTemporal = {
            dueDate: "2026-03-10",
            endDate: "2026-03-12",
            scheduledStart: null,
            scheduledEnd: null,
            zone: null,
        };
        expect(rescheduleToDay(day, "2026-03-20", TORONTO)).toEqual({
            dueDate: "2026-03-20",
            endDate: "2026-03-22",
            scheduledStart: null,
            scheduledEnd: null,
            zone: null,
        });
    });

    it("keeps the deadline when a timed block moves", () => {
        const withDeadline: TaskTemporal = { ...timed, dueDate: "2026-10-31" };
        const moved = rescheduleToDay(withDeadline, "2026-10-29", TORONTO);
        expect(moved.dueDate).toBe("2026-10-31");
        expect(moved.scheduledStart).toBe("2026-10-29T18:35:00.000Z");
    });
});

describe("classifyTaskReadShape", () => {
    it("detects schedule mutations", () => {
        expect(hasTaskTemporalMutation({ title: "noop" } as never)).toBe(false);
        expect(hasTaskTemporalMutation({ scheduledStart: null })).toBe(true);
        expect(hasTaskTemporalMutation({ endDate: null })).toBe(true);
    });

    it("classifies the four shapes", () => {
        expect(classifyTaskReadShape({ dueDate: null, endDate: null, scheduledStart: null })).toBe("unscheduled");
        expect(classifyTaskReadShape({ dueDate: "2026-03-10", endDate: null, scheduledStart: null })).toBe("day");
        expect(classifyTaskReadShape({ dueDate: "2026-03-10", endDate: "2026-03-12", scheduledStart: null })).toBe(
            "days",
        );
        expect(
            classifyTaskReadShape({ dueDate: "2026-03-10", endDate: null, scheduledStart: "2026-03-10T14:00:00Z" }),
        ).toBe("timed");
    });
});

describe("classifyTaskReadShape golden table", () => {
    type Fields = Pick<TaskTemporal, "dueDate" | "endDate" | "scheduledStart">;
    const NONE: Fields = { dueDate: null, endDate: null, scheduledStart: null };
    const CASES: Array<{ name: string; fields: Fields; expected: TaskReadShape }> = [
        { name: "no temporal fields → unscheduled", fields: NONE, expected: "unscheduled" },
        {
            name: "an end without a day → unscheduled",
            fields: { ...NONE, endDate: "2026-03-12" },
            expected: "unscheduled",
        },
        { name: "a deadline day → day", fields: { ...NONE, dueDate: "2026-03-10" }, expected: "day" },
        {
            name: "a day and an end → days",
            fields: { ...NONE, dueDate: "2026-03-10", endDate: "2026-03-12" },
            expected: "days",
        },
        { name: "a start → timed", fields: { ...NONE, scheduledStart: "2026-03-10T14:00:00.000Z" }, expected: "timed" },
        {
            name: "a start with a deadline day → timed",
            fields: { ...NONE, dueDate: "2026-03-10", scheduledStart: "2026-03-10T14:00:00.000Z" },
            expected: "timed",
        },
    ];

    for (const { name, fields, expected } of CASES) {
        it(name, () => {
            expect(classifyTaskReadShape(fields)).toBe(expected);
        });
    }

    it("covers every TaskReadShape value", () => {
        const all: TaskReadShape[] = ["unscheduled", "day", "days", "timed"];
        const covered = new Set(CASES.map((c) => c.expected));
        for (const shape of all) expect(covered.has(shape)).toBe(true);
    });
});

describe("mergeTemporal and task predicates", () => {
    it("shifts endDate with dueDate, clears endDate when timed, and clears scheduledEnd when unscheduled", () => {
        const span: TaskTemporal = {
            dueDate: "2026-03-10",
            endDate: "2026-03-12",
            scheduledStart: null,
            scheduledEnd: null,
            zone: null,
        };
        expect(mergeTemporal(span, { dueDate: "2026-03-15" }).endDate).toBe("2026-03-17");
        expect(mergeTemporal(span, { scheduledStart: "2026-03-10T14:00:00.000Z" }).endDate).toBeNull();

        const timed: TaskTemporal = {
            dueDate: null,
            endDate: null,
            scheduledStart: "2026-03-10T14:00:00.000Z",
            scheduledEnd: "2026-03-10T15:00:00.000Z",
            zone: TORONTO,
        };
        expect(mergeTemporal(timed, { scheduledStart: null }).scheduledEnd).toBeNull();
        expect(temporalOf(timed)).toEqual(timed);
    });

    it("classifies fixed, routine, and task kinds", () => {
        expect(isPassiveTimetableTask({ interactionMode: "timetable" })).toBe(true);
        expect(supportsManualTaskCompletion({ interactionMode: "timetable" })).toBe(false);
        expect(
            isTimedFixedSeries({
                interactionMode: "timetable",
                recurrenceRule: "FREQ=WEEKLY",
                scheduledStart: "2026-03-10T14:00:00.000Z",
            }),
        ).toBe(true);
        expect(scheduleKind({ isHabit: true, interactionMode: "task" })).toBe("routine");
        expect(scheduleKind({ isHabit: false, interactionMode: "timetable" })).toBe("fixed");
        expect(scheduleKind({ isHabit: false, interactionMode: "task" })).toBe("task");
    });

    it("passes a Fixed block once it has ended, never a task or a series", () => {
        const fixed = { interactionMode: "timetable" };
        const now = "2026-03-10T15:00:00.000Z";
        const timed = { ...fixed, scheduledStart: "2026-03-10T14:00:00.000Z", scheduledEnd: now };
        expect(hasPassed(timed, now, TORONTO)).toBe(true);
        expect(hasPassed(timed, "2026-03-10T14:59:00.000Z", TORONTO)).toBe(false);
        expect(hasPassed({ ...timed, interactionMode: "task" }, now, TORONTO)).toBe(false);
        expect(hasPassed({ ...timed, recurrenceRule: "FREQ=WEEKLY" }, now, TORONTO)).toBe(false);
        expect(hasPassed({ ...timed, recurrenceRule: "FREQ=WEEKLY", seriesId: "s" }, now, TORONTO)).toBe(true);
        // All day: it lasts until its last local day is over.
        const days = { ...fixed, dueDate: "2026-03-08", endDate: "2026-03-09" };
        expect(hasPassed(days, "2026-03-10T03:00:00.000Z", TORONTO)).toBe(false);
        expect(hasPassed(days, "2026-03-10T05:00:00.000Z", TORONTO)).toBe(true);
        expect(hasPassed(fixed, now, TORONTO)).toBe(false);
    });
});
