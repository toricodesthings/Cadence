import { describe, expect, it } from "vitest";
import { applyFocusView, composeFocusView, FOCUS_VIEW_PRESETS, parseCanonicalNlpEnvelope, parse } from "@cadence/nlp";
import type { NlpClock } from "@cadence/nlp/core";

const clockOf = (today: string): NlpClock => ({ today, now: "12:00", weekStart: "Sunday" });
const CLOCK = clockOf("2026-03-20");

describe("@cadence/nlp canonical behavior", () => {
    it("never glues a leftover !1 onto the word before it", () => {
        const result = parse({ input: "alpha tomorrow !1", sourceSurface: "quick_add", clock: CLOCK });

        expect(result.cleanedTitle).toBe("alpha !1");
    });

    it("parses canonical envelopes with source surface, dismissal, and confidence metadata", () => {
        const result = parseCanonicalNlpEnvelope(
            {
                rawInput: "Submit report by 5pm",
                sourceSurface: "inbox",
                dateStyle: "mdy",
                dismissedEntityIds: [],
                userOverrides: {},
            },
            { clock: CLOCK },
        );

        expect(result.rawInput).toBe("Submit report by 5pm");
        expect(result.sourceSurface).toBe("inbox");
        expect(result.overallConfidence).toBe("low");
        expect(result.entities[0]?.type).toBe("due_date");
    });

    it("exposes resolvedId aliases for project and tag entities", () => {
        const result = parse({
            input: "Work on Apollo /apollo #planning",
            sourceSurface: "quick_add",
            clock: CLOCK,
            context: {
                projects: [{ id: "proj-1", name: "Apollo" }],
                tags: [{ id: "tag-1", name: "planning" }],
            },
        });

        const project = result.entities.find((entity) => entity.type === "project");
        const tag = result.entities.find((entity) => entity.type === "tag");

        expect(project?.normalizedValue).toMatchObject({ id: "proj-1", resolvedId: "proj-1" });
        expect(tag?.normalizedValue).toMatchObject({ id: "tag-1", resolvedId: "tag-1" });
    });

    it("composes and applies focus views deterministically", () => {
        const composed = composeFocusView("due today and no project");
        expect(composed.definition.dueWindow).toBe("today");
        expect(composed.definition.needsProject).toBe(true);
        expect(composeFocusView("due today and no list").definition).toEqual(composed.definition);

        const filtered = applyFocusView(
            [
                {
                    id: "1",
                    state: "ACTIVE",
                    dueDate: "2026-03-20",
                    projectId: null,
                    tagIds: [],
                    priority: 0,
                    effort: null,
                    waitingOn: null,
                    notBefore: null,
                    durationEstimate: null,
                    isPinned: false,
                    orderIndex: 1,
                    scheduledStart: null,
                    scheduledEnd: null,
                },
                {
                    id: "2",
                    state: "ACTIVE",
                    dueDate: null,
                    projectId: "proj-1",
                    tagIds: [],
                    priority: 0,
                    effort: null,
                    waitingOn: null,
                    notBefore: null,
                    durationEstimate: null,
                    isPinned: false,
                    orderIndex: 2,
                    scheduledStart: null,
                    scheduledEnd: null,
                },
            ],
            composed.definition,
            { clock: clockOf("2026-03-20"), dayOf: (i) => i.slice(0, 10) },
        );

        expect(filtered).toHaveLength(1);
        expect(filtered[0]?.id).toBe("1");
    });

    it("keeps short, easy, urgent and demanding distinct", () => {
        expect(composeFocusView("short tasks").definition.durationMaxMinutes).toBe(30);
        expect(composeFocusView("short tasks").definition.effortMax).toBeNull();
        expect(composeFocusView("easy tasks").definition.effortMax).toBe(1);
        expect(composeFocusView("easy tasks").definition.durationMaxMinutes).toBeNull();
        expect(composeFocusView("urgent tasks").definition.priorityMin).toBe(4);
        expect(composeFocusView("demanding tasks").definition.effortMin).toBe(3);

        const deepFocus = FOCUS_VIEW_PRESETS.find((p) => p.id === "deep-focus");
        expect(deepFocus?.definition.effortMin).toBe(3);
        expect(deepFocus?.definition.priorityMin).toBeNull();

        const tasks = [
            {
                id: "short-hard",
                state: "ACTIVE",
                projectId: null,
                dueDate: null,
                scheduledStart: null,
                priority: 0,
                effort: 3,
                durationEstimate: 15,
            },
            {
                id: "long-easy",
                state: "ACTIVE",
                projectId: null,
                dueDate: null,
                scheduledStart: null,
                priority: 0,
                effort: 1,
                durationEstimate: 120,
            },
            {
                id: "unestimated",
                state: "ACTIVE",
                projectId: null,
                dueDate: null,
                scheduledStart: null,
                priority: 0,
                effort: null,
                durationEstimate: null,
            },
        ];
        const ctx = { clock: clockOf("2026-03-20"), dayOf: (i: string) => i.slice(0, 10) };
        expect(applyFocusView(tasks, composeFocusView("short tasks").definition, ctx).map((t) => t.id)).toEqual([
            "short-hard",
        ]);
        expect(applyFocusView(tasks, composeFocusView("demanding tasks").definition, ctx).map((t) => t.id)).toEqual([
            "short-hard",
            "unestimated",
        ]);
    });
});

describe("Parser test matrix", () => {
    describe("plain capture phrases", () => {
        it("returns no entities for plain text", () => {
            const result = parse({ input: "Buy groceries", sourceSurface: "inline_add", clock: CLOCK });
            expect(result.entities).toHaveLength(0);
            expect(result.cleanedTitle).toBe("Buy groceries");
            expect(result.overallConfidence).toBeNull();
        });

        it("handles empty input gracefully", () => {
            const result = parse({ input: "", sourceSurface: "inbox", clock: CLOCK });
            expect(result.entities).toHaveLength(0);
            expect(result.cleanedTitle).toBe("");
        });
    });

    describe("ADHD-style shorthand", () => {
        it("treats a standalone !! as Urgent and removes it from the task title", () => {
            const result = parse({ input: "Call the plumber !!", sourceSurface: "holding_capture", clock: CLOCK });
            expect(result.entities.find((e) => e.type === "priority")?.normalizedValue).toBe(4);
            expect(result.cleanedTitle).toBe("Call the plumber");
        });

        it.each(["Wonderful!!!", "Remember wow!!", 'Remember "!!"'])("preserves literal punctuation in %s", (input) => {
            expect(
                parse({ input, sourceSurface: "holding_capture", clock: CLOCK }).entities.some(
                    (e) => e.type === "priority",
                ),
            ).toBe(false);
        });
    });

    describe("ambiguous dates by locale", () => {
        it("parses MDY style by default", () => {
            const result = parse({
                input: "Meeting 3/5",
                sourceSurface: "inline_add",
                clock: clockOf("2026-01-01"),
                dateStyle: "mdy",
            });
            const dateEntity = result.entities.find((e) => e.type === "scheduled_start");
            expect(dateEntity).toBeDefined();
            const value = dateEntity!.normalizedValue as { date: string };
            expect(value.date).toMatch(/2026-03-05/);
        });

        it("parses DMY style when configured", () => {
            const result = parse({
                input: "Meeting 3/5",
                sourceSurface: "inline_add",
                clock: clockOf("2026-01-01"),
                dateStyle: "dmy",
            });
            const dateEntity = result.entities.find((e) => e.type === "scheduled_start");
            expect(dateEntity).toBeDefined();
            const value = dateEntity!.normalizedValue as { date: string };
            expect(value.date).toMatch(/2026-05-03/);
        });
    });

    it.each([
        ["Take vitamins daily", "FREQ=DAILY"],
        ["Team sync every other week", "FREQ=WEEKLY;INTERVAL=2"],
        ["Review goals every month", "FREQ=MONTHLY"],
    ])("reads the repeat in %s", (input, rrule) => {
        const result = parse({ input, sourceSurface: "quick_add", clock: CLOCK });
        expect(result.entities.find((e) => e.type === "recurrence")?.normalizedValue).toMatchObject({ rrule });
    });

    describe("waiting-on language", () => {
        it("parses 'waiting on [person]'", () => {
            const result = parse({ input: "waiting on John to review the PR", sourceSurface: "inbox", clock: CLOCK });
            const w = result.entities.find((e) => e.type === "waiting_on");
            expect(w).toBeDefined();
            expect(w!.normalizedValue.person).toBe("John to review the PR");
            expect(w!.confidence).toBe("high");
        });
    });

    it.each([
        ["Quick 15m task: reply to email", 15],
        ["half hour call with team", 30],
        ["quarter hour standup", 15],
        ["Study session 90 mins", 90],
    ])("reads the length in %s", (input, minutes) => {
        const result = parse({ input, sourceSurface: "quick_add", clock: CLOCK });
        expect(result.entities.find((e) => e.type === "duration")?.normalizedValue).toMatchObject({ minutes });
    });

    it.each([
        "monthly report",
        "Friday's notes from meeting",
        "Black Friday deal",
        "Watch Saturday Night Live",
        "daily standup prep",
        "morning routine checklist",
        "May Day celebration",
        "March Madness bracket",
    ])("does not read %s as a date", (input) => {
        const { entities } = parse({ input, sourceSurface: "quick_add", clock: CLOCK });
        expect(entities.filter((e) => e.type === "scheduled_start" || e.type === "due_date")).toEqual([]);
    });

    describe("date expressions", () => {
        it("parses 'tonight'", () => {
            const result = parse({
                input: "Finish reading tonight",
                sourceSurface: "quick_add",
                clock: clockOf("2026-03-20"),
            });
            const dateEntity = result.entities.find((e) => e.type === "scheduled_start");
            expect(dateEntity).toBeDefined();
            const value = dateEntity!.normalizedValue as { date: string };
            expect(value.date).toMatch(/2026-03-20/);
        });

        it("parses 'this evening'", () => {
            const result = parse({
                input: "Call mom this evening",
                sourceSurface: "quick_add",
                clock: clockOf("2026-03-20"),
            });
            const dateEntity = result.entities.find((e) => e.type === "scheduled_start");
            expect(dateEntity).toBeDefined();
        });

        it("parses 'next month'", () => {
            const result = parse({
                input: "Review goals next month",
                sourceSurface: "quick_add",
                clock: clockOf("2026-03-20"),
            });
            const dateEntity = result.entities.find((e) => e.type === "scheduled_start");
            expect(dateEntity).toBeDefined();
        });

        it("ends a 'before' deadline the day before, and keeps 'by' inclusive", () => {
            const clock = clockOf("2026-09-23");
            const due = (input: string) =>
                (
                    parse({ input, sourceSurface: "inbox", clock }).entities.find((e) => e.type === "due_date")
                        ?.normalizedValue as { date: string } | undefined
                )?.date;
            expect(due("Renew passport before March")).toBe("2027-02-28");
            expect(due("Send it before Friday")).toBe("2026-09-24");
            expect(due("Send it by Friday")).toBe("2026-09-25");
            expect(parse({ input: "Renew passport before March", sourceSurface: "inbox", clock }).cleanedTitle).toBe(
                "Renew passport",
            );
        });
    });

    describe("confidence trust rules", () => {
        it("high confidence for explicit date patterns", () => {
            const result = parse({
                input: "Meeting tomorrow at 3pm",
                sourceSurface: "quick_add",
                clock: CLOCK,
            });
            expect(result.overallConfidence).toBe("high");
            expect(result.entities.every((e) => e.confidence === "high")).toBe(true);
        });
    });
});

describe("date entity shape (zone-free)", () => {
    const entity = (input: string, today = "2026-03-20", now = "12:00") =>
        parse({ input, sourceSurface: "quick_add", clock: { today, now, weekStart: "Sunday" } }).entities.find(
            (e) => e.type === "scheduled_start" || e.type === "due_date",
        )!;

    it("returns { date, time }", () => {
        const v = entity("Call mom tomorrow at 3:30pm").normalizedValue;
        expect(v).toMatchObject({
            date: "2026-03-21",
            time: "15:30",
            hasTime: true,
            humanLabel: "Tomorrow at 3:30 PM",
        });
    });

    it("date-only has time null", () => {
        expect(entity("Pay rent March 25").normalizedValue).toMatchObject({
            date: "2026-03-25",
            time: null,
            hasTime: false,
        });
    });

    it("reports a timed deadline with its time", () => {
        const e = entity("Submit report by Saturday 5pm");
        expect(e.type).toBe("due_date");
        expect(e.normalizedValue).toMatchObject({ date: "2026-03-21", time: "17:00", hasTime: true });
    });

    it("works on the clock's day, not the machine's", () => {
        expect(entity("do it today", "2026-12-31", "23:30").normalizedValue).toMatchObject({ date: "2026-12-31" });
        expect(entity("do it tomorrow", "2026-12-31", "23:30").normalizedValue).toMatchObject({ date: "2027-01-01" });
    });
});
