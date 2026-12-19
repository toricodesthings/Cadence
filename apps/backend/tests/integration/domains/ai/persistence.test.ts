import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { apiAs } from "../../../support/app";
import { asOwner, createUser, getTestDb, startTestDb } from "../../../support/db";

vi.mock("../../../../src/platform/db", async (orig) => ({
    ...(await orig<typeof import("../../../../src/platform/db")>()),
    getDbClient: (await import("../../../support/db")).getTestDb,
}));

import { aiRoutes } from "../../../../src/domains/ai/ai.route";
import {
    appendUserMessage,
    resolveOrCreateConversation,
    saveAssistantMessage,
    setTurnContext,
} from "../../../../src/domains/ai/persistence/conversation-repo";
import { withRls } from "../../../../src/platform/rls";
let userId: string;
let ai: ReturnType<typeof apiAs>;
let otherId: string;
let otherAi: ReturnType<typeof apiAs>;

const DEV = { DEPLOYMENT_STAGE: "development" };

beforeAll(startTestDb);
beforeEach(async () => {
    userId = await createUser();
    otherId = await createUser();
    ai = apiAs(userId, "/ai", aiRoutes, DEV);
    otherAi = apiAs(otherId, "/ai", aiRoutes, DEV);
});

async function seedThread(owner: string, opts: { lastMessageAt?: string; assistantParts?: unknown[] } = {}) {
    return withRls(getTestDb(), owner, async (tx) => {
        const { id } = await resolveOrCreateConversation(tx, owner, {});
        await appendUserMessage(
            tx,
            owner,
            id,
            { id: `u-${id}`, role: "user", parts: [{ type: "text", text: "hi" }] },
            {},
        );
        await saveAssistantMessage(
            tx,
            owner,
            id,
            { id: `a-${id}`, role: "assistant", parts: opts.assistantParts ?? [{ type: "text", text: "hello" }] },
            { status: "complete" },
        );
        if (opts.lastMessageAt) {
            const { aiConversations } = await import("../../../../src/db/schema");
            const { eq } = await import("drizzle-orm");
            await tx
                .update(aiConversations)
                .set({ lastMessageAt: opts.lastMessageAt })
                .where(eq(aiConversations.id, id));
        }
        return id;
    });
}

describe("conversation list and history", () => {
    it("keeps the replay-only turn context on the server", async () => {
        const id = await seedThread(userId);
        await withRls(getTestDb(), userId, (tx) => setTurnContext(tx, userId, id, `u-${id}`, "Today at a glance: …"));

        const { body } = await ai("GET", `/conversations/${id}`);

        expect(body.data.messages[0].metadata).toEqual({});
        expect(JSON.stringify(body)).not.toContain("Today at a glance");
    });

    it("lists only the caller's threads, most recent first", async () => {
        const older = await seedThread(userId, { lastMessageAt: "2026-03-01T00:00:00.000Z" });
        const newer = await seedThread(userId, { lastMessageAt: "2026-03-02T00:00:00.000Z" });
        await seedThread(otherId);

        const { body } = await ai("GET", "/conversations");

        expect(body.data.conversations.map((c: any) => c.id)).toEqual([newer, older]);
    });

    it("loads a thread's messages in order as UI messages", async () => {
        const id = await seedThread(userId);

        const { body } = await ai("GET", `/conversations/${id}`);

        expect(body.data.conversation.id).toBe(id);
        expect(body.data.messages).toEqual([
            { id: `u-${id}`, role: "user", parts: [{ type: "text", text: "hi" }], metadata: {} },
            { id: `a-${id}`, role: "assistant", parts: [{ type: "text", text: "hello" }], metadata: {} },
        ]);
    });
});

describe("rename, archive, delete", () => {
    it("renames and archives a thread", async () => {
        const id = await seedThread(userId);

        expect((await ai("PATCH", `/conversations/${id}`, { title: "Plan the week" })).body.data.title).toBe(
            "Plan the week",
        );
        expect((await ai("PATCH", `/conversations/${id}`, { archived: true })).body.data).toMatchObject({
            title: "Plan the week",
            archived: true,
        });
    });

    it("rejects a patch that changes nothing", async () => {
        expect((await ai("PATCH", `/conversations/${await seedThread(userId)}`, {})).status).toBe(400);
    });

    it("deletes a thread and its messages", async () => {
        const id = await seedThread(userId);

        expect((await ai("DELETE", `/conversations/${id}`)).body.data).toEqual({ id, deleted: true });
        expect((await ai("GET", `/conversations/${id}`)).status).toBe(404);
        const left = await asOwner(
            async (pg) =>
                (
                    await pg.query<{ n: number }>(
                        "SELECT count(*)::int n FROM ai_messages WHERE conversation_id = $1",
                        [id],
                    )
                ).rows[0].n,
        );
        expect(left).toBe(0);
    });

    it("clears the archive: every archived thread goes, active ones and other users' stay", async () => {
        const kept = await seedThread(userId);
        const [a, b] = [await seedThread(userId), await seedThread(userId)];
        const theirs = await seedThread(otherId);
        for (const id of [a, b]) await ai("PATCH", `/conversations/${id}`, { archived: true });
        await otherAi("PATCH", `/conversations/${theirs}`, { archived: true });

        expect((await ai("DELETE", "/conversations/archived")).body.data).toEqual({ deleted: 2 });
        expect((await ai("GET", "/conversations")).body.data.conversations.map((c: any) => c.id)).toEqual([kept]);
        expect((await otherAi("GET", `/conversations/${theirs}`)).status).toBe(200);
        expect((await ai("DELETE", "/conversations/archived")).body.data).toEqual({ deleted: 0 });
    });

    it("treats another user's thread as not found for read, rename, and delete, and leaves it intact", async () => {
        const theirs = await seedThread(otherId);

        expect((await ai("GET", `/conversations/${theirs}`)).status).toBe(404);
        expect((await ai("PATCH", `/conversations/${theirs}`, { title: "hijacked" })).status).toBe(404);
        expect((await ai("DELETE", `/conversations/${theirs}`)).status).toBe(404);
        expect((await otherAi("GET", `/conversations/${theirs}`)).body.data.messages).toHaveLength(2);
    });

    it("refuses to adopt a client-chosen thread id that another user already owns", async () => {
        const theirs = await seedThread(otherId);

        await expect(
            withRls(getTestDb(), userId, (tx) => resolveOrCreateConversation(tx, userId, { conversationId: theirs })),
        ).rejects.toMatchObject({
            code: "NOT_FOUND",
        });
    });
});

describe("answering approvals", () => {
    const WAITING = {
        type: "tool-create_tag",
        toolCallId: "call-1",
        state: "approval-requested",
        input: { name: "Errands" },
        approval: { id: "ap-1" },
    };
    const answer = (conversationId: string, id = "ap-1") => ({
        conversationId,
        approvals: [{ id, approved: true }],
        currentDate: "2026-09-23T12:00:00.000Z",
    });

    it("refuses when the thread's last reply isn't waiting on that approval", async () => {
        const settled = await seedThread(userId);
        const waiting = await seedThread(userId, { assistantParts: [WAITING] });

        expect((await ai("POST", "/chat", answer(settled))).status).toBe(409);
        expect((await ai("POST", "/chat", answer(waiting, "ap-other"))).status).toBe(409);
    });

    it("treats another user's thread as not found and leaves its approval waiting", async () => {
        const theirs = await seedThread(otherId, { assistantParts: [WAITING] });

        expect((await ai("POST", "/chat", answer(theirs))).status).toBe(404);
        expect((await otherAi("GET", `/conversations/${theirs}`)).body.data.messages[1].parts[0].state).toBe(
            "approval-requested",
        );
    });
});
