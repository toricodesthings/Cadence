import { invoke, isTauri } from "@tauri-apps/api/core";
import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import {
    cancel as cancelOauthServer,
    onInvalidUrl as onOauthInvalidUrl,
    onUrl as onOauthUrl,
    start as startOauthServer,
} from "@fabianlars/tauri-plugin-oauth";
import {
    isPermissionGranted,
    requestPermission,
    sendNotification as sendDesktopNotification,
} from "@tauri-apps/plugin-notification";
import { openUrl } from "@tauri-apps/plugin-opener";
import { relaunch } from "@tauri-apps/plugin-process";
import { check } from "@tauri-apps/plugin-updater";
import { load as loadStore } from "@tauri-apps/plugin-store";
import { getCurrentWindow, ProgressBarStatus } from "@tauri-apps/api/window";
import {
    API_BASE_URL,
    MISTWOOD_DESKTOP_CLIENT_ID,
    MISTWOOD_ISSUER,
    MISTWOOD_RESOURCE,
    WEB_APP_BASE_URL,
} from "../lib/env";
import { fetchDesktopUserinfo, writeDesktopAuthSession } from "../lib/desktop-auth-session";
import { jwtSubject } from "../lib/auth/session";
import { log } from "../lib/log";
import type { AvailableAppUpdate, NotificationPermissionState, PlatformNotification } from "./runtime";
import { markUpdating } from "./desktop-update-state";

const OAUTH_CALLBACK_PORTS = [61827, 61828];
const OAUTH_SCOPES = "openid profile email offline_access";
const DESKTOP_OAUTH_TIMEOUT_MS = 10 * 60_000;
const TOKEN_EXCHANGE_TIMEOUT_MS = 10_000;

async function createDesktopPkce(port: number) {
    const b64url = (bytes: Uint8Array) =>
        btoa(String.fromCharCode(...bytes))
            .replace(/\+/g, "-")
            .replace(/\//g, "_")
            .replace(/=+$/, "");
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
    const nonce = b64url(crypto.getRandomValues(new Uint8Array(24)));
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
    return { verifier, challenge: b64url(new Uint8Array(digest)), expectedState: `${port}.${nonce}` };
}

export function validateDesktopCallbackState(receivedState: string | null, expectedState: string): boolean {
    if (!receivedState || receivedState !== expectedState) return false;
    const dot = receivedState.indexOf(".");
    if (dot <= 0) return false;
    const port = Number(receivedState.slice(0, dot));
    return OAUTH_CALLBACK_PORTS.includes(port) && receivedState.length > dot + 1;
}

export function isMatchingOAuthCallback(url: URL, expectedState: string): boolean {
    return url.pathname === "/callback" && url.searchParams.get("state") === expectedState;
}

const OAUTH_CALLBACK_SUCCESS_HTML = `<!doctype html>
<html lang="en">
    <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <meta name="referrer" content="no-referrer" />
        <script>history.replaceState(null, "", location.pathname);</script>
        <title>Cadence</title>
        <style>
            :root {
                color-scheme: dark;
                font-family: Outfit, system-ui, sans-serif;
                background: #110f19;
                color: #f5efe6;
                --ease: cubic-bezier(0.16, 1, 0.3, 1);
            }

            * {
                box-sizing: border-box;
            }

            body {
                margin: 0;
                min-height: 100dvh;
                display: flex;
                align-items: center;
                justify-content: center;
                padding: 1.5rem 1rem;
                background:
                    radial-gradient(circle at top, rgba(245, 192, 111, 0.18), transparent 34%),
                    linear-gradient(180deg, #171327, #0d0a14);
            }

            main {
                position: relative;
                width: 100%;
                max-width: 32rem;
                padding: 1.5rem 1.25rem;
                border-radius: 1.75rem;
                background: rgba(23, 19, 39, 0.82);
                border: 1px solid rgba(255, 255, 255, 0.08);
                box-shadow: 0 36px 120px rgba(0, 0, 0, 0.38);
                backdrop-filter: blur(24px);
                text-align: center;
                animation: card-in 0.6s var(--ease) both;
            }

            main::after {
                content: "";
                position: absolute;
                inset: -1px;
                padding: 1px;
                border-radius: inherit;
                pointer-events: none;
                background: linear-gradient(135deg, transparent 44%, rgba(255, 247, 214, 0.08) 47%, rgba(255, 232, 168, 0.95) 50%, rgba(255, 247, 214, 0.08) 53%, transparent 56%) no-repeat;
                background-size: 300% 300%;
                mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
                animation: sheen 4.6s linear infinite;
            }

            img {
                display: block;
                width: 2.5rem;
                height: 2.5rem;
                margin: 0 auto 1rem;
                border-radius: 0.8rem;
                object-fit: cover;
                box-shadow: 0 8px 32px rgba(245, 192, 111, 0.22);
            }

            h1,
            p {
                animation: rise 0.5s var(--ease) both;
            }

            h1 {
                margin: 0;
                font-size: 1.45rem;
                font-weight: 600;
                line-height: 1.25;
                letter-spacing: -0.01em;
                text-wrap: balance;
                animation-delay: 0.14s;
            }

            p {
                margin: 0.5rem auto 0;
                max-width: 24rem;
                font-size: 0.875rem;
                line-height: 1.5rem;
                color: rgba(245, 239, 230, 0.78);
                text-wrap: pretty;
                animation-delay: 0.2s;
            }

            @keyframes card-in {
                from { opacity: 0; transform: translateY(16px) scale(0.98); }
            }

            @keyframes rise {
                from { opacity: 0; transform: translateY(10px); }
            }

            @keyframes sheen {
                0% { background-position: 100% 100%; opacity: 0.18; }
                50% { opacity: 0.9; }
                100% { background-position: 0% 0%; opacity: 0.18; }
            }

            @media (prefers-reduced-motion: reduce) {
                main,
                h1,
                p {
                    animation: none;
                }

                main::after {
                    animation: none;
                    background-position: 50% 50%;
                    opacity: 0.45;
                }
            }
        </style>
    </head>
    <body>
        <main>
            <img src="${WEB_APP_BASE_URL}/cadence-logo.svg" alt="Cadence" onerror="this.remove()" />
            <h1>Sign-in complete</h1>
            <p>Cadence received the secure callback. You can return to the desktop app.</p>
        </main>
    </body>
</html>`;

let oauthServerPort: number | null = null;
let oauthListenerReady: Promise<void> | null = null;
const oauthSubscribers = new Set<(url: URL) => void>();

function hasTauriRuntime() {
    return isTauri() && typeof window !== "undefined";
}

async function stopOauthServer() {
    if (oauthServerPort === null) {
        return;
    }

    const activePort = oauthServerPort;
    oauthServerPort = null;

    await cancelOauthServer(activePort).catch(() => {});
}

function publishOauthCallback(rawUrl: string) {
    try {
        const callbackUrl = new URL(rawUrl);

        oauthSubscribers.forEach((listener) => {
            listener(callbackUrl);
        });
    } catch {
        log.error("desktop-oauth", "Sign-in returned a link Cadence couldn't read.");
    }
}

async function ensureOauthListeners() {
    if (!hasTauriRuntime()) {
        return;
    }

    if (!oauthListenerReady) {
        oauthListenerReady = Promise.all([
            onOauthUrl((url) => {
                publishOauthCallback(url);
            }),
            onOauthInvalidUrl(() => {
                log.error("desktop-oauth", "Sign-in returned a link Cadence couldn't read.");
            }),
        ]).then(() => undefined);
    }

    await oauthListenerReady;
}

function normalizeNotificationPermission(permission: string): NotificationPermissionState {
    if (permission === "granted" || permission === "denied") {
        return permission;
    }

    return "default";
}

const restoredStores = new Set<string>();

let pendingDesktopSignIn: {
    reject: (err: Error) => void;
    cleanup: () => void;
} | null = null;

async function requestDesktopTokens(issuer: string, code: string, verifier: string, redirectUri: string) {
    const tokenRes = await desktopRuntime.platformFetch(`${issuer}/oauth2/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
            grant_type: "authorization_code",
            client_id: MISTWOOD_DESKTOP_CLIENT_ID,
            code,
            code_verifier: verifier,
            redirect_uri: redirectUri,
            resource: MISTWOOD_RESOURCE,
        }).toString(),
        signal: AbortSignal.timeout(TOKEN_EXCHANGE_TIMEOUT_MS),
    });

    const tokenBody = (await tokenRes.json().catch(() => ({}))) as {
        access_token?: string;
        refresh_token?: string;
    };
    if (!tokenRes.ok || !tokenBody.access_token) {
        throw new Error("Token exchange failed.");
    }

    return { accessToken: tokenBody.access_token, refreshToken: tokenBody.refresh_token };
}

async function saveDesktopSignIn(tokens: Awaited<ReturnType<typeof requestDesktopTokens>>): Promise<void> {
    const info = await fetchDesktopUserinfo(tokens.accessToken);
    const sub = info?.sub ?? jwtSubject(tokens.accessToken);
    if (!sub) {
        throw new Error("Missing subject in token.");
    }

    await writeDesktopAuthSession({
        jwt: tokens.accessToken,
        refreshToken: tokens.refreshToken ?? null,
        data: {
            session: { token: tokens.accessToken },
            user: {
                id: sub,
                email: info?.email ?? null,
                image: info?.picture ?? null,
            },
        },
        persistedAt: Date.now(),
    });
}

async function startDesktopMistwoodSignIn(): Promise<void> {
    if (!hasTauriRuntime()) {
        throw new Error("Desktop sign-in requires the Tauri runtime.");
    }
    if (!MISTWOOD_DESKTOP_CLIENT_ID) {
        throw new Error("Desktop sign-in is not configured.");
    }

    pendingDesktopSignIn?.cleanup();
    pendingDesktopSignIn?.reject(new Error("Sign-in restarted"));
    pendingDesktopSignIn = null;

    await ensureOauthListeners();
    await stopOauthServer();

    const port = await startOauthServer({
        ports: OAUTH_CALLBACK_PORTS,
        response: OAUTH_CALLBACK_SUCCESS_HTML,
    });
    oauthServerPort = port;

    let cleanup = () => {};
    let callbackUrl: URL;
    let verifier: string;
    let expectedState: string;
    const issuer = MISTWOOD_ISSUER.replace(/\/$/, "");
    const redirectUri = `${API_BASE_URL.replace(/\/$/, "")}/api/v1/session/desktop`;

    try {
        const pkce = await createDesktopPkce(port);
        verifier = pkce.verifier;
        expectedState = pkce.expectedState;

        const authorizeUrl = new URL(`${issuer}/oauth2/authorize`);
        authorizeUrl.searchParams.set("response_type", "code");
        authorizeUrl.searchParams.set("client_id", MISTWOOD_DESKTOP_CLIENT_ID);
        authorizeUrl.searchParams.set("redirect_uri", redirectUri);
        authorizeUrl.searchParams.set("scope", OAUTH_SCOPES);
        authorizeUrl.searchParams.set("resource", MISTWOOD_RESOURCE);
        authorizeUrl.searchParams.set("state", expectedState);
        authorizeUrl.searchParams.set("code_challenge", pkce.challenge);
        authorizeUrl.searchParams.set("code_challenge_method", "S256");

        const callbackPromise = new Promise<URL>((resolve, reject) => {
            const timeout = window.setTimeout(() => {
                cleanup();
                reject(new Error("Desktop sign-in timed out."));
            }, DESKTOP_OAUTH_TIMEOUT_MS);
            const listener = (url: URL) => {
                if (!isMatchingOAuthCallback(url, expectedState)) return;
                cleanup();
                resolve(url);
            };
            cleanup = () => {
                window.clearTimeout(timeout);
                oauthSubscribers.delete(listener);
                if (pendingDesktopSignIn?.cleanup === cleanup) pendingDesktopSignIn = null;
            };
            oauthSubscribers.add(listener);
            pendingDesktopSignIn = { reject, cleanup };
        });

        await openUrl(authorizeUrl.toString());
        callbackUrl = await callbackPromise;
    } finally {
        cleanup();
        await stopOauthServer();
    }

    const error = callbackUrl.searchParams.get("error");
    const code = callbackUrl.searchParams.get("code");
    const receivedState = callbackUrl.searchParams.get("state");

    if (error || !code || !validateDesktopCallbackState(receivedState, expectedState)) {
        throw new Error("Invalid desktop OAuth callback.");
    }

    await saveDesktopSignIn(await requestDesktopTokens(issuer, code, verifier, redirectUri));
}

export const desktopRuntime = {
    target: "desktop" as const,
    async getNotificationPermission(): Promise<NotificationPermissionState> {
        return (await isPermissionGranted()) ? "granted" : "default";
    },
    async requestNotificationPermission(): Promise<NotificationPermissionState> {
        return normalizeNotificationPermission(await requestPermission());
    },
    async sendNotification(notification: PlatformNotification): Promise<void> {
        if (!hasTauriRuntime()) throw new Error("Desktop notifications need the Cadence app.");
        if (!(await isPermissionGranted())) throw new Error("Notifications aren't allowed.");

        sendDesktopNotification({ title: notification.title, body: notification.body, icon: notification.icon });
    },
    async openExternalUrl(url: string): Promise<void> {
        if (!hasTauriRuntime()) {
            window.open(url, "_blank", "noopener,noreferrer");
            return;
        }

        await openUrl(url);
    },
    async beginMistwoodSignIn(): Promise<void> {
        await startDesktopMistwoodSignIn();
    },
    async platformFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
        if (!hasTauriRuntime()) {
            return fetch(input, init);
        }

        const request = input instanceof Request ? new Request(input, init) : new Request(input, init);

        try {
            return await tauriFetch(request);
        } catch (error) {
            const normalizedError =
                error instanceof Error ? error : new Error(typeof error === "string" ? error : JSON.stringify(error));

            log.warn("desktop-fetch", `native ${request.method} ${request.url} failed`, error);

            throw normalizedError;
        }
    },
    async checkForAppUpdate(): Promise<AvailableAppUpdate | null> {
        if (!hasTauriRuntime()) {
            return null;
        }

        const update = await check();

        if (!update) {
            return null;
        }

        return {
            currentVersion: update.currentVersion,
            version: update.version,
            date: update.date,
            body: update.body,
            install: async (onProgress) => {
                const win = getCurrentWindow();
                let total = 0;
                let received = 0;
                markUpdating(update.version);
                try {
                    await update.downloadAndInstall((event) => {
                        if (event.event === "Started") total = event.data.contentLength ?? 0;
                        else if (event.event === "Progress") received += event.data.chunkLength;
                        const progress = total ? Math.min(100, Math.round((received / total) * 100)) : undefined;
                        onProgress?.(event.event === "Finished" ? 100 : (progress ?? null));
                        void win
                            .setProgressBar(
                                progress === undefined
                                    ? { status: ProgressBarStatus.Indeterminate }
                                    : { status: ProgressBarStatus.Normal, progress },
                            )
                            .catch(() => undefined);
                    });
                } catch (error) {
                    await win.setProgressBar({ status: ProgressBarStatus.None }).catch(() => undefined);
                    markUpdating(null);
                    throw error;
                }
                await relaunch();
            },
        };
    },
    async getNativeStore(storeName: string) {
        if (!hasTauriRuntime()) {
            return null;
        }

        if (!restoredStores.has(storeName)) {
            restoredStores.add(storeName);
            await invoke("store_restore_if_corrupt", { name: storeName }).catch(() => undefined);
        }
        const store = await loadStore(`${storeName}.dat`);
        const save = async () => {
            await store.save();
            if (storeName !== "cadence_cache")
                await invoke("store_snapshot", { name: storeName }).catch(() => undefined);
        };
        return {
            get: async <T>(key: string): Promise<T | undefined> => {
                return (await store.get<T>(key)) ?? undefined;
            },
            set: async (key: string, value: unknown): Promise<void> => {
                await store.set(key, value);
                await save();
            },
            del: async (key: string): Promise<void> => {
                await store.delete(key);
                await save();
            },
        };
    },
};
