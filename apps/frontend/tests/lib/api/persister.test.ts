import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, dehydrate } from "@tanstack/react-query";
import type { PersistedClient } from "@tanstack/react-query-persist-client";
import {
    createIDBPersister,
    forgetSavedWorkspace,
    prefetchSavedWorkspace,
    type ManagedPersister,
} from "../../../app/lib/api/persister";

const storage = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), del: vi.fn() }));
vi.mock("idb-keyval", () => storage);
vi.mock("../../../app/platform/runtime", () => ({ IS_DESKTOP_RUNTIME: false, getNativeStore: vi.fn() }));
const snapshot = (timestamp: number): PersistedClient => ({
    timestamp,
    buster: "account",
    clientState: { queries: [], mutations: [] },
});
let persister: ManagedPersister;
beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    storage.set.mockResolvedValue(undefined);
    persister = createIDBPersister();
});
afterEach(() => {
    persister.dispose();
    vi.useRealTimers();
});

describe("workspace cache persistence", () => {
    it("coalesces a burst and saves the newest complete snapshot", async () => {
        const writes = Array.from({ length: 50 }, (_, i) => persister.persistClient(snapshot(i)));
        expect(storage.set).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(250);
        await Promise.all(writes);
        expect(storage.set).toHaveBeenCalledExactlyOnceWith("cadence-query-cache", snapshot(49));
    });
    it("flushes the latest snapshot immediately on hide and account disposal", async () => {
        vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
        const saved = persister.persistClient(snapshot(1));
        document.dispatchEvent(new Event("visibilitychange"));
        await saved;
        const next = persister.persistClient(snapshot(2));
        persister.dispose();
        await next;
        expect(storage.set.mock.calls.map((call) => call[1].timestamp)).toEqual([1, 2]);
    });
    it("waits for an in-flight write before removing the cache and drops scheduled saves", async () => {
        const delayed = Promise.withResolvers<void>();
        storage.set.mockReturnValueOnce(delayed.promise);
        const first = persister.persistClient(snapshot(1));
        const flushing = persister.flush();
        await vi.advanceTimersByTimeAsync(1);
        const scheduled = persister.persistClient(snapshot(2));
        const removed = persister.removeClient();
        expect(storage.del).not.toHaveBeenCalled();
        delayed.resolve();
        await Promise.all([first, flushing, scheduled, removed]);
        await vi.advanceTimersByTimeAsync(300);
        expect(storage.set).toHaveBeenCalledTimes(1);
        expect(storage.del).toHaveBeenCalledWith("cadence-query-cache");
    });
    it("stops saving after a sign-out in another tab", async () => {
        localStorage.setItem("cadence-signed-out", "another-tab");
        const scheduled = persister.persistClient(snapshot(1));
        await vi.advanceTimersByTimeAsync(250);
        await scheduled;
        expect(storage.set).not.toHaveBeenCalled();
    });
    it("still deletes and stops saving when localStorage is blocked", async () => {
        const blocked = () => {
            throw new DOMException("blocked", "SecurityError");
        };
        const spies = [vi.spyOn(localStorage, "setItem"), vi.spyOn(localStorage, "getItem")];
        spies.forEach((spy) => spy.mockImplementation(blocked));
        const own = createIDBPersister();
        await forgetSavedWorkspace();
        void own.persistClient(snapshot(1));
        await vi.advanceTimersByTimeAsync(250);
        spies.forEach((spy) => spy.mockRestore());
        expect(storage.del).toHaveBeenCalledWith("cadence-query-cache");
        expect(storage.set).not.toHaveBeenCalled();
    });
    it("deletes the saved workspace for good, so a late save from the old account can't bring it back", async () => {
        const scheduled = persister.persistClient(snapshot(1));
        await forgetSavedWorkspace();
        void persister.persistClient(snapshot(2));
        persister.dispose();
        await vi.advanceTimersByTimeAsync(300);
        await scheduled;
        expect(storage.del).toHaveBeenCalledWith("cadence-query-cache");
        expect(storage.set).not.toHaveBeenCalled();

        persister = createIDBPersister();
        const next = persister.persistClient(snapshot(3));
        await vi.advanceTimersByTimeAsync(250);
        await next;
        expect(storage.set).toHaveBeenCalledExactlyOnceWith("cadence-query-cache", snapshot(3));
    });
});

it("restores the stored snapshot untouched (old-shape data is dropped by the cache buster, not here)", async () => {
    const qc = new QueryClient();
    const keys = [
        ["tasks", { state: "ACTIVE" }],
        ["habits", "weekly", { start: "2026-03-06", end: "2026-03-10" }, false],
    ];
    for (const key of keys) qc.setQueryData(key, []);
    storage.get.mockResolvedValue({ ...snapshot(1), clientState: dehydrate(qc) });
    const restored = await persister.restoreClient();
    expect(restored?.clientState.queries.map((q) => q.queryKey)).toEqual(keys);
    expect(restored?.buster).toBe("account");
    qc.clear();
});

it("restores from the read started at boot, once, unless a write came after it", async () => {
    storage.get.mockResolvedValueOnce(snapshot(1));
    prefetchSavedWorkspace();
    storage.get.mockResolvedValue(snapshot(2));
    expect((await persister.restoreClient())?.timestamp).toBe(1);
    expect((await persister.restoreClient())?.timestamp).toBe(2);
    expect(storage.get).toHaveBeenCalledTimes(2);

    storage.get.mockResolvedValueOnce(snapshot(3));
    prefetchSavedWorkspace();
    const saved = persister.persistClient(snapshot(4));
    await vi.advanceTimersByTimeAsync(250);
    await saved;
    storage.get.mockResolvedValue(snapshot(4));
    expect((await persister.restoreClient())?.timestamp).toBe(4);
});
