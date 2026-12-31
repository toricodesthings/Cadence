import { describe, expect, it } from "vitest";
import type { UIMessage } from "ai";
import { buildSegments } from "../../../app/components/assistant/tool-registry";
import { describeThread, imageFilePart, imageIdsOf, messageStatus } from "../../../app/lib/ai/messages";

describe("assistant message presentation", () => {
    it("keeps stream order while grouping adjacent reads and text around write cards", () => {
        const write = {
            type: "tool-create_tasks" as const,
            toolCallId: "write",
            state: "approval-requested" as const,
            input: {},
            approval: { id: "approval-1" },
        };
        const segments = buildSegments([
            { type: "tool-get_tasks", toolCallId: "r1", state: "output-available", input: {}, output: {} },
            { type: "tool-get_tags", toolCallId: "r2", state: "input-available", input: {} },
            { type: "text", text: "First" },
            { type: "text", text: "Second" },
            write,
            { type: "tool-get_tasks", toolCallId: "r3", state: "output-error", input: {}, errorText: "Failed" },
        ]);
        expect(segments.map((segment) => segment.kind)).toEqual(["activity", "text", "card", "activity"]);
        expect(segments[0]).toMatchObject({
            items: [{ call: { pending: false } }, { call: { pending: true } }],
            pending: true,
        });
        expect(segments[1]).toEqual({ kind: "text", text: "First\n\nSecond" });
        expect(segments[2]).toEqual({ kind: "card", part: write });
        expect(segments[3]).toMatchObject({ items: [{ call: { failed: true } }], pending: false });
    });

    it("folds settled writes and the reads between them into one activity line", () => {
        const deleted = (id: string) => ({
            type: "tool-delete_tasks" as const,
            toolCallId: id,
            state: "output-available" as const,
            input: {},
            output: { ok: true },
        });
        const segments = buildSegments([
            deleted("d1"),
            { type: "tool-get_tasks", toolCallId: "r1", state: "output-available", input: {}, output: {} },
            deleted("d2"),
            { type: "tool-delete_tasks", toolCallId: "d3", state: "input-available", input: {} },
            { type: "text", text: "Cleared." },
        ] as UIMessage["parts"]);
        expect(segments.map((s) => s.kind)).toEqual(["activity", "text"]);
        expect(segments[0]).toMatchObject({ pending: true });
        if (segments[0]?.kind !== "activity") throw new Error("expected activity");
        expect(segments[0].items.map((item) => item.kind)).toEqual(["write", "read", "write", "write"]);
    });

    it("folds parallel changes still running, but leaves a lone one as its own card", () => {
        const running = (id: string) => ({
            type: "tool-create_tasks",
            toolCallId: id,
            state: "input-available",
            input: {},
        });
        const many = buildSegments([running("c1"), running("c2"), running("c3")] as UIMessage["parts"]);
        expect(many).toMatchObject([{ kind: "activity", pending: true }]);
        if (many[0]?.kind !== "activity") throw new Error("expected activity");
        expect(many[0].items).toHaveLength(3);
        expect(buildSegments([running("c1")] as UIMessage["parts"])).toMatchObject([
            { kind: "activity", items: [{ kind: "write" }] },
        ]);
    });

    it("asks each question once, in one group, and skips questions the server refused", () => {
        const ask = (id: string, question: string, state = "output-available") => ({
            type: "tool-ask_user",
            toolCallId: id,
            state,
            input: { question, options: [{ label: "A" }, { label: "B" }] },
        });
        const segments = buildSegments([
            { type: "text", text: "Quick check." },
            ask("a0", "A very long question the server refused", "output-error"),
            ask("a1", "Which list?"),
            ask("a2", "which  list?"),
            ask("a3", "When?"),
            { ...ask("a4", "Which matters most today?"), output: { asked: false, reason: "skipped recently" } },
        ] as UIMessage["parts"]);
        expect(segments.map((s) => s.kind)).toEqual(["text", "ask"]);
        if (segments[1]?.kind !== "ask") throw new Error("expected ask");
        expect(segments[1].parts.map((part) => part.toolCallId)).toEqual(["a2", "a3"]);
    });

    it("shows a proposed plan (fit_day, find_time) as its card once answered, and as a read chip while it runs", () => {
        const running = {
            type: "tool-fit_day" as const,
            toolCallId: "f1",
            state: "input-available" as const,
            input: { day: "2026-10-20" },
        };
        const answered = {
            ...running,
            toolCallId: "f2",
            state: "output-available" as const,
            output: { ok: true, day: "2026-10-20", placed: [], didntFit: [], notSized: [], gaps: true },
        };
        expect(buildSegments([running] as UIMessage["parts"]).map((s) => s.kind)).toEqual(["activity"]);
        expect(buildSegments([answered] as UIMessage["parts"])).toEqual([{ kind: "card", part: answered }]);
    });

    it("retains retired and unknown tool cards, ignoring nonvisual and empty text parts", () => {
        const parts: UIMessage["parts"] = [
            { type: "reasoning", text: "Thinking" },
            { type: "step-start" },
            { type: "text", text: "" },
            { type: "tool-propose_tasks", toolCallId: "old", state: "output-available", input: {}, output: {} },
            { type: "tool-future_tool", toolCallId: "new", state: "input-streaming" },
        ];
        expect(buildSegments(parts)).toEqual([
            { kind: "card", part: parts[3] },
            { kind: "card", part: parts[4] },
        ]);
    });

    it("moves receipts from sent to delivered to read, but keeps typing until reply text arrives", () => {
        const user: UIMessage = { id: "u1", role: "user", parts: [{ type: "text", text: "Hello" }] };
        expect(describeThread([user], "submitted")).toMatchObject({ receiptState: "sent", awaitingReply: true });
        expect(describeThread([user], "streaming")).toMatchObject({ receiptState: "delivered", awaitingReply: true });
        const thinking: UIMessage = { id: "a1", role: "assistant", parts: [{ type: "reasoning", text: "" }] };
        expect(describeThread([user, thinking], "streaming")).toMatchObject({
            receiptState: "read",
            awaitingReply: true,
        });
        thinking.parts.push({ type: "text", text: "Hello there" });
        expect(describeThread([user, thinking], "streaming")).toMatchObject({
            receiptState: "read",
            awaitingReply: false,
        });
        expect(describeThread([user, thinking, { ...user, id: "u2" }], "submitted")).toMatchObject({
            lastUserIndex: 2,
            lastAssistantIndex: 1,
            receiptState: "sent",
            awaitingReply: true,
        });
    });

    it("uses tool activity as evidence of receipt without treating empty text as a reply", () => {
        const messages: UIMessage[] = [
            { id: "u", role: "user", parts: [] },
            {
                id: "a",
                role: "assistant",
                parts: [{ type: "tool-get_tasks", toolCallId: "r", state: "input-streaming" }],
            },
        ];
        expect(describeThread(messages, "streaming")).toMatchObject({ receiptState: "read", awaitingReply: true });
        expect(describeThread([], "ready")).toMatchObject({
            lastUserIndex: -1,
            lastAssistantIndex: -1,
            awaitingReply: false,
        });
    });

    it("extracts image references and failed status without assuming metadata shape", () => {
        const message: UIMessage = {
            id: "u",
            role: "user",
            metadata: { status: "failed" },
            parts: [
                imageFilePart("11111111-1111-4111-8111-111111111111"),
                { type: "file", mediaType: "image/png", url: "https://example.com/image.png" },
            ],
        };
        expect(imageIdsOf(message)).toEqual(["11111111-1111-4111-8111-111111111111"]);
        expect(messageStatus(message)).toBe("failed");
        expect(messageStatus({ ...message, metadata: "invalid" })).toBeUndefined();
    });
});
