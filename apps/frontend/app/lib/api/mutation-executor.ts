import { log } from "../log";
import type { QueryClient } from "@tanstack/react-query";
import { apiClient, authenticatedFetch } from "./client";
import { parseApiError } from "./helpers";
import type { MutationOp, WalEntry, WalRequest } from "./offline-wal";
import {
    getWalSnapshot,
    removeWalEntry,
    retryFailedEntries,
    updateWalEntry,
    walTargetIds,
    walNeededIds,
    withReplayLock,
} from "./offline-wal";
import { cancelWorkspaceQueries, invalidateWorkspaceCaches } from "./workspace-cache";
import { chunk } from "../utils";
import { ApiErrorResponse, isNetworkFailure } from "../../types/api";
import { reason } from "../utils/error-toast";

const api = apiClient.api;

function without<T extends object>(payload: T, key: string): T {
    const { [key]: _, ...rest } = payload as Record<string, unknown>;
    return rest as T;
}

type RequestBuilders = { [K in MutationOp["type"]]: (op: Extract<MutationOp, { type: K }>) => WalRequest[] };

const url = (u: URL) => u.href;

const REQUESTS: RequestBuilders = {
    create_task: (op) => [{ method: "POST", url: url(api.tasks.$url()), json: op.payload, key: op.payload.id }],
    update_task: (op) => [
        {
            method: "PATCH",
            url: url(api.tasks[":id"].$url({ param: { id: op.id } })),
            json: without(op.payload, "expectedUpdatedAt"),
        },
    ],
    delete_task: (op) => [{ method: "DELETE", url: url(api.tasks[":id"].$url({ param: { id: op.id } })) }],
    reorder_task: (op) => [
        {
            method: "PATCH",
            url: url(api.tasks[":id"].reorder.$url({ param: { id: op.id } })),
            json: op.payload,
        },
    ],
    duplicate_task: (op) => [{ method: "POST", url: url(api.tasks[":id"].duplicate.$url({ param: { id: op.id } })) }],
    batch_state: (op) => [{ method: "PATCH", url: url(api.tasks.batch.state.$url()), json: op.payload }],
    batch_reschedule: (op) => [{ method: "POST", url: url(api.tasks.batch.reschedule.$url()), json: op.payload }],
    batch_delete: (op) =>
        chunk(op.payload.taskIds, 50).map((taskIds) => ({
            method: "POST",
            url: url(api.tasks.batch.delete.$url()),
            json: { taskIds },
        })),
    create_inbox: (op) => [{ method: "POST", url: url(api.inbox.$url()), json: op.payload, key: op.payload.id }],
    update_inbox: (op) => [
        { method: "PATCH", url: url(api.inbox[":id"].$url({ param: { id: op.id } })), json: op.payload },
    ],
    delete_inbox: (op) => [{ method: "DELETE", url: url(api.inbox[":id"].$url({ param: { id: op.id } })) }],
    process_inbox_to_task: (op) => {
        const { inboxItemId, rawText, title, ...rest } = op.payload;
        return [
            {
                method: "POST",
                url: url(api.inbox[":id"].process.$url({ param: { id: inboxItemId } })),
                json: { ...rest, title: title?.trim() || rawText },
            },
        ];
    },
    create_inbox_section: (op) => [{ method: "POST", url: url(api.inbox.sections.$url()), json: op.payload }],
    update_inbox_section: (op) => [
        {
            method: "PATCH",
            url: url(api.inbox.sections[":id"].$url({ param: { id: op.id } })),
            json: op.payload,
        },
    ],
    delete_inbox_section: (op) => [
        { method: "DELETE", url: url(api.inbox.sections[":id"].$url({ param: { id: op.id } })) },
    ],
    create_habit: (op) => [{ method: "POST", url: url(api.habits.$url()), json: op.payload, key: op.payload.id }],
    update_habit: (op) => [
        {
            method: "PATCH",
            url: url(api.habits[":id"].$url({ param: { id: op.id } })),
            json: without(op.payload, "expectedUpdatedAt"),
        },
    ],
    delete_habit: (op) => [{ method: "DELETE", url: url(api.habits[":id"].$url({ param: { id: op.id } })) }],
    resolve_habit: (op) => [
        {
            method: "POST",
            url: url(api.habits[":id"].resolve.$url({ param: { id: op.id } })),
            json: op.payload,
        },
    ],
    unprocess_inbox: (op) => [{ method: "POST", url: url(api.inbox[":id"].unprocess.$url({ param: { id: op.id } })) }],
    upsert_note: (op) => {
        const { branch: _b, baseBody: _t, opId, ...json } = op.payload;
        return [
            {
                method: "PATCH",
                url: url(api.tasks[":taskId"].note.$url({ param: { taskId: op.taskId } })),
                json,
                key: opId,
            },
        ];
    },
    add_task_tag: (op) => [
        {
            method: "POST",
            url: url(api.tasks[":id"].tags.$url({ param: { id: op.id } })),
            json: { tagId: op.tagId },
        },
    ],
    remove_task_tag: (op) => [
        {
            method: "DELETE",
            url: url(api.tasks[":id"].tags[":tagId"].$url({ param: { id: op.id, tagId: op.tagId } })),
        },
    ],
    create_subtask: (op) => [
        {
            method: "POST",
            url: url(api.tasks[":taskId"].subtasks.$url({ param: { taskId: op.taskId } })),
            json: op.payload,
            key: op.payload.id,
        },
    ],
    update_subtask: (op) => [
        { method: "PATCH", url: url(api.subtasks[":id"].$url({ param: { id: op.id } })), json: op.payload },
    ],
    delete_subtask: (op) => [{ method: "DELETE", url: url(api.subtasks[":id"].$url({ param: { id: op.id } })) }],
    reorder_subtask: (op) => [
        {
            method: "PATCH",
            url: url(api.subtasks[":id"].reorder.$url({ param: { id: op.id } })),
            json: op.payload,
        },
    ],
    create_project: (op) => [{ method: "POST", url: url(api.projects.$url()), json: op.payload, key: op.payload.id }],
    update_project: (op) => [
        { method: "PATCH", url: url(api.projects[":id"].$url({ param: { id: op.id } })), json: op.payload },
    ],
    create_tag: (op) => [{ method: "POST", url: url(api.tags.$url()), json: op.payload, key: op.payload.id }],
    update_tag: (op) => [
        { method: "PATCH", url: url(api.tags[":id"].$url({ param: { id: op.id } })), json: op.payload },
    ],
    create_section: (op) => [{ method: "POST", url: url(api.sections.$url()), json: op.payload, key: op.payload.id }],
    update_section: (op) => [
        { method: "PATCH", url: url(api.sections[":id"].$url({ param: { id: op.id } })), json: op.payload },
    ],
};

export function toRequests(op: MutationOp): WalRequest[] {
    const build = REQUESTS[op.type] as ((op: MutationOp) => WalRequest[]) | undefined;
    if (!build) throw new Error(`Unknown mutation operation: ${op.type}`);
    return build(op);
}

async function send(entry: WalEntry): Promise<void> {
    const requests = toRequests(entry.op);
    for (const [index, request] of requests.entries()) {
        const res = await authenticatedFetch(request.url, {
            authenticated: true,
            method: request.method,
            headers: {
                "Idempotency-Key": index ? `${request.key ?? entry.id}:${index}` : (request.key ?? entry.id),
                "X-Queued-At": new Date(entry.createdAt).toISOString(),
                ...(request.json !== undefined && { "Content-Type": "application/json" }),
            },
            body: request.json === undefined ? undefined : JSON.stringify(request.json),
        });
        if (!res.ok) throw await parseApiError(res);
    }
}

async function reconcileQueuedNote(op: Extract<MutationOp, { type: "upsert_note" }>): Promise<"done" | "conflict"> {
    const noteUrl = api.tasks[":taskId"].note.$url({ param: { taskId: op.taskId } }).href;
    const res = await authenticatedFetch(noteUrl, { authenticated: true });
    if (!res.ok) throw await parseApiError(res);
    const current = (await res.json<{ data: { body: string; version: number } | null }>()).data;
    const { reconcileNote } = await import("../notes/note-merge");
    const outcome = reconcileNote(op.payload.baseBody, op.payload.body, current?.body ?? "");
    if (outcome.kind === "same") return "done";
    if (outcome.kind === "conflict") return "conflict";
    const save = await authenticatedFetch(noteUrl, {
        authenticated: true,
        method: "PATCH",
        headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({ body: outcome.body, expectedVersion: current?.version ?? 0 }),
    });
    if (save.status === 409) return "conflict";
    if (!save.ok) throw await parseApiError(save);
    return "done";
}

type EntryResult = "done" | "offline" | { error: string; conflict?: boolean };

function classify(err: unknown, entry: WalEntry): EntryResult {
    const aborted = err instanceof DOMException && err.name === "AbortError";
    if (aborted || isNetworkFailure(err) || (err instanceof ApiErrorResponse && err.isRetryable)) return "offline";
    const gone = err instanceof ApiErrorResponse && err.status === 404 && !entry.op.type.startsWith("create_");
    if (gone && walNeededIds(entry.op).length === 0) return "done";
    return { error: reason(err) };
}

async function replayOne(entry: WalEntry): Promise<EntryResult> {
    try {
        await send(entry);
        return "done";
    } catch (err) {
        if (!(err instanceof ApiErrorResponse && err.status === 409 && entry.op.type === "upsert_note"))
            return classify(err, entry);
        try {
            return (await reconcileQueuedNote(entry.op)) === "done"
                ? "done"
                : { error: "This note changed somewhere else. Choose which version to keep.", conflict: true };
        } catch (mergeError) {
            return classify(mergeError, entry);
        }
    }
}

function dependsOnFailed(entry: WalEntry, entries: WalEntry[]): boolean {
    const failed = entries.filter((e) => e.status === "failed");
    const blocked = new Set(failed.flatMap((e) => walTargetIds(e.op)));
    const uncreated = new Set(failed.filter((e) => e.op.type.startsWith("create_")).map((e) => walTargetIds(e.op)[0]));
    return (
        walTargetIds(entry.op).some((id) => blocked.has(id)) || walNeededIds(entry.op).some((id) => uncreated.has(id))
    );
}

type ReplayOutcome = "done" | "offline" | "idle";

export async function replayWal(queryClient: QueryClient): Promise<ReplayOutcome> {
    let outcome: ReplayOutcome = "idle";
    await withReplayLock(async () => {
        let replayed = false;
        if (getWalSnapshot().some((e) => e.status !== "failed")) await cancelWorkspaceQueries(queryClient);
        for (;;) {
            const entries = getWalSnapshot();
            const entry = entries.find((e) => e.status !== "failed");
            if (!entry) break;

            if (dependsOnFailed(entry, entries)) {
                await updateWalEntry(entry.id, {
                    status: "failed",
                    error: "It depends on an earlier change that didn't sync.",
                    conflict: false,
                });
                continue;
            }

            await updateWalEntry(entry.id, { status: "replaying" }, true);
            const result = await replayOne(entry);
            if (result === "offline") {
                await updateWalEntry(entry.id, { status: "pending" });
                outcome = "offline";
                break;
            }
            if (result === "done") {
                await removeWalEntry(entry.id);
                replayed = true;
            } else {
                await updateWalEntry(entry.id, {
                    status: "failed",
                    error: result.error,
                    conflict: result.conflict === true,
                });
            }
        }
        if (outcome !== "offline") outcome = replayed ? "done" : "idle";
        if (replayed) await invalidateWorkspaceCaches(queryClient);
    });
    return outcome;
}

export async function retryFailedChanges(queryClient: QueryClient): Promise<void> {
    await retryFailedEntries();
    await replayWal(queryClient);
}

const BACKOFF_MS = [5_000, 15_000, 60_000, 5 * 60_000];

export function startWalSync(queryClient: QueryClient): () => void {
    let timer: number | undefined;
    let attempt = 0;
    let stopped = false;

    const run = async () => {
        window.clearTimeout(timer);
        if (stopped || !navigator.onLine) return;
        const outcome = await replayWal(queryClient).catch((error: unknown) => {
            log.error("action", "Offline changes could not be replayed", error);
            return "offline" as const;
        });
        if (stopped) return;
        if (outcome === "offline") {
            timer = window.setTimeout(retry, BACKOFF_MS[Math.min(attempt++, BACKOFF_MS.length - 1)]);
        } else {
            attempt = 0;
        }
    };
    const retry = () => void run();
    const onVisible = () => document.visibilityState === "visible" && void run();
    const onWorkerMessage = (event: MessageEvent) => event.data?.type === "cadence-wal-replay" && void run();

    void run();
    window.addEventListener("online", retry);
    document.addEventListener("visibilitychange", onVisible);
    navigator.serviceWorker?.addEventListener("message", onWorkerMessage);
    replayTrigger = retry;
    return () => {
        stopped = true;
        window.clearTimeout(timer);
        window.removeEventListener("online", retry);
        document.removeEventListener("visibilitychange", onVisible);
        navigator.serviceWorker?.removeEventListener("message", onWorkerMessage);
        if (replayTrigger === retry) replayTrigger = null;
    };
}

let replayTrigger: (() => void) | null = null;

export function requestReplay(): void {
    replayTrigger?.();
}
