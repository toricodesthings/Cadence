import { useSyncExternalStore } from "react";

const MINUTE_MS = 60_000;
const listeners = new Set<() => void>();
let timer: number | undefined;
let now = new Date();

export function subscribeMinute(listener: () => void) {
    listeners.add(listener);
    timer ??= window.setInterval(() => {
        for (const notify of listeners) notify();
    }, MINUTE_MS);
    return () => {
        listeners.delete(listener);
        if (listeners.size) return;
        window.clearInterval(timer);
        timer = undefined;
    };
}

function currentMinute() {
    if (Math.floor(Date.now() / MINUTE_MS) !== Math.floor(now.getTime() / MINUTE_MS)) now = new Date();
    return now;
}

export const useMinuteClock = (): Date => useSyncExternalStore(subscribeMinute, currentMinute, currentMinute);
