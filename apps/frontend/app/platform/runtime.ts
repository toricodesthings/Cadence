import { RUNTIME_TARGET } from "../lib/env";

export type RuntimeTarget = "web" | "desktop";
export type NotificationPermissionState = "default" | "granted" | "denied";

export interface AvailableAppUpdate {
    currentVersion: string;
    version: string;
    date?: string;
    body?: string;
    install: (onProgress?: (percent: number | null) => void) => Promise<void>;
}

export interface PlatformNotification {
    title: string;
    body?: string;
    icon?: string;
    route?: string;
    tag?: string;
}

export interface NativeStoreAdapter {
    get: <T>(key: string) => Promise<T | undefined>;
    set: (key: string, value: unknown) => Promise<void>;
    del: (key: string) => Promise<void>;
}

interface PlatformRuntime {
    target: RuntimeTarget;
    getNotificationPermission: () => Promise<NotificationPermissionState>;
    requestNotificationPermission: () => Promise<NotificationPermissionState>;
    sendNotification: (notification: PlatformNotification) => Promise<void>;
    openExternalUrl: (url: string) => Promise<void>;
    beginMistwoodSignIn: (redirectTo?: string) => Promise<void>;
    platformFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
    checkForAppUpdate: () => Promise<AvailableAppUpdate | null>;
    getNativeStore: (storeName: string) => Promise<NativeStoreAdapter | null>;
}

const loadPlatformRuntime = (() => {
    let runtimePromise: Promise<PlatformRuntime> | null = null;

    return () => {
        if (!runtimePromise) {
            runtimePromise = (
                RUNTIME_TARGET === "desktop"
                    ? import("./desktop").then((module) => module.desktopRuntime)
                    : import("./web").then((module) => module.webRuntime)
            ) as Promise<PlatformRuntime>;
        }

        return runtimePromise;
    };
})();

export const IS_DESKTOP_RUNTIME = RUNTIME_TARGET === "desktop";

export function normalizeRedirectTo(value?: string | null): string {
    if (!value?.startsWith("/")) {
        return "/";
    }

    if (value.startsWith("//")) {
        return "/";
    }

    try {
        const normalized = new URL(value, "http://cadence.local");
        if (normalized.origin !== "http://cadence.local") {
            return "/";
        }

        return `${normalized.pathname}${normalized.search}${normalized.hash}` || "/";
    } catch {
        return "/";
    }
}

export function warmPlatformRuntime(): void {
    void loadPlatformRuntime();
}

const call = <K extends keyof PlatformRuntime>(key: K) =>
    (async (...args: unknown[]) =>
        ((await loadPlatformRuntime())[key] as (...a: unknown[]) => unknown)(...args)) as PlatformRuntime[K];

export const getNotificationPermission = call("getNotificationPermission");
export const requestNotificationPermission = call("requestNotificationPermission");
export const sendPlatformNotification = call("sendNotification");
export const beginMistwoodSignIn = call("beginMistwoodSignIn");
export const openExternalUrl = call("openExternalUrl");
export const platformFetch = call("platformFetch");
export const checkForAppUpdate = call("checkForAppUpdate");
export const getNativeStore = call("getNativeStore");

export function hasDesktopWindow(): boolean {
    return IS_DESKTOP_RUNTIME && typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function getDesktopStore(storeName: string): Promise<NativeStoreAdapter | null> {
    if (!hasDesktopWindow()) return null;
    return getNativeStore(storeName).catch(() => null);
}

export function getWebStorage(): Storage | null {
    return typeof window !== "undefined" && typeof window.localStorage !== "undefined" ? window.localStorage : null;
}
