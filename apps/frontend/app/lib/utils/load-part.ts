type Load<T> = () => Promise<T>;

const RETRY_MS = 5_000;
let quiet = 0;
export const isLoadingQuietly = () => quiet > 0;

// Vite resolves a failed import to undefined once `vite:preloadError` is handled.
export async function loadPart<T>(load: Load<T>): Promise<T> {
    const part = await load();
    if (!part) throw new Error("Part of the app could not be downloaded");
    return part;
}

export async function loadQuietly<T>(load: Load<T>): Promise<T> {
    quiet++;
    try {
        return await loadPart(load);
    } finally {
        quiet--;
    }
}

const nextChance = () =>
    new Promise<void>((resolve) => {
        const timer = navigator.onLine ? window.setTimeout(done, RETRY_MS) : undefined;
        function done() {
            window.clearTimeout(timer);
            window.removeEventListener("online", done);
            resolve();
        }
        window.addEventListener("online", done);
    });

export async function keepLoading<T>(load: Load<T>, first: (load: Load<T>) => Promise<T> = loadPart): Promise<T> {
    let attempt = first;
    for (;;) {
        try {
            return await attempt(load);
        } catch {
            await nextChance();
            attempt = loadQuietly;
        }
    }
}
