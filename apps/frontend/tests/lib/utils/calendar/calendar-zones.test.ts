import { beforeAll, describe, expect, it } from "vitest";
import type { Task } from "@cadence/contracts/task";
import { getDateFromTimedDropId, buildCalendarTimedDropId } from "../../../../app/lib/utils/calendar/calendar-dnd";
import { buildTimedTaskLayouts } from "../../../../app/lib/utils/calendar/calendar-utils";
import { setUserZone } from "../../../../app/lib/utils/user-zone";

beforeAll(() => setUserZone("America/Toronto"));

const timed = (id: string, scheduledStart: string, scheduledEnd: string) =>
    ({ id, scheduledStart, scheduledEnd, dueDate: null, endDate: null, zone: "America/Toronto" }) as unknown as Task;

describe("calendar drops across the 2026-11-01 DST change (America/Toronto)", () => {
    it("an hour-slot drop lands at the slot's wall time on that day", () => {
        expect(getDateFromTimedDropId(buildCalendarTimedDropId("2026-11-02", 9 * 60 + 30)).iso).toBe(
            "2026-11-02T14:30:00.000Z",
        );
        expect(getDateFromTimedDropId(buildCalendarTimedDropId("2026-10-30", 9 * 60 + 30)).iso).toBe(
            "2026-10-30T13:30:00.000Z",
        );
    });

    it("a weekly 14:35 series instance sits in the 14:35 slot before and after the change", () => {
        const before = timed("a::2026-10-27", "2026-10-27T18:35:00.000Z", "2026-10-27T19:35:00.000Z");
        const after = timed("a::2026-11-03", "2026-11-03T19:35:00.000Z", "2026-11-03T20:35:00.000Z");
        const [layoutBefore] = buildTimedTaskLayouts([before]);
        const [layoutAfter] = buildTimedTaskLayouts([after]);
        expect(layoutBefore.top).toBe(layoutAfter.top);
        expect(layoutAfter.top).toBe(((14 * 60 + 35) / 60) * 72);
    });
});
