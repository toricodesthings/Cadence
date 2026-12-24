import { tool } from "ai";
import { z } from "zod";
import { and, eq, desc, inArray, sql } from "drizzle-orm";
import { inboxItems } from "../../../db/schema";
import { AppError, throwIfNotFound } from "../../../platform/errors";
import { checkIdempotency, recordMutation } from "../../../platform/idempotency";
import type { Env } from "../../../types/env";
import type { Tx } from "../../../types/db";
import { clampLimit, pageOf, toolRunner, type AgentContext } from "./runtime";
import { toMinimalInboxItem } from "./projections";
import { NOTE_READ_LIMIT, offsetSchema } from "./drafts";
import { deleteCaptures, processCapture, unprocessCapture, updateCapture } from "../../inbox/inbox.service";
import { insertInboxItemSchema } from "@cadence/contracts/inbox";
import { suggestPlacement } from "../../decisions/placement";
import { assertRowRoom, assertStorageRoom } from "../../../platform/storage-ceiling";

const selectInboxPage = (tx: Tx, userId: string, includeProcessed: boolean, limit: number, offset: number) =>
    tx
        .select({
            id: inboxItems.id,
            rawText: inboxItems.rawText,
            captureKind: inboxItems.captureKind,
            captureStatus: inboxItems.captureStatus,
            placedTaskId: inboxItems.placedTaskId,
        })
        .from(inboxItems)
        .where(
            includeProcessed
                ? eq(inboxItems.userId, userId)
                : and(eq(inboxItems.userId, userId), inArray(inboxItems.captureStatus, ["clarifying", "kept"])),
        )
        .orderBy(desc(inboxItems.createdAt), desc(inboxItems.id))
        .limit(limit)
        .offset(offset);

type CaptureResult = { inboxItemId: string; status: string; taskId?: string };

async function assertRewritable(tx: Tx, userId: string, inboxItemId: string): Promise<void> {
    const [current] = await tx
        .select({ length: sql<number>`length(${inboxItems.rawText})` })
        .from(inboxItems)
        .where(and(eq(inboxItems.id, inboxItemId), eq(inboxItems.userId, userId)));
    if (current && current.length > NOTE_READ_LIMIT) {
        throw new AppError(400, "VALIDATION_ERROR", "That capture is too long to rewrite whole");
    }
}

async function finishCapture(tx: Tx, userId: string, inboxItemId: string, text?: string): Promise<CaptureResult> {
    const [capture] = await tx
        .select({ rawText: inboxItems.rawText })
        .from(inboxItems)
        .where(and(eq(inboxItems.id, inboxItemId), eq(inboxItems.userId, userId)));
    throwIfNotFound(capture, "Inbox item");
    if (text !== undefined) await updateCapture(tx, userId, inboxItemId, { rawText: text });
    const { task } = await processCapture(tx, userId, inboxItemId, {
        title: text ?? capture.rawText,
        complete: true,
    });
    return { inboxItemId, status: "done", taskId: task.id };
}

function statusFor(action: "note" | "discard" | "done" | "new" | undefined) {
    if (action === "note") return "kept" as const;
    return action === "discard" ? ("discarded" as const) : undefined;
}

async function updateOneCapture(
    tx: Tx,
    userId: string,
    { inboxItemId, text, action }: { inboxItemId: string; text?: string; action?: "note" | "discard" | "done" | "new" },
): Promise<CaptureResult> {
    if (text !== undefined) await assertRewritable(tx, userId, inboxItemId);
    if (action === "new") await unprocessCapture(tx, userId, inboxItemId);
    if (action === "done") return finishCapture(tx, userId, inboxItemId, text);
    const status = statusFor(action);
    const change = { ...(text !== undefined && { rawText: text }), ...(status && { captureStatus: status }) };
    const row = Object.keys(change).length ? await updateCapture(tx, userId, inboxItemId, change) : undefined;
    return { inboxItemId, status: row?.captureStatus ?? "clarifying" };
}

export const inboxTools = (env: Env, userId: string, ctx: AgentContext) => {
    const run = toolRunner(env, userId, ctx);
    return {
        get_inbox_items: tool({
            description:
                "Captures in Capture, newest first: thoughts to sort and kept notes (isNote). A placed one carries the taskId it became. " +
                "more:true and nextOffset when there's more.",
            inputSchema: z.object({
                includeProcessed: z
                    .boolean()
                    .default(false)
                    .describe("Also captures already placed, ticked off or discarded."),
                offset: offsetSchema,
                limit: z.number().int().min(1).max(50).default(20),
            }),
            execute: async ({ includeProcessed, offset = 0, limit }) =>
                run.read("get_inbox_items", async (tx) => {
                    const cap = clampLimit(limit);
                    const rows = await selectInboxPage(tx, userId, includeProcessed, cap + 1, offset);
                    const { items, ...page } = pageOf(rows, cap, offset);
                    return { items: items.map(toMinimalInboxItem), ...page };
                }),
        }),

        capture_to_inbox: tool({
            description:
                "Saves a thought to Capture right away (no approval: it's additive and can be discarded). Returns its id.",
            inputSchema: z.object({
                rawText: z.string().min(1).max(5000).describe("The thought, verbatim."),
                captureKind: z.enum(["task", "thought", "reference", "unknown"]).default("unknown"),
            }),
            execute: async ({ rawText, captureKind }, { toolCallId }) => {
                const result = await run.read("capture_to_inbox", async (tx) => {
                    const existingId = await checkIdempotency(tx, userId, toolCallId);
                    if (existingId) {
                        const [existing] = await tx
                            .select({ id: inboxItems.id, rawText: inboxItems.rawText })
                            .from(inboxItems)
                            .where(and(eq(inboxItems.id, existingId), eq(inboxItems.userId, userId)));
                        if (existing) return { item: existing, deduped: true as const };
                    }
                    await assertRowRoom(tx, userId, "captures");
                    await assertStorageRoom(tx, userId, [rawText]);
                    const [row] = await tx
                        .insert(inboxItems)
                        .values({ userId, rawText, captureKind })
                        .returning({ id: inboxItems.id, rawText: inboxItems.rawText });
                    await recordMutation(tx, userId, toolCallId, row.id);
                    return { item: row, deduped: false as const };
                });
                if ("item" in result && !result.deduped) ctx.waitUntil?.(suggestPlacement(env, userId, result.item.id));
                return result;
            },
        }),

        update_captures: tool({
            description:
                "Changes 1–50 captures: new words, and/or an action: note (keep as a note), discard, done (tick off: " +
                "it goes to Completed), or new (back to New, the Undo for any of these; a task it became goes to Trash). Returns each result.",
            inputSchema: z.object({
                items: z
                    .array(
                        z
                            .object({
                                inboxItemId: z.uuid(),
                                text: insertInboxItemSchema.shape.rawText
                                    .optional()
                                    .describe(
                                        `The capture's new words (only for one read whole: ≤${NOTE_READ_LIMIT} characters).`,
                                    ),
                                action: z.enum(["note", "discard", "done", "new"]).optional(),
                            })
                            .refine((v) => v.text !== undefined || v.action !== undefined, "Send text or an action"),
                    )
                    .min(1)
                    .max(50),
            }),
            execute: async ({ items }, { toolCallId }) =>
                run.write("update_captures", toolCallId, async (tx) => {
                    const results: CaptureResult[] = [];
                    for (const item of items) results.push(await updateOneCapture(tx, userId, item));
                    return { result: { results }, id: items[0].inboxItemId };
                }),
        }),

        delete_captures: tool({
            description:
                "Deletes 1–50 captures for good (can't be undone; discard is the restorable way). Tasks made from them stay. " +
                "Echo each text. Returns how many were deleted.",
            inputSchema: z.object({
                items: z
                    .array(z.object({ inboxItemId: z.uuid(), text: z.string().max(5000) }))
                    .min(1)
                    .max(50),
            }),
            execute: async ({ items }, { toolCallId }) =>
                run.write("delete_captures", toolCallId, async (tx) => {
                    const rows = await deleteCaptures(
                        tx,
                        userId,
                        items.map((item) => item.inboxItemId),
                    );
                    return { result: { deleted: rows.length }, id: userId };
                }),
        }),
    };
};
