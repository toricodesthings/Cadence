import type { Context } from "hono";
import type { z } from "zod";
import { createAgentUIStream, createUIMessageStream, generateId, type LanguageModelUsage, type UIMessage } from "ai";
import { CONVERSATION_TITLE_DATA_TYPE } from "@cadence/contracts/ai";
import { TOOL_CATALOG } from "@cadence/contracts/ai-tools";
import { withCallerRls } from "../../platform/rls";
import { syncUserZoneWithSettings } from "../../platform/user-zone";
import { logger, issuesFromError } from "../../platform/log";
import { getRedis } from "../../platform/redis";
import { chatRequestSchema } from "@cadence/contracts/ai";
import { getAgentInstance } from "./agent";
import { usableFactIds, loadContextFacts } from "./memory/memory-store";
import { validateStoredContexts } from "./memory/replay";
import { isLearning, memoryStateOf } from "./memory/memory-mode";
import { citedFactIds, redactMemoryReads } from "./memory/replay";
import { userClock } from "./turn";
import { formatInZone } from "@cadence/domain/time";
import type { Tx } from "../../types/db";
import { createRunDiagnostics } from "./run-diagnostics";
import { storedTurnContext, turnContexts, withTurnContext } from "./prompt/prompt";
import { getModelId, pickChatModel } from "./model-router";
import {
    resolveOrCreateConversation,
    lockActiveStream,
    loadConversationMessages,
    appendUserMessage,
    truncateMessagesAfter,
    deleteAllMessages,
    saveAssistantMessage,
    lastUserTexts,
    touchConversation,
    getConversation,
    setActiveStream,
    finalizeActiveStream,
    setTitleIfEmpty,
    setTurnContext,
} from "./persistence/conversation-repo";
import { generateConversationTitle } from "./title/generate-title";
import { closeStream, openStream, readMeta, startAbortWatcher, type StreamState } from "./streaming/resume";
import {
    applyApprovals,
    compactOldReads,
    dropForeignReasoning,
    dropUnsignedReasoning,
    extractText,
    isTextPart,
    keepFinishedWrites,
    recentStart,
    rowToUIMessage,
    settleUnanswered,
} from "./persistence/message-mapper";
import { stripNonce } from "./safety/injection-policy";
import { assertMessageWithinCaps, startAtUser } from "./safety/input-guard";
import { buildStreamError, streamErrorCause, streamErrorToText } from "./safety/stream-error";
import { addDailySpend } from "../../platform/daily-budget";
import {
    addStepSpend,
    admitChatTurn,
    meterUsage,
    readMeteredTokens,
    settle,
    type TurnSpend,
} from "./safety/rate-limit";
import { hydrateImages, imageIdsIn, imageTypesIn, markSent, resolveTurnImages } from "./images/chat-images";
import { AppError, throwIfNotFound } from "../../platform/errors";
import type { Env } from "../../types/env";
import type { AuthVariables } from "../../platform/auth";
import { replanReminders } from "../push/reminder-clock";
import { scheduleLearn } from "./memory/queue";
import { settleFieldQuestion } from "./tools/ask";

const STREAM_TIMEOUT_MS = 45_000;
const FIRST_CHUNK_TIMEOUT_MS = 15_000;

type ChatMessage = {
    id: string;
    role: "user" | "assistant" | "system";
    parts: unknown[];
    metadata?: Record<string, unknown>;
};

function stripNonceFromMessage(message: ChatMessage, nonce: string): ChatMessage {
    const parts = (message.parts ?? []).map((p) =>
        isTextPart(p) && typeof p.text === "string" ? { ...p, text: stripNonce(p.text, nonce) } : p,
    );
    return { ...message, parts };
}

type StoredTurn = {
    conversationId: string;
    history: ChatMessage[];
    continues: boolean;
    needsTitle: boolean;
    continuation: ReturnType<typeof continuationOf> | "approval";
};
type TurnTiming = { setupMs?: number; ttftMs?: number; firstTextMs?: number };
export type AiContext = Context<{ Bindings: Env; Variables: AuthVariables }>;

export type ChatTurn = {
    userId: string;
    userHash: string;
    requestId: string;
    body: z.infer<typeof chatRequestSchema>;
    incoming: ChatMessage | undefined;
    incomingText: string;
    imageIds: string[];
    modelId: string;
    nonce: string;
    clientMessageId: string | undefined;
    streamId: string;
    redis: ReturnType<typeof getRedis>;
    rlRedis: ReturnType<typeof getRedis>;
    admitted: Awaited<ReturnType<typeof admitChatTurn>>["admitted"];
    reserved: number;
    diagnostics: ReturnType<typeof createRunDiagnostics>;
    since: () => number;
    abortController: AbortController;
    timing: TurnTiming;
    conversationId: string | undefined;
};

export function readIncoming(message: unknown, imagesPerMessage: number) {
    const incoming = message as ChatMessage | undefined;
    if (!incoming)
        return { incoming, incomingText: "", imageIds: [] as string[], imageTypes: new Map<string, string>() };
    assertMessageWithinCaps(incoming, imagesPerMessage);
    return {
        incoming,
        incomingText: extractText(incoming.parts),
        imageIds: imageIdsIn(incoming.parts),
        imageTypes: imageTypesIn(incoming.parts),
    };
}

async function turnSettings(
    tx: Tx,
    userId: string,
    body: { timezone?: string; conversationId?: string },
    incomingText: string,
) {
    const { timezone, settings } = await syncUserZoneWithSettings(tx, userId, body.timezone);
    let stored: string[] = [];
    try {
        if (body.conversationId) stored = (await lastUserTexts(tx, userId, body.conversationId, 3)) ?? [];
    } catch {}
    const answeredField = await settleFieldQuestion(tx, userId, settings, incomingText);
    const previous = stored.filter((text) => text !== incomingText).slice(-1)[0];
    const userTexts = [...new Set([...stored, incomingText].filter(Boolean))];
    return {
        timezone,
        settings,
        userTexts,
        answeredField,
        queryText: [previous, incomingText].filter(Boolean).join("\n") || undefined,
    };
}

export async function newImageCount(
    c: AiContext,
    conversationId: string | undefined,
    imageIds: string[],
    imageTypes: Map<string, string>,
) {
    if (!imageIds.length) return 0;
    const { newCount } = await withCallerRls(c, (tx) =>
        resolveTurnImages(tx, c.get("userId"), conversationId, imageIds, imageTypes),
    );
    return newCount;
}

export async function pickTurnModel(
    c: AiContext,
    conversationId: string | undefined,
    routed: { text: string; attachmentCount: number },
) {
    const modelId = pickChatModel(c.env, routed);
    if (!conversationId || modelId === getModelId(c.env)) return modelId;
    const previous = await withCallerRls(c, (tx) => getConversation(tx, c.get("userId"), conversationId)).catch(
        () => null,
    );
    return pickChatModel(c.env, routed, previous?.model);
}

export async function closeActiveStream(
    c: AiContext,
    redis: NonNullable<ReturnType<typeof getRedis>>,
    userId: string,
    userKey: string,
    conversationId: string,
    streamId: string,
    status: "complete" | "failed" | "aborted",
) {
    const streamState: StreamState = status === "complete" ? "done" : status === "failed" ? "error" : "aborted";
    await closeStream(redis, userKey, streamId, streamState).catch(() => {});
    await withCallerRls(c, (tx) => finalizeActiveStream(tx, userId, conversationId, streamId, status)).catch(() => {});
}

export async function settleTurn(
    c: AiContext,
    rlRedis: ReturnType<typeof getRedis>,
    admitted: boolean,
    userKey: string,
    reserved: number,
    actualTokens: number,
    meta: Record<string, unknown>,
) {
    if (!rlRedis || !admitted) return;
    await settle(rlRedis, userKey, reserved, actualTokens).catch(() =>
        logger.warn("ai", "ai_ratelimit_settle_failed", meta),
    );
}

async function saveTitle(c: AiContext, conversationId: string, title: string) {
    c.executionCtx.waitUntil(
        withCallerRls(c, (tx) => setTitleIfEmpty(tx, c.get("userId"), conversationId, title)).catch(() => {}),
    );
    return title;
}

async function startTitle(
    c: AiContext,
    turn: { conversationId: string; text: string; hasImages: boolean; requestId: string; userHash: string },
) {
    const { title, spend } = await generateConversationTitle(c.env, turn.text, turn.hasImages, {
        requestId: turn.requestId,
        userHash: turn.userHash,
    });
    return { title: await saveTitle(c, turn.conversationId, title), spend };
}

function resetTitle(timezone: string, currentDate: string) {
    const { now, timezone: zone } = userClock(timezone, currentDate);
    return `Weekly Reset · ${formatInZone(now.toISOString(), zone, { weekday: "short", month: "short", day: "numeric" }, "en-US")}`;
}

async function fixedTitle(c: AiContext, conversationId: string, title: string) {
    return { title: await saveTitle(c, conversationId, title), spend: undefined };
}

async function replayableReads(
    c: AiContext,
    messages: ChatMessage[],
    memoryMode: ReturnType<typeof memoryStateOf>["mode"],
) {
    const cited = citedFactIds(messages);
    const usableIds =
        cited.length && memoryMode !== "off"
            ? new Set(await withCallerRls(c, (tx) => usableFactIds(tx, c.get("userId"), memoryMode, cited)))
            : new Set<string>();
    return redactMemoryReads(messages, memoryMode, usableIds);
}

function providerErrorKind(body: unknown): { upstreamCode?: string; upstreamType?: string } {
    if (typeof body !== "string") return {};
    try {
        const error = (JSON.parse(body) as { error?: { code?: unknown; type?: unknown } }).error;
        const text = (v: unknown) =>
            typeof v === "string" || typeof v === "number" ? String(v).slice(0, 64) : undefined;
        return { upstreamCode: text(error?.code), upstreamType: text(error?.type) };
    } catch {
        return {};
    }
}

function reportStreamError(
    error: unknown,
    meta: { requestId: string; userHash: string; modelId: string; imageCount: number },
): string {
    const streamError = buildStreamError(error, meta.requestId);
    const upstream = streamErrorCause(error) as { statusCode?: unknown; responseBody?: unknown };
    const level = ["AI_TIMEOUT", "AI_UPSTREAM_UNAVAILABLE", "INTERNAL_ERROR"].includes(streamError.code)
        ? "error"
        : "warn";
    logger[level]("ai", "ai_stream_error", {
        requestId: meta.requestId,
        userHash: meta.userHash,
        model: meta.modelId,
        code: streamError.code,
        images: meta.imageCount || undefined,
        upstreamStatus: upstream?.statusCode,
        ...providerErrorKind(upstream?.responseBody),
        issues: issuesFromError(error),
    });
    return streamErrorToText(streamError);
}

function withTitlePart(
    agentStream: Awaited<ReturnType<typeof createAgentUIStream>>,
    titlePromise: Promise<{ title: string }>,
    conversationId: string,
) {
    return createUIMessageStream({
        execute: async ({ writer }) => {
            writer.merge(agentStream);
            const { title } = await titlePromise;
            if (title) {
                writer.write({
                    type: CONVERSATION_TITLE_DATA_TYPE,
                    data: { conversationId, title },
                    transient: true,
                });
            }
        },
    });
}

function continuationOf(kept: boolean, edited: boolean, isRerun: boolean) {
    if (kept) return "kept_write";
    if (edited) return "edit";
    return isRerun ? "rerun" : "message";
}

async function rewindToAnchor(tx: Tx, userId: string, conversationId: string, anchorId: string | null) {
    if (anchorId === null) await deleteAllMessages(tx, userId, conversationId);
    else await truncateMessagesAfter(tx, userId, conversationId, anchorId);
}

function isFirstTurnAfter(isRerun: boolean, kept: boolean, priorCount: number) {
    if (!isRerun) return priorCount === 0;
    return priorCount <= (kept ? 2 : 1);
}

function turnStatus(isAborted: boolean, failed: boolean) {
    if (isAborted) return "aborted";
    return failed ? "failed" : "complete";
}

function calledWrite(responseMessage: unknown): boolean {
    return ((responseMessage as { parts?: Array<{ type: string }> }).parts ?? []).some(({ type }) => {
        if (!type.startsWith("tool-")) return false;
        const kind = (TOOL_CATALOG as Record<string, { kind: string } | undefined>)[type.slice(5)]?.kind;
        return kind !== "read" && kind !== "ask";
    });
}

function billedTokens(
    status: string,
    responseMessage: unknown,
    { stepTokens, started, reserved }: { stepTokens: number; started: boolean; reserved: number },
) {
    if (status === "complete") return readMeteredTokens(responseMessage) || stepTokens;
    return stepTokens + (started ? reserved : 0);
}

function tokensPerSecond(outputTokens: number | undefined, ttftMs: number | undefined, totalMs: number) {
    const streamS = ttftMs === undefined ? 0 : (totalMs - ttftMs) / 1000;
    return outputTokens && streamS > 0 ? Math.round(outputTokens / streamS) : undefined;
}

function usageFields(message: UIMessage, ttftMs: number | undefined, totalMs: number) {
    const usage = (message.metadata as { totalUsage?: LanguageModelUsage } | undefined)?.totalUsage;
    const outputTokens = usage?.outputTokens;
    return {
        inputTokens: usage?.inputTokens,
        cachedInputTokens: usage?.inputTokenDetails?.cacheReadTokens,
        cacheWriteTokens: usage?.inputTokenDetails?.cacheWriteTokens,
        outputTokens,
        reasoningTokens: usage?.outputTokenDetails?.reasoningTokens,
        tokensPerSec: tokensPerSecond(outputTokens, ttftMs, totalMs),
    };
}

export async function prepareChatTurn(c: AiContext, turn: ChatTurn) {
    const {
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
        diagnostics,
    } = turn;
    const userKey = userHash;
    const settingsReady = diagnostics.measure("zoneRecallQuery", () =>
        withCallerRls(c, (tx) => turnSettings(tx, userId, body, incomingText)),
    );
    settingsReady.catch(() => {});
    const storedHistoryReady = Promise.withResolvers<{ history: ChatMessage[]; continues: boolean }>();
    storedHistoryReady.promise.catch(() => {});
    async function prepareHistory(tx: Tx, result: StoredTurn) {
        const { conversationId, history, continues } = result;
        storedHistoryReady.resolve(result);
        const assistantMessageId = continues ? history.at(-1)!.id : generateId();
        const ordered = continues
            ? [...settleUnanswered(history.slice(0, -1)), history.at(-1)!]
            : [...settleUnanswered(history.filter((m) => m.id !== incoming!.id)), incoming!];
        const replayed = startAtUser(ordered.filter((m) => m.role !== "system"));
        const recentFrom = recentStart(replayed);
        const uiMessages = compactOldReads(
            dropForeignReasoning(dropUnsignedReasoning(replayed), modelId),
            recentFrom,
        ) as ChatMessage[];
        const imagesReady = diagnostics.measure("images", () =>
            hydrateImages(uiMessages, c.env.USER_ASSETS, userKey, recentFrom),
        );
        imagesReady.catch(() => {});
        if (turn.redis) {
            const endResume = diagnostics.beginPhase("resumeInit");
            try {
                await openStream(turn.redis, userKey, streamId, {
                    conversationId,
                    userId,
                    messageId: assistantMessageId,
                    model: modelId,
                });
            } catch {
                logger.warn("ai", "ai_redis_unavailable", { op: "openStream" });
                turn.redis = null;
            } finally {
                endResume();
            }
            if (turn.redis) await setActiveStream(tx, userId, conversationId, streamId);
        }
        return { ...result, assistantMessageId, uiMessages, recentFrom, imagesReady };
    }

    async function assertNoLiveTurn(activeStreamId?: string | null) {
        if (activeStreamId && turn.redis && (await readMeta(turn.redis, userKey, activeStreamId).catch(() => null))) {
            throw new AppError(409, "CONFLICT", "A reply is already on its way.");
        }
    }
    async function continueApproval(tx: Tx) {
        await assertNoLiveTurn(await lockActiveStream(tx, userId, body.conversationId!));
        const conversation = await getConversation(tx, userId, body.conversationId!);
        throwIfNotFound(conversation, "Conversation");
        const rows = await loadConversationMessages(tx, userId, conversation!.id, { historyWindow: true });
        const last = rows.at(-1);
        const answered = last?.role === "assistant" ? applyApprovals(rowToUIMessage(last), body.approvals!) : null;
        if (!answered) throw new AppError(409, "CONFLICT", "Nothing here is waiting for approval.");
        return prepareHistory(tx, {
            conversationId: conversation!.id,
            history: [...rows.slice(0, -1).map(rowToUIMessage), answered],
            continues: true,
            needsTitle: false,
            continuation: "approval",
        });
    }
    async function persistMessage(tx: Tx, message: ChatMessage) {
        const { id, title, activeStreamId } = await resolveOrCreateConversation(tx, userId, {
            conversationId: body.conversationId,
            model: modelId,
        });
        await assertNoLiveTurn(activeStreamId);
        if (body.editAnchorId !== undefined) await rewindToAnchor(tx, userId, id, body.editAnchorId);
        const firstRows =
            body.editAnchorId === undefined
                ? await loadConversationMessages(tx, userId, id, { historyWindow: true })
                : undefined;
        const kept = firstRows ? keepFinishedWrites(firstRows, message.id) : null;
        const isRerun = await truncateMessagesAfter(tx, userId, id, kept?.id ?? message.id);
        const priorRows =
            !isRerun && !kept && firstRows
                ? firstRows
                : await loadConversationMessages(tx, userId, id, { historyWindow: true });
        await appendUserMessage(tx, userId, id, message, { clientMessageId });
        await markSent(tx, userId, imageIds);
        const isFirstTurn = isFirstTurnAfter(isRerun, !!kept, priorRows.length);
        const history = priorRows.map((row) => (row.id === kept?.id ? kept : rowToUIMessage(row)));
        return prepareHistory(tx, {
            conversationId: id,
            history,
            continues: !!kept,
            needsTitle: isFirstTurn && !title,
            continuation: continuationOf(!!kept, body.editAnchorId !== undefined, isRerun),
        });
    }

    const historyReady = diagnostics.measure("historyPersist", () =>
        withCallerRls(c, (tx) => (incoming ? persistMessage(tx, incoming) : continueApproval(tx))),
    );

    historyReady.catch(storedHistoryReady.reject);
    const validatedHistory = Promise.all([storedHistoryReady.promise, settingsReady]).then(
        async ([result, settings]) => {
            const clock = userClock(settings.timezone, body.currentDate);
            return diagnostics.measure("contextValidation", () =>
                validateStoredContexts(result.history, memoryStateOf(settings.settings).mode, (ids) =>
                    withCallerRls(c, (tx) =>
                        loadContextFacts(tx, userId, ids, clock.today, memoryStateOf(settings.settings).mode),
                    ),
                ),
            );
        },
    );
    validatedHistory.catch(() => {});
    const reusedContext = storedHistoryReady.promise.then(async (result) => {
        if (!result.continues) return undefined;
        const history = await validatedHistory;
        return storedTurnContext([...history].reverse().find((m) => m.role === "user") ?? { role: "assistant" });
    });
    reusedContext.catch(() => {});
    let imageCount = 0;
    const agentReady = settingsReady.then(({ timezone, settings, queryText, userTexts, answeredField }) =>
        getAgentInstance(c.env, userId, {
            timezone,
            settings,
            queryText,
            userTexts,
            answeredField,
            reusedTurnContext: reusedContext,
            requestId,
            diagnostics,
            currentDate: body.currentDate,
            locale: body.locale,
            approvalMode: body.approvalMode,
            hasAttachments: () => imageCount > 0,
            surface: body.surface,
            modelId,
            nonce,
            waitUntil: (promise) => c.executionCtx.waitUntil(promise),
        }),
    );
    agentReady.catch(() => {});
    const {
        conversationId,
        continues,
        needsTitle,
        continuation,
        assistantMessageId,
        uiMessages,
        recentFrom,
        imagesReady,
    } = await historyReady;
    turn.conversationId = conversationId;
    const history = await validatedHistory;

    const titlePromise = needsTitle
        ? body.surface === "weekly_reset"
            ? settingsReady
                  .then(({ timezone }) => fixedTitle(c, conversationId, resetTitle(timezone, body.currentDate)))
                  .catch(() => ({ title: "", spend: undefined }))
            : startTitle(c, {
                  conversationId,
                  text: incomingText,
                  hasImages: imageIds.length > 0,
                  requestId,
                  userHash,
              })
        : null;

    const { messages: hydratedMessages, hydrated } = await imagesReady;
    imageCount = hydrated;
    const modelMessages = await replayableReads(
        c,
        hydratedMessages,
        memoryStateOf((await settingsReady).settings).mode,
    );

    const { agent, promptHash, turnContext } = await agentReady;
    const lastUser = [...uiMessages].reverse().find((m) => m.role === "user");
    const {
        contexts,
        current: lastUserContext,
        stored: storedLastContext,
    } = turnContexts(history, lastUser?.id, turnContext, continues);
    return {
        conversationId,
        continuation,
        assistantMessageId,
        uiMessages,
        modelMessages,
        recentFrom,
        imageCount,
        titlePromise,
        settingsReady,
        agent,
        promptHash,
        contexts,
        lastUser,
        lastUserContext,
        storedLastContext,
    };
}

export type PreparedTurn = Awaited<ReturnType<typeof prepareChatTurn>>;

type TurnResult = Parameters<NonNullable<Parameters<typeof createAgentUIStream>[0]["onEnd"]>>[0];
type TurnSpent = { spend: TurnSpend; stepTokens: number };
function logTurn(
    turn: ChatTurn,
    prepared: PreparedTurn,
    spend: TurnSpend,
    message: UIMessage,
    outcome: string,
    totalMs: number,
) {
    const { conversationId, assistantMessageId, continuation, promptHash, imageCount } = prepared;
    const { requestId, userHash, diagnostics, body, modelId } = turn;
    logger.info("ai", "ai_turn", {
        requestId,
        userHash,
        conversationId,
        replyId: assistantMessageId,
        runId: diagnostics.runId,
        continuation,
        surface: body.surface,
        promptHash,
        diagnostics: diagnostics.snapshot(),
        model: modelId,
        outcome,
        steps: message.parts.filter((p) => p.type === "step-start").length,
        toolCalls: message.parts.filter((p) => p.type.startsWith("tool-") || p.type === "dynamic-tool").length,
        images: imageCount || undefined,
        ...turn.timing,
        totalMs,
        ...usageFields(message, turn.timing.ttftMs, totalMs),
        ...spend,
    });
}

async function finalizeChatTurn(
    c: AiContext,
    turn: ChatTurn,
    prepared: PreparedTurn,
    { spend, stepTokens }: TurnSpent,
    { responseMessage, isAborted, finishReason, outcome }: TurnResult,
) {
    const { conversationId, lastUser, lastUserContext, storedLastContext, titlePromise, settingsReady } = prepared;
    const { userId, userHash, requestId, modelId, nonce, streamId, since } = turn;
    const userKey = userHash;
    const totalMs = since();
    turn.abortController.abort();
    const status = turnStatus(isAborted, outcome.status === "failed" || finishReason === "error");
    const titleSpend = (await titlePromise)?.spend;
    c.executionCtx.waitUntil(addDailySpend(c.env, (spend.costUsd ?? 0) + (titleSpend?.costUsd ?? 0)));
    try {
        const cleaned = stripNonceFromMessage(responseMessage as unknown as ChatMessage, nonce);
        await withCallerRls(c, async (tx) => {
            await saveAssistantMessage(tx, userId, conversationId, cleaned, {
                status,
                metadata: { ...cleaned.metadata, ...spend, titleSpend },
            });
            await touchConversation(tx, userId, conversationId, { model: modelId });
            if (lastUser && storedLastContext !== lastUserContext) {
                await setTurnContext(tx, userId, conversationId, lastUser.id, lastUserContext);
            }
        });
    } catch {
        logger.warn("ai", "ai_persist_failed", { requestId, userHash, conversationId });
    }
    const learns = isLearning(memoryStateOf((await settingsReady).settings).mode);
    const wrote = calledWrite(responseMessage);
    c.executionCtx.waitUntil(
        Promise.all([wrote && replanReminders(c.env, userId), learns && scheduleLearn(c.env, userId)]),
    );
    if (turn.redis) await closeActiveStream(c, turn.redis, userId, userKey, conversationId, streamId, status);
    const started = turn.timing.ttftMs !== undefined;
    const actualTokens = billedTokens(status, responseMessage, { stepTokens, started, reserved: turn.reserved });
    await settleTurn(c, turn.rlRedis, turn.admitted, userKey, turn.reserved, actualTokens, { requestId, userHash });
    logTurn(turn, prepared, spend, responseMessage, status, totalMs);
}

export async function streamChatTurn(c: AiContext, turn: ChatTurn, prepared: PreparedTurn) {
    const { conversationId, assistantMessageId, uiMessages, modelMessages, recentFrom, imageCount, titlePromise } =
        prepared;
    const { agent, promptHash, contexts } = prepared;
    const { userHash, requestId, modelId, streamId, since } = turn;
    const userKey = userHash;
    let spend: TurnSpend = {};
    let stepTokens = 0;

    if (turn.redis) {
        startAbortWatcher({
            redis: turn.redis,
            userKey,
            streamId,
            controller: turn.abortController,
            signal: turn.abortController.signal,
        });
    }

    let reportedStreamError: string | undefined;
    const agentStream = await createAgentUIStream({
        agent,
        uiMessages: withTurnContext(
            modelMessages as { id: string; role: string; parts: unknown[] }[],
            contexts,
            recentFrom,
        ),
        abortSignal: turn.abortController.signal,
        timeout: { totalMs: STREAM_TIMEOUT_MS, firstChunkMs: FIRST_CHUNK_TIMEOUT_MS },
        originalMessages: uiMessages as never,
        generateMessageId: () => assistantMessageId,
        messageMetadata: ({ part }) => {
            if (part.type === "finish-step") {
                spend = addStepSpend(spend, part);
                stepTokens += meterUsage(part.usage);
            }
            return part.type === "finish"
                ? {
                      totalUsage: "totalUsage" in part ? part.totalUsage : undefined,
                      model: modelId,
                      promptHash,
                  }
                : undefined;
        },
        onError: (error) => {
            reportedStreamError ??= reportStreamError(error, { requestId, userHash, modelId, imageCount });
            return reportedStreamError;
        },
        onEnd: (result) => finalizeChatTurn(c, turn, prepared, { spend, stepTokens }, result),
    });

    const responseStream = titlePromise ? withTitlePart(agentStream, titlePromise, conversationId) : agentStream;

    const timedStream = responseStream.pipeThrough(
        new TransformStream({
            transform(chunk, controller) {
                if (chunk.type === "reasoning-delta" || chunk.type === "text-delta") turn.timing.ttftMs ??= since();
                if (chunk.type === "text-delta") turn.timing.firstTextMs ??= since();
                controller.enqueue(chunk);
            },
        }),
    );
    return timedStream;
}
