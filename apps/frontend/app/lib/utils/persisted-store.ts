import { createExternalStore } from "./external-store";

export function createPersistedStore<T>(initial: T, read: () => Promise<T>) {
    const store = createExternalStore<T>(initial);
    let loaded = false;
    let loading: Promise<void> | null = null;

    const ensureLoaded = async () => {
        if (loaded) return;
        loading ??= (async () => {
            const stored = await read();
            loaded = true;
            store.set(stored);
        })();
        await loading;
    };

    return {
        ensureLoaded,
        get: store.get,
        set(value: T) {
            loaded = true;
            store.set(value);
        },
        subscribe(listener: () => void) {
            void ensureLoaded();
            return store.subscribe(listener);
        },
        getSnapshot() {
            void ensureLoaded();
            return store.get();
        },
    };
}
