import { describe, expect, it } from "vitest";
import {
    durationReportSchema,
    FULL_ONLY_KINDS,
    memoryFactSchema,
    memoryPageSchema,
    setMemoryModeSchema,
    undoQuerySchema,
} from "@cadence/contracts/memory";
import { isLearning, memoryStateOf, planningOn, resolveMode } from "@cadence/contracts/memory-mode";
import { TOOL_CATALOG, isMemoryTool } from "@cadence/contracts/ai-tools";

describe("memory contracts", () => {
    it("takes only the three modes", () => {
        expect(setMemoryModeSchema.parse({ mode: "full" })).toEqual({ mode: "full" });
        expect(setMemoryModeSchema.safeParse({ mode: "everything" }).success).toBe(false);
        expect(setMemoryModeSchema.safeParse({}).success).toBe(false);
    });

    it("bounds a duration report to a day", () => {
        const taskId = crypto.randomUUID();
        const completedAt = "2026-10-19T14:00:00.000Z";
        const at = (minutes: number) =>
            durationReportSchema.safeParse({ taskId, completedAt, value: { kind: "point", minutes } }).success;
        expect(at(45)).toBe(true);
        expect(at(0)).toBe(false);
        expect(at(1441)).toBe(false);
        expect(at(12.5)).toBe(false);
        expect(durationReportSchema.safeParse({ taskId, minutes: 45 }).success).toBe(false);
    });

    it("keeps a fact's text short and its dates plain days", () => {
        const fact = {
            id: crypto.randomUUID(),
            kind: "life",
            content: "Wedding is June 14, 2027",
            saidOn: "2026-08-12",
            lastSeenOn: "2026-08-12",
            seenCount: 1,
            validThrough: null,
            source: "chat",
            confidence: "stated",
            sensitive: false,
            pinned: false,
            conversationId: null,
        };
        expect(memoryFactSchema.safeParse(fact).success).toBe(true);
        expect(memoryFactSchema.safeParse({ ...fact, content: "x".repeat(301) }).success).toBe(false);
        expect(memoryFactSchema.safeParse({ ...fact, saidOn: "2026-08-12T00:00:00Z" }).success).toBe(false);
        expect(
            memoryPageSchema.safeParse({
                mode: null,
                choiceAt: null,
                inactive: false,
                catchUp: null,
                facts: [],
                nextCursor: null,
                forgotten: [],
            }).success,
        ).toBe(true);
    });

    it("names the activity kinds only Full learns, and the three tools that exist only with memory on", () => {
        expect(FULL_ONLY_KINDS).toEqual(["pattern", "duration"]);
        expect(Object.keys(TOOL_CATALOG).filter(isMemoryTool).sort()).toEqual([
            "recall",
            "remember",
            "search_past_chats",
        ]);
    });

    it("parses undoQuerySchema", () => {
        expect(undoQuerySchema.parse({})).toEqual({ undo: false });
        expect(undoQuerySchema.parse({ undo: "true" })).toEqual({ undo: true });
        expect(undoQuerySchema.parse({ undo: "false" })).toEqual({ undo: false });
    });
});

describe("memoryStateOf: the stored choice, whatever shape the settings blob is in", () => {
    it("reads a chosen mode, epoch and learning cut-off", () => {
        expect(
            memoryStateOf({
                assistant: { memoryMode: "full", memoryEpoch: 3, memoryLearningNotBefore: "2026-10-17T00:00:00.000Z" },
            }),
        ).toEqual({ stored: "full", mode: "full", epoch: 3, notBefore: "2026-10-17T00:00:00.000Z" });
    });

    it.each([
        ["no settings at all", null],
        ["settings that aren't an object", "oops"],
        ["no assistant block", {}],
        ["an assistant block that is a string", { assistant: "x" }],
    ])("treats %s as not chosen yet: Basic, epoch 0", (_name, settings) => {
        expect(memoryStateOf(settings)).toEqual({ stored: null, mode: "basic", epoch: 0, notBefore: null });
    });

    it.each(["FULL", "on", "", 1, true, {}, []])("never trusts an unknown stored mode %j", (memoryMode) => {
        expect(memoryStateOf({ assistant: { memoryMode } })).toMatchObject({ stored: null, mode: "basic" });
    });

    it.each(["3", null, {}])("falls back to epoch 0 for a non-number epoch %j", (memoryEpoch) => {
        expect(memoryStateOf({ assistant: { memoryMode: "off", memoryEpoch } }).epoch).toBe(0);
    });

    it("keeps Off as Off (a stored choice, not the Basic default)", () => {
        expect(memoryStateOf({ assistant: { memoryMode: "off" } })).toMatchObject({ stored: "off", mode: "off" });
    });
});

describe("what each mode allows", () => {
    it("resolves an unchosen memory to Basic and learns in Basic and Full only", () => {
        expect(resolveMode(null)).toBe("basic");
        expect(resolveMode(undefined)).toBe("basic");
        expect([null, undefined, "basic", "full"].map((m) => isLearning(m as never))).toEqual([true, true, true, true]);
        expect(isLearning("off")).toBe(false);
    });

    it("plans only in Full", () => {
        expect(planningOn({ mode: "full" })).toBe(true);
        expect(planningOn({ mode: "basic" })).toBe(false);
        expect(planningOn({ mode: "off" })).toBe(false);
    });
});
