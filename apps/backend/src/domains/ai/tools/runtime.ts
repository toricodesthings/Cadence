import { storedSettings } from "../../../platform/user-settings";
import type { LiveChange } from "@cadence/contracts/live";
import type { Env } from "../../../types/env";
import type { ApprovalMode } from "@cadence/contracts/ai";
import { getDbClient } from "../../../platform/db";
import { withRls } from "../../../platform/rls";
import { logger, hashIdentifier } from "../../../platform/log";
import { AppError } from "../../../platform/errors";
import { checkIdempotency, recordMutation, storedResult } from "../../../platform/idempotency";
import { DomainError } from "@cadence/domain/errors";
import type { ApiIssue, ErrorCode } from "@cadence/contracts/common";
import type { Tx } from "../../../types/db";
import { broadcastLive } from "../../push/reminder-clock";
import { resetNoteCollab } from "../../notes/note-collab";
import { trackTaskChanges } from "../../tasks/tasks.service";
import { fenceData, makeFenceNonce, sanitizeUntrusted } from "../safety/injection-policy";
import type { ScopedBroadcast } from "./shared-guard";

export interface AgentContext {
    timezone: string;
    currentDate: string;
    today: string;
    weekStart?: string;
    locale?: string;
    nonce?: string;
    rawNotes?: boolean;
    waitUntil?: (promise: Promise<unknown>) => void;
    userTexts?: string[];
    answeredField?: "priority" | "effort";
    approvalMode?: ApprovalMode;
    nullableOptionals?: boolean;
    seenTaskUpdatedAt?: Map<string, string>;
}

export interface ToolErrorResult {
    ok: false;
    error: string;
    tool: string;
    code: ErrorCode;
    status: number;
    isRetryable: boolean;
    issues?: ApiIssue[];
}

export const refuse = <X extends object = object>(code: ErrorCode, message: string, status = 400, extra?: X) => ({
    ok: false as const,
    error: message,
    code,
    status,
    isRetryable: false,
    ...(extra as X),
});

export const DRY_RUN_PREFIX = "dry:";

export class DryRun extends Error {
    constructor(readonly result: unknown) {
        super("dry run");
        this.name = "DryRun";
    }
}

function errorFields(error: unknown): Pick<ToolErrorResult, "code" | "status" | "isRetryable" | "issues"> {
    if (error instanceof AppError && error.statusCode < 500)
        return {
            code: error.code,
            status: error.statusCode,
            isRetryable: error.isRetryable,
            ...(error.issues && { issues: error.issues }),
        };
    if (error instanceof DomainError) return { code: error.code, status: error.status, isRetryable: false };
    return { code: "AI_TOOL_FAILED", status: 500, isRetryable: false };
}

const isKnown = (error: unknown) =>
    (error instanceof AppError && error.statusCode < 500) || error instanceof DomainError;

const canRetry = (error: unknown, attempt: number) =>
    !isKnown(error) && attempt === 1 && !(error instanceof Error && error.name === "AbortError");

const failureResult = (toolName: string, error: unknown): ToolErrorResult => ({
    ok: false,
    tool: toolName,
    ...errorFields(error),
    error: isKnown(error)
        ? `${(error as Error).message}. Nothing was changed.`
        : `The "${toolName}" tool failed twice. Tell the user it didn't work and offer to try again.`,
});

export async function safeExecute<T>(
    toolName: string,
    userId: string,
    fn: () => Promise<T>,
): Promise<T | ToolErrorResult> {
    for (let attempt = 1; ; attempt++) {
        try {
            return await fn();
        } catch (error) {
            if (error instanceof DryRun) return { ...(error.result as object), dryRun: true } as T;
            logger.warn("ai", "ai_tool_failed", {
                tool: toolName,
                userHash: await hashIdentifier(userId),
                code: error instanceof Error ? error.name : "UnknownError",
                attempt,
            });
            if (!canRetry(error, attempt)) return failureResult(toolName, error);
        }
    }
}

export async function once<T>(
    tx: Tx,
    userId: string,
    toolCallId: string,
    write: () => Promise<{ result: T; id: string }>,
): Promise<T | { deduped: true }> {
    if (await checkIdempotency(tx, userId, toolCallId)) {
        return { ...((await storedResult(tx, userId, toolCallId)) as object | undefined), deduped: true } as T & {
            deduped: true;
        };
    }
    const { result, id } = await write();
    if (toolCallId.startsWith(DRY_RUN_PREFIX)) throw new DryRun(result);
    await recordMutation(tx, userId, toolCallId, id, result);
    return result;
}

export type WriteOutcome<T> = {
    result: T;
    id: string;
    changes?: Parameters<typeof trackTaskChanges>[3];
    live?: ScopedBroadcast[];
    resetNoteTaskId?: string;
};

export function toolRunner(env: Env, userId: string, ctx?: Pick<AgentContext, "waitUntil">) {
    const track = ctx?.waitUntil ?? (() => {});
    return {
        read: <T>(name: string, fn: (tx: Tx) => Promise<T>) =>
            safeExecute(name, userId, () => withRls(getDbClient(env), userId, fn)),
        write: <T>(name: string, toolCallId: string, fn: (tx: Tx) => Promise<WriteOutcome<T>>) =>
            safeExecute(name, userId, async () => {
                const db = getDbClient(env);
                let changes: WriteOutcome<T>["changes"];
                let live: ScopedBroadcast[] | undefined;
                let resetNoteTaskId: string | undefined;
                const result = await withRls(db, userId, (tx) =>
                    once(tx, userId, toolCallId, async () => {
                        const done = await fn(tx);
                        changes = done.changes;
                        live = done.live;
                        resetNoteTaskId = done.resetNoteTaskId;
                        return done;
                    }),
                );
                if (!(result as { deduped?: boolean }).deduped) {
                    if (changes) trackTaskChanges(track, db, userId, changes);
                    if (live?.length) {
                        track(Promise.all(live.map((e) => broadcastLive(env, userId, e.audience, e.changes))));
                    }
                    if (resetNoteTaskId) track(resetNoteCollab(env, resetNoteTaskId));
                }
                return result;
            }),
    };
}

export const sharedLive = (audience: string[], changes: LiveChange[]): ScopedBroadcast[] =>
    audience.length > 1 ? [{ audience, changes }] : [];

export const pageOf = <T>(rows: T[], limit: number, offset: number) => ({
    items: rows.slice(0, limit),
    ...(rows.length > limit && { more: true, nextOffset: offset + limit }),
});

export const readUserSettings = (tx: Tx, userId: string) => storedSettings(tx, userId, "none");

export const escapeLike = (query: string) => query.replace(/[\\%_]/g, "\\$&");

export const fenceUntrusted = (ctx: Pick<AgentContext, "nonce" | "rawNotes">, kind: string, content: string) => {
    if (ctx.rawNotes) return content;
    const nonce = ctx.nonce ?? makeFenceNonce();
    return fenceData({ nonce, kind, trust: "untrusted", content: sanitizeUntrusted(content, nonce) });
};

export const MAX_LIST_LIMIT = 50;

export function clampLimit(limit: number | undefined, fallback = 20): number {
    const value = limit ?? fallback;
    if (!Number.isFinite(value)) return fallback;
    return Math.min(MAX_LIST_LIMIT, Math.max(1, Math.trunc(value)));
}
