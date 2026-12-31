import { describe, expect, it } from "vitest";
import {
    applyTimeMark,
    likelyOpenTime,
    nextOpenTime,
    parseVirtualHabitId,
    routineTimesOn,
    timeDayStatus,
    timeMarksOn,
    timeProgress,
    habitOccurrences,
    isPausedOn,
    routineTimeOn,
    stepDayStatus,
    stepMarksOn,
    suggestInteractionMode,
} from "@cadence/domain/repeats";

describe("routineTimeOn", () => {
    const gym = { targetTime: "18:00", targetTimes: { SA: "", MO: "07:00" } };

    it("uses the weekday override, the usual time, or none", () => {
        expect(routineTimeOn(gym, "2026-09-21")).toBe("07:00");
        expect(routineTimeOn(gym, "2026-09-22")).toBe("18:00");
        expect(routineTimeOn(gym, "2026-09-26")).toBeNull();
        expect(routineTimeOn({ targetTime: null }, "2026-09-21")).toBeNull();
    });
});

describe("suggestInteractionMode", () => {
    const series = {
        recurrenceRule: "FREQ=WEEKLY;BYDAY=MO,WE",
        scheduledStart: "2026-09-21T10:00:00Z",
        scheduledEnd: "2026-09-21T11:00:00Z",
    };

    it("makes timed class-like series Fixed and leaves the rest as tasks", () => {
        expect(suggestInteractionMode({ ...series, title: "Chem 101 lecture" })).toBe("timetable");
        expect(suggestInteractionMode({ ...series, title: "Pay rent" })).toBe("task");
        expect(suggestInteractionMode({ ...series, title: "Class", scheduledEnd: null })).toBe("task");
        expect(suggestInteractionMode({ ...series, title: "Class", recurrenceRule: null })).toBe("task");
    });
});

describe("habitOccurrences", () => {
    it("lists only the days a Mon/Wed routine is due", () => {
        const days = habitOccurrences(
            "FREQ=WEEKLY;BYDAY=MO,WE",
            "2026-09-01T10:00:00.000Z",
            "2026-09-21",
            "2026-09-23",
            "UTC",
        );
        expect(days).toEqual(["2026-09-21", "2026-09-23"]);
    });

    it("still lists days before the routine was created, whatever day that was", () => {
        const days = habitOccurrences(
            "FREQ=WEEKLY;BYDAY=MO,WE",
            "2026-09-23T10:00:00.000Z",
            "2026-09-21",
            "2026-09-23",
            "UTC",
        );
        expect(days).toEqual(["2026-09-21", "2026-09-23"]);
        expect(habitOccurrences("FREQ=MONTHLY", "2026-09-15T10:00:00.000Z", "2026-07-01", "2026-08-31", "UTC")).toEqual(
            ["2026-07-15", "2026-08-15"],
        );
    });

    it("counts an every-N rule from the creation day in the user's zone", () => {
        const created = "2026-09-22T01:00:00.000Z";
        const window = ["2026-09-19", "2026-09-25"] as const;
        expect(habitOccurrences("FREQ=DAILY;INTERVAL=2", created, ...window, "America/New_York")).toEqual([
            "2026-09-21",
            "2026-09-23",
            "2026-09-25",
        ]);
    });
});

describe("stepDayStatus", () => {
    const ids = ["water", "stretch", "journal"];
    it("is done once every step is settled, pending while some are, and drops removed steps", () => {
        expect(stepDayStatus(ids, {})).toEqual({ status: "PENDING", stepStatus: null });
        expect(stepDayStatus(ids, { water: "COMPLETED", gone: "COMPLETED" })).toEqual({
            status: "PENDING",
            stepStatus: { water: "COMPLETED" },
        });
        expect(stepDayStatus(ids, { water: "COMPLETED", stretch: "SKIPPED", journal: "COMPLETED" }).status).toBe(
            "COMPLETED",
        );
        expect(stepDayStatus(ids, { water: "SKIPPED", stretch: "SKIPPED", journal: "SKIPPED" }).status).toBe("SKIPPED");
    });

    it("reads a day checked off as a whole as every step done", () => {
        expect(stepMarksOn(["a", "b"], { status: "COMPLETED" })).toEqual({ a: "COMPLETED", b: "COMPLETED" });
        expect(stepMarksOn(["a", "b"], { status: "PENDING", stepStatus: { b: "SKIPPED" } })).toEqual({ b: "SKIPPED" });
        expect(stepMarksOn(["a"], undefined)).toEqual({});
    });
});

describe("isPausedOn", () => {
    const today = "2026-09-25";

    it("covers today through pausedUntil", () => {
        expect(isPausedOn("2026-09-28", today, today)).toBe(true);
        expect(isPausedOn("2026-09-28", "2026-09-28", today)).toBe(true);
        expect(isPausedOn("2026-09-28", "2026-09-29", today)).toBe(false);
    });

    it("never hides a day already past", () => {
        expect(isPausedOn("2026-09-28", "2026-09-24", today)).toBe(false);
    });

    it("is off without a pause", () => {
        expect(isPausedOn(null, today, today)).toBe(false);
    });
});

describe("routine at set times", () => {
    const times = ["08:00", "14:00", "20:00"];
    const at = (h: string) => `2026-10-08T${h}:00.000Z`;

    it("uses its set times, else the usual time", () => {
        expect(routineTimesOn({ targetTime: "18:00", times: ["20:00", "08:00"] }, "2026-10-08")).toEqual([
            "08:00",
            "20:00",
        ]);
        expect(routineTimesOn({ targetTime: "18:00", times: null }, "2026-10-08")).toEqual(["18:00"]);
        expect(routineTimesOn({ targetTime: null }, "2026-10-08")).toEqual([]);
    });

    it("1 of 3 and 2 of 3 stay open; 3 of 3 completes the day", () => {
        let log = applyTimeMark(times, undefined, { time: "08:00", status: "COMPLETED", at: at("12") });
        expect(log.status).toBe("PENDING");
        log = applyTimeMark(times, log, { time: "14:00", status: "COMPLETED", at: at("18") });
        expect(log.status).toBe("PENDING");
        expect(timeProgress(times, timeMarksOn(times, log))).toEqual({ done: 2, skipped: 0, open: 1, total: 3 });
        log = applyTimeMark(times, log, { time: "20:00", status: "COMPLETED", at: at("23") });
        expect(log.status).toBe("COMPLETED");
        expect(log.timeMarks?.["14:00"].at).toBe(at("18"));
    });

    it("closes a mixed day without claiming completion", () => {
        let log = applyTimeMark(times, undefined, { time: "08:00", status: "COMPLETED", at: at("12") });
        log = applyTimeMark(times, log, { time: "14:00", status: "SKIPPED", at: at("18") });
        log = applyTimeMark(times, log, { time: "20:00", status: "COMPLETED", at: at("23") });
        expect(log.status).toBe("SKIPPED");
        expect(timeProgress(times, timeMarksOn(times, log))).toMatchObject({ done: 2, skipped: 1, open: 0 });
    });

    it("clears one time only, and the whole day when no time is given", () => {
        let log = applyTimeMark(times, undefined, { time: "08:00", status: "COMPLETED", at: at("12") });
        log = applyTimeMark(times, log, { time: "14:00", status: "COMPLETED", at: at("18") });
        log = applyTimeMark(times, log, { time: "14:00", status: "PENDING", at: at("19") });
        expect(Object.keys(log.timeMarks!)).toEqual(["08:00"]);
        expect(applyTimeMark(times, log, { status: "PENDING", at: at("19") })).toEqual({
            status: "PENDING",
            timeMarks: null,
        });
    });

    it("drops marks for a time the routine no longer has", () => {
        const log = applyTimeMark(times, undefined, { time: "20:00", status: "COMPLETED", at: at("23") });
        expect(timeDayStatus(["08:00", "14:00"], timeMarksOn(["08:00", "14:00"], log))).toBe("PENDING");
    });

    it("reads a legacy whole-day check-in as every time done, with no instant", () => {
        const marks = timeMarksOn(times, { status: "COMPLETED" });
        expect(Object.values(marks).every((mark) => mark.status === "COMPLETED" && mark.at === null)).toBe(true);
    });

    it("keeps a whole-day check-in's marks when one time changes", () => {
        const log = applyTimeMark(times, { status: "COMPLETED" }, { time: "14:00", status: "SKIPPED", at: at("18") });
        expect(log.status).toBe("SKIPPED");
        expect(log.timeMarks?.["08:00"]).toEqual({ status: "COMPLETED", at: null });
    });

    it("picks the next open time, else the latest late one", () => {
        const done = (...t: string[]) =>
            Object.fromEntries(t.map((x) => [x, { status: "COMPLETED" as const, at: null }]));
        expect(nextOpenTime(times, done("08:00"), "10:00")).toBe("14:00");
        expect(nextOpenTime(times, done("08:00"), "15:00")).toBe("20:00");
        expect(nextOpenTime(times, done("08:00", "14:00"), "22:00")).toBe("20:00");
        expect(nextOpenTime(times, done("08:00", "14:00", "20:00"), "09:00")).toBeNull();
    });

    it("a done with no time takes the open time it clearly means, else none (ask)", () => {
        expect(likelyOpenTime(times, {}, "08:45")).toBe("08:00");
        expect(likelyOpenTime(times, {}, "13:00")).toBe("14:00");
        expect(likelyOpenTime(times, {}, "11:00")).toBeNull();
        expect(likelyOpenTime(times, { "08:00": { status: "COMPLETED", at: null } }, "08:30")).toBeNull();
        expect(likelyOpenTime(times, {}, null)).toBeNull();
        expect(
            likelyOpenTime(
                times,
                { "08:00": { status: "COMPLETED", at: null }, "14:00": { status: "SKIPPED", at: null } },
                null,
            ),
        ).toBe("20:00");
    });
});

describe("habitOccurrences leap-day clamping", () => {
    it("clamps a Feb 29 routine to Feb 28 when stepping back to a non-leap year instead of throwing", () => {
        const days = habitOccurrences("FREQ=YEARLY", "2024-02-29T10:00:00Z", "2023-02-25", "2023-03-02", "UTC");
        expect(days).toEqual(["2023-02-28"]);
    });
});

describe("parseVirtualHabitId", () => {
    it("reads the day, and the time when there is one; null for a real task id", () => {
        expect(parseVirtualHabitId("habit-abc--2026-10-14")).toEqual({ habitId: "abc", day: "2026-10-14", time: null });
        expect(parseVirtualHabitId("habit-abc--2026-10-14--17:00")).toEqual({
            habitId: "abc",
            day: "2026-10-14",
            time: "17:00",
        });
        expect(parseVirtualHabitId("3f1c2b4e-0000-4000-8000-000000000000")).toBeNull();
    });
});
