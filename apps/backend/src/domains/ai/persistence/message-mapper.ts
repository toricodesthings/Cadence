import { TOOL_CATALOG } from "@cadence/contracts/ai-tools";
import { aiMessages } from "../../../db/schema";
import type { MessageRole, MessageStatus } from "@cadence/contracts/ai";

export type { MessageRole, MessageStatus };

export interface UIMessageLike {
    id: string;
    role: MessageRole;
    parts: unknown[];
    metadata: Record<string, unknown>;
}

export interface StoredMessage {
    id: string;
    role: MessageRole;
    parts: unknown[];
    metadata: Record<string, unknown>;
    status: MessageStatus;
    orderIndex: number;
}

export type InsertRow = typeof aiMessages.$inferInsert;

const VALID_ROLES: ReadonlySet<string> = new Set<MessageRole>(["user", "assistant", "system"]);

function coerceRole(role: string): MessageRole {
    return VALID_ROLES.has(role) ? (role as MessageRole) : "user";
}

export function applyApprovals(
    message: UIMessageLike,
    decisions: { id: string; approved: boolean; reason?: string }[],
): UIMessageLike | null {
    let matched = false;
    const parts = message.parts.map((part) => {
        const waiting = part as { state?: string; approval?: { id?: string } };
        const decision =
            waiting?.state === "approval-requested" && decisions.find((d) => d.id === waiting.approval?.id);
        if (!decision) return part;
        matched = true;
        return {
            ...waiting,
            state: "approval-responded",
            approval: {
                ...waiting.approval,
                approved: decision.approved,
                ...(decision.reason && { reason: decision.reason }),
            },
        };
    });
    return matched ? { ...message, parts } : null;
}

export const isReadTool = (partType: string) =>
    (TOOL_CATALOG as Record<string, { kind: string } | undefined>)[partType.slice("tool-".length)]?.kind === "read";

export function keepFinishedWrites(rows: StoredMessage[], anchorId: string): UIMessageLike | null {
    const at = rows.findIndex((row) => row.id === anchorId);
    const reply = rows[at + 1];
    if (at < 0 || at !== rows.length - 2 || reply?.role !== "assistant" || reply.status === "complete") return null;
    const finished = (part: unknown) => {
        const p = part as { type?: string; state?: string };
        return typeof p?.type === "string" && p.type.startsWith("tool-") && p.state === "output-available";
    };
    const parts = reply.parts.filter(
        (part, i) =>
            finished(part) || ((part as { type?: string })?.type === "step-start" && finished(reply.parts[i + 1])),
    );
    const wrote = parts.some((part) => finished(part) && !isReadTool((part as { type: string }).type));
    return wrote ? { id: reply.id, role: reply.role, parts, metadata: reply.metadata } : null;
}

const UNANSWERED = new Set(["input-available", "approval-requested", "approval-responded"]);

export function settleUnanswered<T extends { role: string; parts: unknown[] }>(messages: T[]): T[] {
    return messages.map((message) => {
        if (message.role !== "assistant") return message;
        const parts = message.parts.flatMap((part) => {
            const call = part as { type?: string; state?: string; toolCallId?: string; approval?: { id?: string } };
            if (typeof call?.type !== "string" || !call.type.startsWith("tool-")) return [part];
            if (call.state === "input-streaming") return [];
            if (!UNANSWERED.has(call.state ?? "")) return [part];
            const approval = {
                ...call.approval,
                id: call.approval?.id ?? `unanswered-${call.toolCallId}`,
                approved: false,
                reason: "Not answered",
            };
            return [{ ...call, state: "output-denied", approval }];
        });
        return { ...message, parts };
    });
}

export function rowToUIMessage(row: StoredMessage): UIMessageLike {
    return {
        id: row.id,
        role: row.role,
        parts: row.parts,
        metadata: row.metadata,
    };
}

export const isTextPart = (part: unknown): part is { type: "text"; text?: unknown; [k: string]: unknown } =>
    typeof part === "object" && part !== null && (part as { type?: unknown }).type === "text";

export const extractText = (parts: unknown[] | undefined, sep = "\n"): string =>
    (parts ?? [])
        .map((p) => (isTextPart(p) && typeof p.text === "string" ? p.text : ""))
        .filter(Boolean)
        .join(sep)
        .trim();

const asStr = (v: unknown) => (typeof v === "string" && v.length > 0 ? v : null);
const asInt = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : null);
const asCost = (v: unknown) => {
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) return v.toFixed(8);
    if (typeof v === "string" && /^\d+(\.\d+)?$/.test(v)) return v;
    return null;
};

function setIfPresent(target: Record<string, unknown>, key: string, value: unknown) {
    if (value !== null) target[key] = value;
}

function usageFromRow(row: {
    inputTokens: number | null;
    outputTokens: number | null;
    totalTokens: number | null;
    reasoningTokens: number | null;
    cachedInputTokens: number | null;
}) {
    const usage: Record<string, unknown> = {};
    setIfPresent(usage, "inputTokens", row.inputTokens);
    setIfPresent(usage, "outputTokens", row.outputTokens);
    setIfPresent(usage, "totalTokens", row.totalTokens);
    setIfPresent(usage, "reasoningTokens", row.reasoningTokens);
    setIfPresent(usage, "cachedInputTokens", row.cachedInputTokens);
    return Object.keys(usage).length > 0 ? usage : null;
}

function titleFromRow(row: {
    titleModel: string | null;
    titleServedModel: string | null;
    titleInputTokens: number | null;
    titleOutputTokens: number | null;
    titleCostUsd: string | null;
}) {
    const title: Record<string, unknown> = {};
    setIfPresent(title, "model", row.titleModel);
    setIfPresent(title, "servedModel", row.titleServedModel);
    setIfPresent(title, "inputTokens", row.titleInputTokens);
    setIfPresent(title, "outputTokens", row.titleOutputTokens);
    setIfPresent(title, "costUsd", row.titleCostUsd !== null ? Number(row.titleCostUsd) : null);
    return Object.keys(title).length > 0 ? title : null;
}

export function metadataFromMessageRow(row: {
    clientMessageId: string | null;
    turnContext: string | null;
    model: string | null;
    servedModel: string | null;
    promptHash: string | null;
    inputTokens: number | null;
    outputTokens: number | null;
    totalTokens: number | null;
    reasoningTokens: number | null;
    cachedInputTokens: number | null;
    costUsd: string | null;
    titleModel: string | null;
    titleServedModel: string | null;
    titleInputTokens: number | null;
    titleOutputTokens: number | null;
    titleCostUsd: string | null;
}): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    setIfPresent(out, "clientMessageId", row.clientMessageId);
    setIfPresent(out, "turnContext", row.turnContext);
    setIfPresent(out, "model", row.model);
    setIfPresent(out, "servedModel", row.servedModel);
    setIfPresent(out, "promptHash", row.promptHash);
    setIfPresent(out, "usage", usageFromRow(row));
    setIfPresent(out, "costUsd", row.costUsd !== null ? Number(row.costUsd) : null);
    setIfPresent(out, "title", titleFromRow(row));
    return out;
}

const asObj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

function pickField(src: Record<string, unknown>, meta: Record<string, unknown>, key: string, fallbackKey: string) {
    return src[key] !== undefined ? src[key] : meta[fallbackKey];
}

function metadataToColumns(meta: Record<string, unknown>) {
    const usage = asObj(meta.totalUsage ?? meta.usage);
    const title = asObj(meta.titleSpend ?? meta.title);
    return {
        clientMessageId: asStr(meta.clientMessageId),
        turnContext: asStr(meta.turnContext),
        model: asStr(meta.model),
        servedModel: asStr(meta.servedModel),
        promptHash: asStr(meta.promptHash),
        inputTokens: asInt(pickField(usage, meta, "inputTokens", "inputTokens")),
        outputTokens: asInt(pickField(usage, meta, "outputTokens", "outputTokens")),
        totalTokens: asInt(pickField(usage, meta, "totalTokens", "totalTokens")),
        reasoningTokens: asInt(pickField(usage, asObj(usage.outputTokenDetails), "reasoningTokens", "reasoningTokens")),
        cachedInputTokens: asInt(
            pickField(usage, asObj(usage.inputTokenDetails), "cachedInputTokens", "cacheReadTokens"),
        ),
        costUsd: asCost(meta.costUsd),
        titleModel: asStr(pickField(title, meta, "model", "titleModel")),
        titleServedModel: asStr(pickField(title, meta, "servedModel", "titleServedModel")),
        titleInputTokens: asInt(pickField(title, meta, "inputTokens", "titleInputTokens")),
        titleOutputTokens: asInt(pickField(title, meta, "outputTokens", "titleOutputTokens")),
        titleCostUsd: asCost(pickField(title, meta, "costUsd", "titleCostUsd")),
    };
}

export function uiMessageToRow(
    msg: { id: string; role: string; parts?: unknown[]; metadata?: Record<string, unknown> },
    ctx: {
        conversationId: string;
        userId: string;
        orderIndex: number;
        status: MessageStatus;
    },
): InsertRow {
    const role = coerceRole(msg.role);
    return {
        id: msg.id,
        conversationId: ctx.conversationId,
        userId: ctx.userId,
        role,
        parts: msg.parts ?? [],
        searchText: role === "user" ? extractText(msg.parts, " ") || null : null,
        ...metadataToColumns(msg.metadata ?? {}),
        status: ctx.status,
        orderIndex: ctx.orderIndex,
    };
}

export function nextOrderIndex(lastOrderIndex: number | null): number {
    return (lastOrderIndex ?? 0) + 1;
}

const SIGNED_REASONING_FORMATS: ReadonlySet<string> = new Set(["anthropic-claude-v1", "google-gemini-v1"]);

function keepReasoningDetail(detail: unknown): boolean {
    const d = detail as { type?: string; format?: string; signature?: string };
    if (d?.type !== "reasoning.text") return true;
    if (!SIGNED_REASONING_FORMATS.has(d.format ?? "anthropic-claude-v1")) return true;
    return !!d.signature;
}

function cleanMeta(meta: unknown, keep: (detail: unknown) => boolean): unknown {
    const details = (meta as { openrouter?: { reasoning_details?: unknown } } | undefined)?.openrouter
        ?.reasoning_details;
    if (!Array.isArray(details)) return meta;
    const m = meta as { openrouter: Record<string, unknown> };
    return { ...m, openrouter: { ...m.openrouter, reasoning_details: details.filter(keep) } };
}

function filterReasoning<T extends { parts: unknown[] }>(msg: T, keep: (detail: unknown) => boolean): T {
    return {
        ...msg,
        parts: msg.parts.map((part) => {
            const p = part as { providerMetadata?: unknown; callProviderMetadata?: unknown };
            if (!p || typeof p !== "object" || (!p.providerMetadata && !p.callProviderMetadata)) return part;
            return {
                ...p,
                ...(p.providerMetadata ? { providerMetadata: cleanMeta(p.providerMetadata, keep) } : {}),
                ...(p.callProviderMetadata ? { callProviderMetadata: cleanMeta(p.callProviderMetadata, keep) } : {}),
            };
        }),
    };
}

export function dropUnsignedReasoning<T extends { parts: unknown[] }>(messages: T[]): T[] {
    return messages.map((msg) => filterReasoning(msg, keepReasoningDetail));
}

export function dropForeignReasoning<T extends { parts: unknown[]; metadata?: unknown }>(
    messages: T[],
    modelId: string,
): T[] {
    return messages.map((msg) => {
        const producedBy = (msg.metadata as { model?: unknown } | undefined)?.model;
        if (typeof producedBy !== "string" || producedBy === modelId) return msg;
        return filterReasoning(msg, () => false);
    });
}

function compactReadPart(part: unknown): unknown {
    const p = part as { type?: unknown; state?: unknown; output?: unknown };
    if (typeof p?.type !== "string" || !p.type.startsWith("tool-get_") || p.state !== "output-available") return part;
    if (!p.output || typeof p.output !== "object" || Array.isArray(p.output)) return part;
    const output = Object.fromEntries(
        Object.entries(p.output).map(([key, value]) =>
            Array.isArray(value) && value.length && value.every((row) => row && typeof row === "object" && "id" in row)
                ? [key, { count: value.length, ids: value.map((row) => (row as { id: unknown }).id) }]
                : [key, value],
        ),
    );
    return { ...p, output };
}

export const COMPACT_EVERY_TURNS = 4;

export function recentStart(messages: { role: string }[]): number {
    const users = messages.flatMap((m, i) => (m.role === "user" ? [i] : []));
    const current = users.length - 1;
    if (current <= 0) return 0;
    return users[Math.floor((current - 1) / COMPACT_EVERY_TURNS) * COMPACT_EVERY_TURNS];
}

export function compactOldReads<T extends { role: string; parts: unknown[] }>(
    messages: T[],
    from = recentStart(messages),
): T[] {
    return messages.map((msg, i) =>
        msg.role !== "assistant" || i >= from ? msg : { ...msg, parts: msg.parts.map(compactReadPart) },
    );
}

export function toClientMessage(row: StoredMessage): UIMessageLike {
    const { turnContext: _, ...metadata } = row.metadata ?? {};
    return { ...rowToUIMessage(row), metadata };
}
