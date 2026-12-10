import {
    clearDesktopSecureSecret,
    readDesktopSecureSecret,
    writeDesktopSecureSecret,
} from "../platform/desktop-keyring";
import { getDesktopStore, getWebStorage, hasDesktopWindow, platformFetch } from "../platform/runtime";
import { jwtExpiry, jwtSubject, withAuthRefreshLock } from "./auth/session";
import { API_BASE_URL, MISTWOOD_DESKTOP_CLIENT_ID, MISTWOOD_ISSUER, MISTWOOD_RESOURCE } from "./env";
import { networkError } from "../types/api";
import { log } from "./log";

const DESKTOP_AUTH_STORE_NAME = "cadence_auth";
const DESKTOP_AUTH_STORAGE_KEY = "desktop_oauth_session";
const DESKTOP_AUTH_JWT_SECRET_KEY = "desktop_oauth_jwt";
const DESKTOP_AUTH_REFRESH_SECRET_KEY = "desktop_oauth_refresh";
const DESKTOP_AUTH_EVENT = "cadence:desktop-auth-session-changed";
const DESKTOP_REFRESH_MARGIN_MS = 120_000;
const DESKTOP_TOKEN_TIMEOUT_MS = 10_000;
const DESKTOP_AUX_TIMEOUT_MS = 5_000;

export interface DesktopAuthSessionData {
    session: {
        id?: string;
        token?: string;
        [key: string]: unknown;
    };
    user: {
        id: string;
        email?: string | null;
        name?: string | null;
        image?: string | null;
        [key: string]: unknown;
    };
}

export interface StoredDesktopAuthSession {
    jwt?: string | null;
    refreshToken?: string | null;
    data: DesktopAuthSessionData;
    persistedAt: number;
}

let memoryCache: StoredDesktopAuthSession | null | undefined;

function isDesktopAuthSessionData(value: unknown): value is DesktopAuthSessionData {
    if (!value || typeof value !== "object") {
        return false;
    }

    const data = value as Record<string, unknown>;
    const user = data.user as Record<string, unknown> | undefined;
    const session = data.session as Record<string, unknown> | undefined;

    return Boolean(user && session && typeof user.id === "string" && user.id.length > 0);
}

function isStoredDesktopAuthSession(value: unknown): value is StoredDesktopAuthSession {
    if (!value || typeof value !== "object") {
        return false;
    }

    const session = value as Record<string, unknown>;
    return (
        (session.jwt == null || (typeof session.jwt === "string" && session.jwt.length > 0)) &&
        (session.refreshToken == null ||
            (typeof session.refreshToken === "string" && session.refreshToken.length > 0)) &&
        typeof session.persistedAt === "number" &&
        isDesktopAuthSessionData(session.data)
    );
}

function parseStoredSession(raw: string | null | undefined): StoredDesktopAuthSession | null {
    if (!raw) return null;
    try {
        const parsed = JSON.parse(raw) as unknown;
        return isStoredDesktopAuthSession(parsed) ? parsed : null;
    } catch {
        return null;
    }
}

function emitDesktopAuthSessionChange(session: StoredDesktopAuthSession | null) {
    if (typeof window === "undefined") {
        return;
    }

    window.dispatchEvent(
        new CustomEvent<StoredDesktopAuthSession | null>(DESKTOP_AUTH_EVENT, {
            detail: session,
        }),
    );
}

export async function readDesktopAuthSession(): Promise<StoredDesktopAuthSession | null> {
    if (memoryCache !== undefined) {
        return memoryCache;
    }

    const adapter = await getDesktopStore(DESKTOP_AUTH_STORE_NAME);
    if (adapter) {
        const stored = await adapter.get<unknown>(DESKTOP_AUTH_STORAGE_KEY);
        if (!stored || typeof stored !== "object") {
            memoryCache = null;
            return memoryCache;
        }

        const [jwt, refreshToken] = await Promise.all([
            readDesktopSecureSecret(DESKTOP_AUTH_JWT_SECRET_KEY),
            readDesktopSecureSecret(DESKTOP_AUTH_REFRESH_SECRET_KEY),
        ]);
        if (!jwt && !refreshToken) {
            log.error("desktop-auth", "Your saved desktop sign-in was incomplete, so you were signed out.");
            await adapter.del(DESKTOP_AUTH_STORAGE_KEY).catch(() => undefined);
            memoryCache = null;
            return memoryCache;
        }

        const data = (stored as { data?: DesktopAuthSessionData }).data;
        const hydrated = {
            ...stored,
            jwt: jwt ?? null,
            refreshToken: refreshToken ?? null,
            data: data && { ...data, session: { ...data.session, token: jwt ?? undefined } },
        };
        memoryCache = isStoredDesktopAuthSession(hydrated) ? hydrated : null;
        return memoryCache;
    }

    try {
        memoryCache = parseStoredSession(getWebStorage()?.getItem(DESKTOP_AUTH_STORAGE_KEY));
    } catch {
        memoryCache = null;
    }
    return memoryCache;
}

export async function writeDesktopAuthSession(session: StoredDesktopAuthSession): Promise<void> {
    memoryCache = session;

    const adapter = await getDesktopStore(DESKTOP_AUTH_STORE_NAME);
    if (adapter) {
        try {
            if (session.jwt) {
                const storedJwt = await writeDesktopSecureSecret(DESKTOP_AUTH_JWT_SECRET_KEY, session.jwt);
                if (!storedJwt) {
                    throw new Error("Secure desktop credential storage is unavailable.");
                }
            } else {
                await clearDesktopSecureSecret(DESKTOP_AUTH_JWT_SECRET_KEY);
            }

            if (session.refreshToken) {
                const storedRefresh = await writeDesktopSecureSecret(
                    DESKTOP_AUTH_REFRESH_SECRET_KEY,
                    session.refreshToken,
                );
                if (!storedRefresh) {
                    throw new Error("Secure desktop credential storage is unavailable.");
                }
            } else {
                await clearDesktopSecureSecret(DESKTOP_AUTH_REFRESH_SECRET_KEY);
            }

            await adapter.set(DESKTOP_AUTH_STORAGE_KEY, {
                data: { ...session.data, session: { ...session.data.session, token: undefined } },
                persistedAt: session.persistedAt,
            });
            emitDesktopAuthSessionChange(session);
            return;
        } catch {
            await adapter.del(DESKTOP_AUTH_STORAGE_KEY).catch(() => undefined);
            await clearDesktopSecureSecret(DESKTOP_AUTH_JWT_SECRET_KEY);
            await clearDesktopSecureSecret(DESKTOP_AUTH_REFRESH_SECRET_KEY);
            memoryCache = null;
            log.error("desktop-auth", "Couldn't save your desktop sign-in securely.");
            throw new Error("Cadence could not persist the desktop auth session securely.");
        }
    }

    if (hasDesktopWindow()) {
        memoryCache = null;
        log.error("desktop-auth", "Couldn't save your desktop sign-in securely.");
        throw new Error("Cadence could not persist the desktop auth session securely.");
    }

    getWebStorage()?.setItem(DESKTOP_AUTH_STORAGE_KEY, JSON.stringify(session));
    emitDesktopAuthSessionChange(session);
}

export async function clearDesktopAuthSession(): Promise<void> {
    memoryCache = null;

    const adapter = await getDesktopStore(DESKTOP_AUTH_STORE_NAME);
    if (adapter) {
        await adapter.del(DESKTOP_AUTH_STORAGE_KEY);
        await clearDesktopSecureSecret(DESKTOP_AUTH_JWT_SECRET_KEY);
        await clearDesktopSecureSecret(DESKTOP_AUTH_REFRESH_SECRET_KEY);
        emitDesktopAuthSessionChange(null);
        return;
    }

    getWebStorage()?.removeItem(DESKTOP_AUTH_STORAGE_KEY);

    emitDesktopAuthSessionChange(null);
}

export async function fetchDesktopUserinfo(
    accessToken: string,
): Promise<{ sub?: string; email?: string | null; picture?: string | null } | null> {
    const issuer = MISTWOOD_ISSUER.replace(/\/$/, "");
    try {
        const res = await platformFetch(`${issuer}/oauth2/userinfo`, {
            method: "GET",
            headers: { Authorization: `Bearer ${accessToken}` },
            signal: AbortSignal.timeout(DESKTOP_AUX_TIMEOUT_MS),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as Record<string, unknown>;
        return {
            sub: typeof data.sub === "string" ? data.sub : undefined,
            email: typeof data.email === "string" ? data.email : null,
            picture: typeof data.picture === "string" ? data.picture : null,
        };
    } catch {
        return null;
    }
}

export async function refreshDesktopAuthSession(): Promise<StoredDesktopAuthSession | null> {
    return withAuthRefreshLock(async () => {
        memoryCache = undefined;
        const stored = await readDesktopAuthSession();
        if (!stored) return null;

        if (stored.jwt && jwtExpiry(stored.jwt) > Date.now() + DESKTOP_REFRESH_MARGIN_MS) {
            return stored;
        }

        if (!stored.refreshToken || !MISTWOOD_DESKTOP_CLIENT_ID) {
            if (stored.jwt && jwtExpiry(stored.jwt) > Date.now()) {
                return stored;
            }
            return null;
        }

        if (!stored.jwt) {
            await revokeRefreshTokenValue(stored.refreshToken);
            await clearDesktopAuthSession().catch(() => undefined);
            return null;
        }

        let checkRes: Response;
        try {
            checkRes = await platformFetch(`${API_BASE_URL.replace(/\/$/, "")}/api/v1/session/check`, {
                method: "POST",
                headers: { Authorization: `Bearer ${stored.jwt}` },
                signal: AbortSignal.timeout(DESKTOP_TOKEN_TIMEOUT_MS),
            });
        } catch {
            throw networkError();
        }
        if (checkRes.status === 401) {
            await revokeRefreshTokenValue(stored.refreshToken);
            await clearDesktopAuthSession().catch(() => undefined);
            return null;
        }
        if (!checkRes.ok) {
            throw networkError();
        }

        const issuer = MISTWOOD_ISSUER.replace(/\/$/, "");
        let res: Response;
        try {
            res = await platformFetch(`${issuer}/oauth2/token`, {
                method: "POST",
                headers: { "Content-Type": "application/x-www-form-urlencoded" },
                body: new URLSearchParams({
                    grant_type: "refresh_token",
                    client_id: MISTWOOD_DESKTOP_CLIENT_ID,
                    refresh_token: stored.refreshToken,
                    resource: MISTWOOD_RESOURCE,
                }).toString(),
                signal: AbortSignal.timeout(DESKTOP_TOKEN_TIMEOUT_MS),
            });
        } catch {
            throw networkError();
        }

        if (res.status >= 500 || res.status === 429) {
            throw networkError();
        }

        const body = (await res.json().catch(() => ({}))) as {
            access_token?: string;
            refresh_token?: string;
            error?: string;
        };

        if (!res.ok || !body.access_token) {
            if (body.error === "invalid_grant" || res.status === 400 || res.status === 401) {
                await clearDesktopAuthSession().catch(() => undefined);
                return null;
            }
            throw networkError();
        }

        const info = await fetchDesktopUserinfo(body.access_token);
        const sub = info?.sub ?? jwtSubject(body.access_token) ?? stored.data.user.id;
        const next: StoredDesktopAuthSession = {
            jwt: body.access_token,
            refreshToken: body.refresh_token ?? stored.refreshToken,
            data: {
                session: { token: body.access_token },
                user: {
                    id: sub,
                    email: info?.email ?? stored.data.user.email ?? null,
                    image: info?.picture ?? stored.data.user.image ?? null,
                },
            },
            persistedAt: Date.now(),
        };

        await writeDesktopAuthSession(next);
        return next;
    });
}

async function revokeRefreshTokenValue(refreshToken: string): Promise<void> {
    if (!MISTWOOD_DESKTOP_CLIENT_ID) return;
    const issuer = MISTWOOD_ISSUER.replace(/\/$/, "");
    try {
        await platformFetch(`${issuer}/oauth2/revoke`, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
                client_id: MISTWOOD_DESKTOP_CLIENT_ID,
                token: refreshToken,
                token_type_hint: "refresh_token",
            }).toString(),
            signal: AbortSignal.timeout(DESKTOP_AUX_TIMEOUT_MS),
        });
    } catch {}
}

export async function revokeDesktopRefreshToken(): Promise<void> {
    const stored = await readDesktopAuthSession().catch(() => null);
    if (!stored?.refreshToken) return;
    await revokeRefreshTokenValue(stored.refreshToken);
}

export function subscribeDesktopAuthSession(listener: (session: StoredDesktopAuthSession | null) => void) {
    if (typeof window === "undefined") {
        return () => {};
    }

    const handleCustomEvent = (event: Event) => {
        listener((event as CustomEvent<StoredDesktopAuthSession | null>).detail ?? null);
    };

    const handleStorageEvent = (event: StorageEvent) => {
        if (event.key === DESKTOP_AUTH_STORAGE_KEY) listener(parseStoredSession(event.newValue));
    };

    window.addEventListener(DESKTOP_AUTH_EVENT, handleCustomEvent as EventListener);
    window.addEventListener("storage", handleStorageEvent);

    return () => {
        window.removeEventListener(DESKTOP_AUTH_EVENT, handleCustomEvent as EventListener);
        window.removeEventListener("storage", handleStorageEvent);
    };
}
