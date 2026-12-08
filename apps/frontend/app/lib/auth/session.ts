import { networkError } from "../../types/api";
import { API_BASE_URL } from "../env";
import { log } from "../log";
import { REQUEST_TIMEOUT_MS } from "../api/request-deadline";

export interface AuthSessionUser {
    id: string;
    email?: string | null;
    name?: string | null;
    image?: string | null;
}

export interface AuthSessionData {
    user: AuthSessionUser;
    session: {
        token?: string;
    };
}

export const AUTH_REFRESH_LOCK = "cadence-auth-refresh";

export const SIGN_IN_ATTEMPT_KEY = "cadence-sign-in-at";
export const SIGN_IN_RETRY_MS = 60_000;

export function markSignInAttempt(now = Date.now()): void {
    try {
        sessionStorage.setItem(SIGN_IN_ATTEMPT_KEY, String(now));
    } catch {}
}

export function clearSignInAttempt(): void {
    try {
        sessionStorage.removeItem(SIGN_IN_ATTEMPT_KEY);
    } catch {}
}

// A sign-in that came back without a session; sending the person straight back to Mistwood would loop.
export function signInJustBounced(now = Date.now()): boolean {
    try {
        const at = Number(sessionStorage.getItem(SIGN_IN_ATTEMPT_KEY));
        return at > 0 && now - at < SIGN_IN_RETRY_MS;
    } catch {
        return false;
    }
}

export async function withAuthRefreshLock<T>(fn: () => Promise<T>): Promise<T> {
    if (typeof navigator !== "undefined" && typeof navigator.locks?.request === "function") {
        return navigator.locks.request(AUTH_REFRESH_LOCK, fn);
    }
    return fn();
}

export async function fetchWebSession(): Promise<AuthSessionData | null> {
    return withAuthRefreshLock(async () => {
        // oxlint-disable-next-line eslint/no-restricted-globals -- session token endpoint
        const response = await fetch(`${API_BASE_URL}/api/v1/session/token`, {
            method: "POST",
            credentials: "include",
            cache: "no-store",
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        }).catch(() => null);

        if (!response || response.status >= 500 || response.headers.get("content-type")?.includes("text/html")) {
            log.warn("api-auth", `/session/token request failed (${response?.status ?? "network"})`);
            throw networkError();
        }
        if (response.status === 429) throw networkError();
        if (!response.ok) {
            log.warn("api-auth", `/session/token request failed (${response.status})`);
            if (response.status !== 401 && response.status !== 403) throw networkError();
            return null;
        }

        const payload = (await response.json().catch(() => null)) as {
            data?: { token?: unknown; user?: { sub?: unknown; email?: unknown; picture?: unknown } };
            token?: unknown;
            user?: { sub?: unknown; email?: unknown; picture?: unknown };
        } | null;

        const data = payload?.data ?? payload;
        const token = data?.token;
        if (typeof token !== "string" || jwtExpiry(token) <= Date.now()) {
            return null;
        }
        const sub = typeof data?.user?.sub === "string" && data.user.sub ? data.user.sub : jwtSubject(token);
        if (!sub) return null;

        return {
            user: {
                id: sub,
                email: typeof data?.user?.email === "string" ? data.user.email : null,
                image: typeof data?.user?.picture === "string" ? data.user.picture : null,
            },
            session: { token },
        };
    });
}

export async function signOutWebSession(): Promise<void> {
    // oxlint-disable-next-line eslint/no-restricted-globals -- session sign-out endpoint
    await fetch(`${API_BASE_URL}/api/v1/session/sign-out`, {
        method: "POST",
        credentials: "include",
        cache: "no-store",
    });
}

export type SessionRevokeReason = "disconnected" | "signed_out" | "deleted";

const expiryListeners = new Set<() => void>();
export function subscribeSessionExpiry(listener: () => void) {
    expiryListeners.add(listener);
    return () => {
        expiryListeners.delete(listener);
    };
}
export function publishSessionExpiry() {
    expiryListeners.forEach((listener) => listener());
}

const revokeListeners = new Set<(reason: SessionRevokeReason) => void>();
export function subscribeSessionRevoked(listener: (reason: SessionRevokeReason) => void) {
    revokeListeners.add(listener);
    return () => {
        revokeListeners.delete(listener);
    };
}
export function publishSessionRevoked(reason: SessionRevokeReason) {
    revokeListeners.forEach((listener) => listener(reason));
}

export function jwtSubject(token: unknown): string | null {
    if (typeof token !== "string" || token.split(".").length !== 3) return null;
    try {
        const payload = JSON.parse(atob(token.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/")));
        return typeof payload.sub === "string" && payload.sub ? payload.sub : null;
    } catch {
        return null;
    }
}

export function jwtExpiry(token: unknown, userId?: string): number {
    if (typeof token !== "string" || token.split(".").length !== 3) return 0;
    try {
        const payload = JSON.parse(atob(token.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/")));
        if (userId !== undefined && payload.sub !== userId) return 0;
        return typeof payload.exp === "number" && Number.isFinite(payload.exp) ? payload.exp * 1000 - 5_000 : 0;
    } catch {
        return 0;
    }
}
