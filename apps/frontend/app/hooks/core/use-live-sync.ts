import type { LiveChange } from "@cadence/contracts/live";
import { LIVE_PROTOCOL, WS_CLOSE } from "@cadence/contracts/constants";
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuthState } from "../auth/use-auth-state";
import { API_BASE_URL } from "../../lib/env";
import { dropAuthJwt, getAuthJwt, isSessionHeld, PAGE_ORIGIN } from "../../lib/api/client";
import { publishSessionRevoked, type SessionRevokeReason } from "../../lib/auth/session";
import { getWalSnapshot, subscribeWal } from "../../lib/api/offline-wal";
import { WAKE_EVENT } from "./use-wake-refresh";
import { reconcileTaskInCaches, removeTaskFromCaches } from "../../lib/api/cache-sync";
import { warmLater } from "../../components/shared/lazy-named";
import { queryKeys } from "../../lib/api/query-keys";

const LIVE_ROOTS = new Set([
    "tasks",
    "projects",
    "inbox",
    "tags",
    "personal-events",
    "habits",
    "sections",
    "subtasks",
    "notes",
    "settings",
]);
const PING_MS = 45_000;
const PONG_WAIT_MS = 10_000;
const DEBOUNCE_MS = 1_000;
const MAX_WAIT_MS = 5_000;
const BACKOFF_CAP_MS = 30 * 60_000;
const STABLE_MS = 60_000;

type LiveSchemas = typeof import("@cadence/contracts/live");

const liveUrl = () => `${API_BASE_URL.replace(/^http/, "ws")}/api/v1/live`;
const isLive = (q: { queryKey: readonly unknown[] }) => LIVE_ROOTS.has(String(q.queryKey[0]));
const isListRead = (q: { queryKey: readonly unknown[] }) =>
    ["projects", "sections", "tasks", "subtasks", "notes"].includes(String(q.queryKey[0]));

function revocationFor(code: number, reason: string): SessionRevokeReason | null {
    if (code === WS_CLOSE.accountGone) return "deleted";
    if (code !== WS_CLOSE.sessionRevoked) return null;
    return reason === "disconnected" ? "disconnected" : "signed_out";
}

function parseFrame(data: unknown): unknown {
    try {
        return JSON.parse(String(data)) ?? undefined;
    } catch {
        return undefined;
    }
}

const isObject = (raw: unknown): raw is Record<string, unknown> => typeof raw === "object" && raw !== null;
const REVOKE_REASONS: Record<SessionRevokeReason, true> = { signed_out: true, disconnected: true, deleted: true };
const isReason = (reason: unknown): reason is SessionRevokeReason => Object.hasOwn(REVOKE_REASONS, String(reason));

function revocationIn(raw: unknown): SessionRevokeReason | null {
    if (!isObject(raw) || raw.type !== "session_revoked") return null;
    return isReason(raw.reason) ? raw.reason : "signed_out";
}

let schemas: LiveSchemas | undefined;
const loadSchemas = async () => (schemas = await import("@cadence/contracts/live"));
warmLater(loadSchemas);

function changesIn(raw: unknown) {
    const parsed = schemas?.liveMessageSchema.safeParse(raw);
    return parsed?.success ? parsed.data.changes : undefined;
}

function readInOrder(handle: (raw: unknown) => void) {
    let held: unknown[] | undefined;
    return (raw: unknown) => {
        if (held) {
            held.push(raw);
            return;
        }
        if (schemas || !isObject(raw) || !("changes" in raw)) return handle(raw);
        const waiting = (held = [raw]);
        void loadSchemas()
            .catch(() => undefined)
            .then(() => {
                held = undefined;
                waiting.forEach(handle);
            });
    };
}

export function useLiveSync() {
    const queryClient = useQueryClient();
    const { authReady, isAuthenticated, session } = useAuthState();
    const userId = session?.user.id;
    const enabled = authReady && isAuthenticated && Boolean(userId);

    useEffect(() => {
        if (!enabled) return;
        let disposed = false;
        let gone = false;
        let paused = false;
        let connecting = false;
        let socket: WebSocket | null = null;
        let lastV: number | null = null;
        let ticket: string | null = null;
        let pending = false;
        let attempt = 0;
        let authRetried = false;
        let openedAt = 0;
        let notBefore = 0;
        let retryTimer: number | undefined;
        let pingTimer: number | undefined;
        let pongTimer: number | undefined;
        let debounceTimer: number | undefined;
        let maxTimer: number | undefined;

        const writing = () =>
            queryClient.isMutating() > 0 || getWalSnapshot().some((entry) => entry.status !== "failed");
        const apply = (changes: LiveChange[]) => {
            for (const change of changes) {
                if (change.type === "task") reconcileTaskInCaches(queryClient, change.task);
                else if (change.type === "task.gone") removeTaskFromCaches(queryClient, change.id);
                else if (change.type === "event")
                    void queryClient.invalidateQueries({
                        queryKey: queryKeys.personalEvents.all,
                        refetchType: "active",
                    });
                else if (change.type === "routine")
                    void queryClient.invalidateQueries({
                        queryKey: queryKeys.habits.all,
                        refetchType: "active",
                    });
                else void queryClient.invalidateQueries({ predicate: isListRead, refetchType: "active" });
            }
        };
        const flush = () => {
            if (!pending) return;
            if (writing()) return;
            window.clearTimeout(debounceTimer);
            window.clearTimeout(maxTimer);
            debounceTimer = maxTimer = undefined;
            pending = false;
            void queryClient.invalidateQueries({ predicate: isLive, refetchType: "active" }, { cancelRefetch: false });
        };
        const markPending = () => {
            pending = true;
            window.clearTimeout(debounceTimer);
            debounceTimer = window.setTimeout(flush, DEBOUNCE_MS);
            maxTimer ??= window.setTimeout(flush, MAX_WAIT_MS);
        };
        const unsubscribeMutations = queryClient.getMutationCache().subscribe(flush);
        const unsubscribeWal = subscribeWal(flush);

        const stopTimers = () => {
            window.clearInterval(pingTimer);
            window.clearTimeout(pongTimer);
            pingTimer = pongTimer = undefined;
        };
        const schedule = (minimumMs = 0) => {
            window.clearTimeout(retryTimer);
            if (disposed || gone || paused) return;
            const backoff = Math.min(1000 * 2 ** attempt++, BACKOFF_CAP_MS) * (0.8 + Math.random() * 0.4);
            if (minimumMs) notBefore = Date.now() + minimumMs;
            retryTimer = window.setTimeout(() => void connect(), Math.max(backoff, minimumMs));
        };
        const refreshAuth = (sentToken: string) => {
            if (sentToken === ticket) {
                ticket = null;
                void connect();
                return;
            }
            dropAuthJwt(sentToken);
            getAuthJwt().then(
                (fresh) => {
                    if (disposed || socket || connecting) return;
                    if (fresh && fresh !== sentToken && !authRetried) {
                        authRetried = true;
                        void connect();
                    } else paused = true;
                },
                () => schedule(),
            );
        };
        const closed = (ws: WebSocket, code: number, sentToken: string, reason = "") => {
            if (socket !== ws) return;
            socket = null;
            stopTimers();
            if (disposed) return;
            if (Date.now() - openedAt >= STABLE_MS && openedAt) attempt = 0;
            openedAt = 0;
            const revoked = revocationFor(code, reason);
            if (revoked) {
                gone = true;
                publishSessionRevoked(revoked);
                return;
            }
            if (code === WS_CLOSE.badToken) return refreshAuth(sentToken);
            schedule(code === WS_CLOSE.rateLimited ? 60_000 : 0);
        };
        const ping = (ws: WebSocket) => {
            if (ws.readyState !== WebSocket.OPEN) return;
            ws.send("ping");
            window.clearTimeout(pongTimer);
            pongTimer = window.setTimeout(() => {
                try {
                    ws.close();
                } catch {}
                closed(ws, 1006, "");
            }, PONG_WAIT_MS);
        };
        const inSequence = (v: number, first: boolean) => !first && lastV !== null && v === lastV + 1 && !writing();
        const failedReads = () =>
            queryClient
                .getQueryCache()
                .findAll({ type: "active", predicate: isLive })
                .some((q) => q.state.status === "error");
        const receive = (v: number, raw: unknown, first: boolean) => {
            const changes = changesIn(raw);
            authRetried = false;
            const missed = first && failedReads();
            if (changes?.length && inSequence(v, first)) apply(changes);
            else if ((lastV !== null && v !== lastV) || missed) markPending();
            lastV = v;
        };
        const connectBlocked = () => disposed || gone || Boolean(socket) || connecting || !navigator.onLine;
        async function connect() {
            if (connectBlocked()) return;
            if (isSessionHeld()) return schedule();
            connecting = true;
            try {
                const token = ticket ?? (await getAuthJwt());
                if (disposed || socket) return;
                if (!token) return schedule();
                const ws = new WebSocket(liveUrl(), [LIVE_PROTOCOL, token, PAGE_ORIGIN]);
                let first = true;
                socket = ws;
                ws.onopen = () => {
                    openedAt = Date.now();
                    pingTimer = window.setInterval(() => ping(ws), PING_MS);
                };
                ws.onmessage = (event) => {
                    if (disposed || socket !== ws) return;
                    if (event.data === "pong") {
                        window.clearTimeout(pongTimer);
                        return;
                    }
                    const raw = parseFrame(event.data);
                    if (raw === undefined) return;
                    const revoked = revocationIn(raw);
                    if (revoked) {
                        gone = true;
                        publishSessionRevoked(revoked);
                        try {
                            ws.close(1000);
                        } catch {}
                        return;
                    }
                    read(raw);
                };
                const read = readInOrder((raw) => {
                    if (disposed || socket !== ws) return;
                    const message = raw as { v?: unknown; ticket?: unknown };
                    if (typeof message.ticket === "string") ticket = message.ticket;
                    const { v } = message;
                    if (typeof v !== "number") return;
                    const wasFirst = first;
                    first = false;
                    receive(v, raw, wasFirst);
                });
                ws.onclose = (event) => closed(ws, event.code, token, event.reason);
            } catch {
                schedule();
            } finally {
                connecting = false;
            }
        }

        const wake = () => {
            if (disposed || gone) return;
            paused = false;
            if (socket) return ping(socket);
            if (Date.now() < notBefore) return;
            window.clearTimeout(retryTimer);
            void connect();
        };
        const onVisible = () => {
            if (document.visibilityState === "visible") wake();
        };
        window.addEventListener("online", wake);
        window.addEventListener(WAKE_EVENT, wake);
        document.addEventListener("visibilitychange", onVisible);
        void connect();

        return () => {
            disposed = true;
            window.removeEventListener("online", wake);
            window.removeEventListener(WAKE_EVENT, wake);
            document.removeEventListener("visibilitychange", onVisible);
            unsubscribeMutations();
            unsubscribeWal();
            stopTimers();
            for (const timer of [retryTimer, debounceTimer, maxTimer]) window.clearTimeout(timer);
            const ws = socket;
            socket = null;
            try {
                ws?.close(1000);
            } catch {}
        };
    }, [enabled, userId, queryClient]);
}
