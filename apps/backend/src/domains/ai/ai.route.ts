import { Hono, type Context } from "hono";
import type { z } from "zod";
import type { AppEnv } from "../../platform/types";
import { createUIMessageStreamResponse, generateId, UI_MESSAGE_STREAM_HEADERS } from "ai";
import { apiValidator, idParam } from "../../platform/validation";
import { withCallerRls } from "../../platform/rls";
import { getRequestId } from "../../platform/request-log";
import { hashIdentifier } from "../../platform/log";
import { getIdempotencyKey } from "../../platform/idempotency";
import { getRedis } from "../../platform/redis";
import {
    chatRequestSchema,
    listConversationsQuerySchema,
    conversationMessagesQuerySchema,
    conversationPatchSchema,
    stopStreamSchema,
} from "@cadence/contracts/ai";
import { createRunDiagnostics } from "./run-diagnostics";
import {
    loadConversationMessages,
    saveAssistantMessage,
    listConversations,
    getConversation,
    renameOrArchiveConversation,
    deleteConversation,
    listConversationImageIds,
    listArchivedImageIds,
    deleteArchivedConversations,
} from "./persistence/conversation-repo";
import { readStepsInput, stepsPromptFor, suggestSteps } from "./steps";
import { suggestStepsSchema } from "@cadence/contracts/planning";
import { buildResumeStream, mirrorChunks, readMeta, requestAbort } from "./streaming/resume";
import { toClientMessage } from "./persistence/message-mapper";
import { makeFenceNonce } from "./safety/injection-policy";
import { assertMessageWithinCaps } from "./safety/input-guard";
import { admitChatTurn, emptyUsage, estimateReserve, readUsage, resolveLimits } from "./safety/rate-limit";
import { aiImageKey, deleteImageObjects } from "./images/chat-images";
import { throwIfNotFound } from "../../platform/errors";
import type { Env } from "../../types/env";

import {
    closeActiveStream,
    newImageCount,
    pickTurnModel,
    prepareChatTurn,
    readIncoming,
    settleTurn,
    streamChatTurn,
    type AiContext,
    type ChatTurn,
} from "./chat-turn";

const SNAPSHOT_PART_TYPES = new Set(["text", "reasoning", "step-start"]);

function abandonTurn(c: AiContext, turn: ChatTurn) {
    const { rlRedis, admitted, redis, conversationId, userId, userHash, requestId, reserved, streamId } = turn;
    const userKey = userHash;
    if (rlRedis && admitted) {
        c.executionCtx.waitUntil(settleTurn(c, rlRedis, admitted, userKey, reserved, 0, { requestId, userHash }));
    }
    if (redis && conversationId) {
        c.executionCtx.waitUntil(closeActiveStream(c, redis, userId, userKey, conversationId, streamId, "failed"));
    }
}

async function saveStoppedReply(
    c: Context<AppEnv>,
    stop: {
        redis: NonNullable<ReturnType<typeof getRedis>>;
        userKey: string;
        streamId: string;
        userId: string;
        conversationId: string;
        message: NonNullable<z.infer<typeof stopStreamSchema>["assistantMessage"]>;
    },
) {
    const { redis, userKey, streamId, userId, conversationId, message } = stop;
    const meta = await readMeta(redis, userKey, streamId).catch(() => null);
    if (meta?.userId !== userId || meta.messageId !== message.id) return;
    try {
        assertMessageWithinCaps(message);
        const parts = message.parts.filter((part) => SNAPSHOT_PART_TYPES.has(part.type));
        if (parts.length > 0) {
            await withCallerRls(c, (tx) =>
                saveAssistantMessage(
                    tx,
                    userId,
                    conversationId,
                    { ...message, parts },
                    { status: "aborted", metadata: {}, onlyIfAbsent: true },
                ),
            );
        }
    } catch {}
}

async function deleteStoredImages(
    env: Env,
    userId: string,
    images: { id: string; mediaType: "image/webp" | "application/pdf" }[],
) {
    if (images.length === 0 || !env.USER_ASSETS) return;
    const userKey = await hashIdentifier(userId);
    await deleteImageObjects(
        env.USER_ASSETS,
        images.map((image) => aiImageKey(userKey, image.id, image.mediaType)),
    );
}

export const aiRoutes = new Hono<AppEnv>()
    .post("/chat", apiValidator("json", chatRequestSchema), async (c) => {
        const userId = c.get("userId");
        const requestId = getRequestId(c);
        const userHash = await hashIdentifier(userId);
        const body = c.req.valid("json");
        const limits = resolveLimits(c.env);
        const requestStartedAt = c.get("requestStartedAt");
        const since = () => Date.now() - requestStartedAt;
        const diagnosticClockStart = performance.now();
        const diagnosticArrivalOffset = since();
        const diagnostics = createRunDiagnostics(
            () => diagnosticArrivalOffset + performance.now() - diagnosticClockStart,
        );
        const { incoming, incomingText, imageIds, imageTypes } = readIncoming(body.message, limits.imagesPerMessage);

        const nonce = makeFenceNonce();
        const modelId = await pickTurnModel(c, body.conversationId, {
            text: incomingText,
            attachmentCount: imageIds.length,
        });
        const clientMessageId = body.clientMessageId ?? getIdempotencyKey(c);

        const redis = getRedis(c.env);
        const userKey = userHash;
        const streamId = generateId();

        const endAdmission = diagnostics.beginPhase("admission");
        const newImages = await newImageCount(c, body.conversationId, imageIds, imageTypes);
        const rlRedis = getRedis(c.env);
        const reserved = estimateReserve(incomingText.length, limits, imageIds.length);
        const {
            rejected,
            admitted,
            headers: rlHeaders,
        } = await admitChatTurn(c, rlRedis, { userKey, userHash, reserved, limits, newImages });
        if (rejected) return rejected;

        endAdmission();
        const turn: ChatTurn = {
            userId,
            userHash,
            requestId,
            body,
            incoming,
            incomingText,
            imageIds,
            modelId,
            nonce,
            clientMessageId,
            streamId,
            redis,
            rlRedis,
            admitted,
            reserved,
            diagnostics,
            since,
            abortController: new AbortController(),
            timing: {},
            conversationId: undefined,
        };
        try {
            const prepared = await prepareChatTurn(c, turn);
            turn.timing.setupMs = since();
            const timedStream = await streamChatTurn(c, turn, prepared);
            return createUIMessageStreamResponse({
                stream: timedStream,
                headers: rlHeaders,
                consumeSseStream: ({ stream }) => {
                    c.executionCtx.waitUntil(
                        (async () => {
                            const { redis } = turn;
                            if (!redis) {
                                await stream.pipeTo(new WritableStream()).catch(() => {});
                                return;
                            }

                            await mirrorChunks({ stream, redis, userKey, streamId });
                        })(),
                    );
                },
            });
        } catch (error) {
            turn.abortController.abort();
            abandonTurn(c, turn);
            throw error;
        }
    })
    .post("/steps", apiValidator("json", suggestStepsSchema), async (c) => {
        const userId = c.get("userId");
        const { taskId, smaller } = c.req.valid("json");
        const input = await withCallerRls(c, (tx) => readStepsInput(tx, userId, taskId));
        const userHash = await hashIdentifier(userId);
        const limits = resolveLimits(c.env);
        const rlRedis = getRedis(c.env);
        const reserved = estimateReserve(stepsPromptFor(input, smaller).length, limits);
        const { rejected, admitted } = await admitChatTurn(c, rlRedis, {
            userKey: userHash,
            userHash,
            reserved,
            limits,
            newImages: 0,
        });
        if (rejected) return rejected;
        let tokens = 0;
        try {
            const drafted = await suggestSteps(c.env, userHash, input, smaller);
            tokens = drafted.tokens;
            return c.json({ data: { steps: drafted.steps } });
        } finally {
            if (rlRedis && admitted) {
                c.executionCtx.waitUntil(settleTurn(c, rlRedis, admitted, userHash, reserved, tokens, { userHash }));
            }
        }
    })
    .get("/chat/:id/stream", idParam, async (c) => {
        const userId = c.get("userId");
        const { id } = c.req.valid("param");
        const redis = getRedis(c.env);
        if (!redis) return new Response(null, { status: 204 });

        const conversation = await withCallerRls(c, (tx) => getConversation(tx, userId, id));
        throwIfNotFound(conversation, "Conversation");
        const sid = conversation!.activeStreamId ?? conversation!.lastStreamId;
        if (!sid) return new Response(null, { status: 204 });

        const userKey = await hashIdentifier(userId);
        const meta = await readMeta(redis, userKey, sid).catch(() => null);
        if (!meta || meta.userId !== userId) return new Response(null, { status: 204 });

        return new Response(buildResumeStream(redis, userKey, sid), { headers: UI_MESSAGE_STREAM_HEADERS });
    })
    .post("/chat/:id/stop", idParam, apiValidator("json", stopStreamSchema), async (c) => {
        const userId = c.get("userId");
        const { id } = c.req.valid("param");
        const body = c.req.valid("json");
        const redis = getRedis(c.env);

        const conversation = await withCallerRls(c, (tx) => getConversation(tx, userId, id));
        throwIfNotFound(conversation, "Conversation");
        const sid = conversation!.activeStreamId;
        if (!redis || !sid) return c.json({ data: { success: true } });

        if (body.activeStreamId && body.activeStreamId !== sid) {
            return c.json({ data: { success: true } });
        }

        const userKey = await hashIdentifier(userId);
        await requestAbort(redis, userKey, sid).catch(() => {});

        const message = body.assistantMessage;
        if (message) {
            await saveStoppedReply(c, { redis, userKey, streamId: sid, userId, conversationId: id, message });
        }
        return c.json({ data: { success: true } });
    })
    .patch("/conversations/:id", idParam, apiValidator("json", conversationPatchSchema), async (c) => {
        const { id } = c.req.valid("param");
        const patch = c.req.valid("json");

        const conversation = await withCallerRls(c, async (tx, userId) => {
            await renameOrArchiveConversation(tx, userId, id, patch);
            return getConversation(tx, userId, id);
        });

        return c.json({ data: conversation });
    })
    .get("/usage", async (c) => {
        const userId = c.get("userId");
        const limits = resolveLimits(c.env);
        const rlRedis = getRedis(c.env);
        if (!rlRedis) return c.json({ data: emptyUsage(limits) });
        const userKey = await hashIdentifier(userId);
        const usage = await readUsage(rlRedis, userKey, limits).catch(() => emptyUsage(limits));
        c.header("Cache-Control", "private, max-age=5");
        return c.json({ data: usage });
    })
    .get("/conversations", apiValidator("query", listConversationsQuerySchema), async (c) => {
        const { limit, cursor } = c.req.valid("query");

        const conversations = await withCallerRls(c, (tx, userId) => listConversations(tx, userId, { limit, cursor }));

        c.header("Cache-Control", "private, max-age=0, stale-while-revalidate=5");
        return c.json({ data: { conversations } });
    })
    .get("/conversations/:id", idParam, apiValidator("query", conversationMessagesQuerySchema), async (c) => {
        const { id } = c.req.valid("param");
        const { limit, before } = c.req.valid("query");

        const result = await withCallerRls(c, async (tx, userId) => {
            const conversation = await getConversation(tx, userId, id);
            throwIfNotFound(conversation, "Conversation");
            const rows = await loadConversationMessages(tx, userId, id, { limit, beforeOrderIndex: before });
            return { conversation, messages: rows.map(toClientMessage) };
        });

        c.header("Cache-Control", "private, max-age=0, stale-while-revalidate=5");
        return c.json({ data: result });
    })
    .delete("/conversations/archived", async (c) => {
        const userId = c.get("userId");

        const stored = await withCallerRls(c, (tx) => listArchivedImageIds(tx, userId));
        await deleteStoredImages(c.env, userId, stored);
        const deleted = await withCallerRls(c, (tx) => deleteArchivedConversations(tx, userId));

        return c.json({ data: { deleted } });
    })
    .delete("/conversations/:id", idParam, async (c) => {
        const userId = c.get("userId");
        const { id } = c.req.valid("param");

        const stored = await withCallerRls(c, (tx) => listConversationImageIds(tx, userId, id));
        await deleteStoredImages(c.env, userId, stored);
        await withCallerRls(c, (tx) => deleteConversation(tx, userId, id));

        return c.json({ data: { id, deleted: true } });
    });
