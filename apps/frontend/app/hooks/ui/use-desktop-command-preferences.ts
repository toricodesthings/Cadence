import { useSyncExternalStore } from "react";
import { getNativeStore, getWebStorage, IS_DESKTOP_RUNTIME } from "../../platform/runtime";
import { createPersistedStore } from "../../lib/utils/persisted-store";

interface DesktopCommandPreferences {
    quickCaptureShortcutEnabled: boolean;
    backgroundDelivery: boolean;
}

const DESKTOP_COMMAND_STORE = "cadence_desktop_preferences";
const DESKTOP_COMMAND_PREFERENCES_KEY = "command_preferences";
const DESKTOP_COMMAND_PREFERENCES_FALLBACK_KEY = "cadence:desktop-command-preferences";

const DEFAULT_DESKTOP_COMMAND_PREFERENCES: DesktopCommandPreferences = {
    quickCaptureShortcutEnabled: false,
    backgroundDelivery: false,
};

function isDesktopCommandPreferences(value: unknown): value is DesktopCommandPreferences {
    if (!value || typeof value !== "object") {
        return false;
    }

    const prefs = value as Record<string, unknown>;
    return typeof prefs.quickCaptureShortcutEnabled === "boolean";
}

async function readPreferences() {
    if (IS_DESKTOP_RUNTIME) {
        const store = await getNativeStore(DESKTOP_COMMAND_STORE).catch(() => null);
        if (store) {
            const stored = await store.get<unknown>(DESKTOP_COMMAND_PREFERENCES_KEY);
            if (isDesktopCommandPreferences(stored)) {
                return { ...DEFAULT_DESKTOP_COMMAND_PREFERENCES, ...stored };
            }
        }
    }

    const fallbackStorage = getWebStorage();
    if (!fallbackStorage) {
        return DEFAULT_DESKTOP_COMMAND_PREFERENCES;
    }

    try {
        const raw = fallbackStorage.getItem(DESKTOP_COMMAND_PREFERENCES_FALLBACK_KEY);
        if (!raw) {
            return DEFAULT_DESKTOP_COMMAND_PREFERENCES;
        }

        const parsed = JSON.parse(raw) as unknown;
        return isDesktopCommandPreferences(parsed)
            ? { ...DEFAULT_DESKTOP_COMMAND_PREFERENCES, ...parsed }
            : DEFAULT_DESKTOP_COMMAND_PREFERENCES;
    } catch {
        return DEFAULT_DESKTOP_COMMAND_PREFERENCES;
    }
}

async function persistPreferences(nextPreferences: DesktopCommandPreferences) {
    if (IS_DESKTOP_RUNTIME) {
        const store = await getNativeStore(DESKTOP_COMMAND_STORE).catch(() => null);
        if (store) {
            await store.set(DESKTOP_COMMAND_PREFERENCES_KEY, nextPreferences);
            return;
        }
    }

    getWebStorage()?.setItem(DESKTOP_COMMAND_PREFERENCES_FALLBACK_KEY, JSON.stringify(nextPreferences));
}

const preferencesStore = createPersistedStore(DEFAULT_DESKTOP_COMMAND_PREFERENCES, readPreferences);

function getServerSnapshot() {
    return DEFAULT_DESKTOP_COMMAND_PREFERENCES;
}

async function updateDesktopCommandPreferences(patch: Partial<DesktopCommandPreferences>) {
    await preferencesStore.ensureLoaded();
    const next = { ...preferencesStore.get(), ...patch };
    preferencesStore.set(next);
    await persistPreferences(next);
}

export async function setBackgroundDelivery(enabled: boolean) {
    await updateDesktopCommandPreferences({ backgroundDelivery: enabled });
    return syncLoginLaunch(enabled);
}

export async function syncLoginLaunch(enabled: boolean): Promise<boolean> {
    try {
        const autostart = await import("@tauri-apps/plugin-autostart");
        await (enabled ? autostart.enable() : autostart.disable());
        return (await autostart.isEnabled()) === enabled;
    } catch {
        return false;
    }
}

export function useDesktopCommandPreferences() {
    const preferences = useSyncExternalStore(
        preferencesStore.subscribe,
        preferencesStore.getSnapshot,
        getServerSnapshot,
    );

    return {
        preferences,
        updatePreferences: updateDesktopCommandPreferences,
    };
}
