import { describe, expect, it } from "vitest";
import { parse } from "@cadence/nlp";
import { resolveDraft, EMPTY_DRAFT_FIELDS, type DraftField, type DraftFields } from "@cadence/domain/nlp-draft";
import { CLOCK, CONTEXT, CORPUS, ZONE, type Case, type Surface } from "../fixtures/nlp-corpus";

const CAPS: Record<Surface, ReadonlySet<DraftField>> = {
    task: new Set<DraftField>([
        "dueDate",
        "scheduledStart",
        "scheduledEnd",
        "recurrenceRule",
        "priority",
        "projectId",
        "tagIds",
        "waitingOn",
        "durationMinutes",
        "notBefore",
        "reminderAt",
    ]),
    routine: new Set<DraftField>(["recurrenceRule", "timeOfDay", "projectId", "tagIds"]),
    event: new Set<DraftField>(["dueDate"]),
};
const KEYS = Object.keys(EMPTY_DRAFT_FIELDS) as Array<keyof DraftFields>;
const empty = (v: unknown) => v === null || v === 0 || (Array.isArray(v) && v.length === 0);

function run(c: Case) {
    const r = parse({ input: c.text, sourceSurface: "inline_add", clock: CLOCK, context: CONTEXT });
    return resolveDraft(
        c.text,
        r.entities,
        {},
        { zone: ZONE, capabilities: CAPS[c.surface], monthDayOnly: c.surface === "event" },
    );
}

function same(c: Case, key: keyof DraftFields, got: unknown, want: unknown) {
    if (c.surface === "event" && key === "dueDate") return typeof got === "string" && got.endsWith(want as string);
    return JSON.stringify(got) === JSON.stringify(want);
}

function checkField(c: Case, key: keyof DraftFields, got: unknown) {
    const want = (c.fields as Record<string, unknown>)[key];
    if (empty(got)) return { applied: false, problem: want === undefined ? null : `missing ${key}` };
    const correct = want !== undefined && same(c, key, got, want);
    return {
        applied: true,
        problem: correct ? null : `${key}=${JSON.stringify(got)} (wanted ${JSON.stringify(want)})`,
    };
}

function score(cases: Case[]) {
    const results = cases.map((c) => {
        const d = run(c);
        const fields = d.fields as unknown as Record<string, unknown>;
        const checks = KEYS.map((key) => checkField(c, key, fields[key]));
        const problems = [
            d.title === c.title ? null : `title "${d.title}"`,
            ...checks.map((check) => check.problem),
        ].filter((problem) => problem !== null);
        return { c, checks: checks.filter((check) => check.applied), problems };
    });
    const checks = results.flatMap((result) => result.checks);
    const applied = checks.length;
    const correct = checks.filter((check) => check.problem === null).length;
    const failed = results.filter((result) => result.problems.length > 0);
    const complete = cases.length - failed.length;
    const failures = failed.map(({ c, problems }) => `${c.id} ⟶ ${c.text} :: ${problems.join("; ")}`);
    return {
        total: cases.length,
        applied,
        correct,
        complete,
        failures,
        precision: applied ? correct / applied : 1,
        completion: cases.length ? complete / cases.length : 1,
    };
}

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const heldOut = CORPUS.filter((c) => c.split === "held-out");
const supported = (c: Case) => !c.negative;

describe("corpus shape", () => {
    it("meets the plan's size and coverage minimums", () => {
        expect(CORPUS.length).toBeGreaterThanOrEqual(300);
        expect(CORPUS.filter((c) => c.negative).length).toBeGreaterThanOrEqual(50);
        expect(CORPUS.filter((c) => c.combined).length).toBeGreaterThanOrEqual(50);
        expect(heldOut.length).toBeGreaterThanOrEqual(100);
        const splits = new Map<string, Set<string>>();
        for (const c of CORPUS) splits.set(c.family, (splits.get(c.family) ?? new Set()).add(c.split));
        expect([...splits.values()].every((s) => s.size === 1)).toBe(true);
    });
});

describe("outcomes, held-out and overall", () => {
    it("reports accepted-field precision and completion", () => {
        const all = score(CORPUS);
        const held = score(heldOut);
        const single = score(CORPUS.filter((c) => supported(c) && !c.combined && c.surface === "task"));
        const combined = score(CORPUS.filter((c) => c.combined));
        const negatives = score(CORPUS.filter((c) => c.negative));
        const routines = score(heldOut.filter((c) => c.surface === "routine"));
        const events = score(heldOut.filter((c) => c.surface === "event"));
        const report = `precision all ${all.correct}/${all.applied} ${pct(all.precision)}; held-out ${held.correct}/${held.applied} ${pct(held.precision)}; single ${single.complete}/${single.total} ${pct(single.completion)}; combined ${combined.complete}/${combined.total} ${pct(combined.completion)}; negatives ${negatives.complete}/${negatives.total}; held-out routine ${routines.total}, events ${events.total}`;
        console.info(report);
        const failed = [...all.failures];
        expect(failed, `${report}\n${failed.join("\n")}`).toEqual([]);
    });
});
