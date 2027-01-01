import { describe, expect, it } from "vitest";
import { parse } from "@cadence/nlp";
import type { NlpClock } from "@cadence/nlp/core";

const CLOCK: NlpClock = { today: "2026-10-06", now: "10:00", weekStart: "Sunday" };
const run = (input: string) => parse({ input, sourceSurface: "inline_add", clock: CLOCK });
const of = (r: ReturnType<typeof run>, type: string) => r.entities.filter((e) => e.type === type);

describe("natural language that carries through", () => {
    it("does not make a 'monthly report' repeat", () => {
        const r = run("Send monthly report tomorrow");
        expect(of(r, "recurrence")).toHaveLength(0);
        expect(of(r, "scheduled_start")[0].normalizedValue).toMatchObject({ date: "2026-10-07" });
        expect(r.cleanedTitle).toBe("Send monthly report");
    });

    it("keeps quoted words literal", () => {
        const r = run('Read "every Monday" tomorrow');
        expect(of(r, "recurrence")).toHaveLength(0);
        expect(r.cleanedTitle).toBe("Read every Monday");
    });
});

describe("recurrence beside a date", () => {
    it("keeps both", () => {
        const r = run("Stretch every weekday tomorrow");
        expect(of(r, "recurrence")).toHaveLength(1);
        expect(of(r, "scheduled_start")[0]?.normalizedValue).toMatchObject({ date: "2026-10-07" });
    });
});

describe("cues that are not instructions", () => {
    it("keeps descriptive 'high priority' literal", () => {
        const r = run("Review high priority support policy");
        expect(of(r, "priority")).toHaveLength(0);
        expect(r.cleanedTitle).toBe("Review high priority support policy");
    });

    it("still reads explicit priority cues", () => {
        const urgent = run("Call Sam urgent");
        expect(of(urgent, "priority")[0]?.normalizedValue).toBe(4);
        expect(urgent.cleanedTitle).toBe("Call Sam");
    });

    it("strips a trailing priority word together with its comma", () => {
        expect(run("Call bank, important").cleanedTitle).toBe("Call bank");
    });

    it("keeps a negated waiting literal", () => {
        const r = run("Not waiting on Sam anymore");
        expect(of(r, "waiting_on")).toHaveLength(0);
        expect(r.cleanedTitle).toBe("Not waiting on Sam anymore");
    });
});

describe("recurrence exceptions", () => {
    it("reads 'every day except weekends' as weekdays only", () => {
        const r = run("Take medicine every day except weekends");
        expect(of(r, "recurrence")[0]?.normalizedValue).toMatchObject({
            rrule: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",
        });
        expect(r.cleanedTitle).toBe("Take medicine");
    });

    it("reads 'daily except Sundays' as the remaining days", () => {
        const r = run("Stretch daily except Sundays");
        expect(of(r, "recurrence")[0]?.normalizedValue).toMatchObject({
            rrule: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR,SA",
        });
        expect(r.cleanedTitle).toBe("Stretch");
    });

    it("leaves an inexpressible exception fully literal", () => {
        const r = run("Water plants every week except holidays");
        expect(of(r, "recurrence")).toHaveLength(0);
        expect(r.cleanedTitle).toBe("Water plants every week except holidays");
    });

    it("leaves a non-daily rule with a day exception literal", () => {
        const r = run("Team sync every Monday except holidays");
        expect(of(r, "recurrence")).toHaveLength(0);
        expect(r.cleanedTitle).toBe("Team sync every Monday except holidays");
    });
});
