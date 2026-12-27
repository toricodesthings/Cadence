import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const wal: { status: string }[] = [];
const walListeners = new Set<() => void>();
let signedIn = true;
let jwt: string | Error = "jwt-1";
const dropAuthJwt = vi.fn((token: string) => {
    if (jwt === token) jwt = "jwt-2";
});
const getAuthJwt = async () => {
    if (jwt instanceof Error) throw jwt;
    return jwt;
};
vi.mock("../../../app/lib/api/offline-wal", () => ({
    getWalSnapshot: () => wal,
    subscribeWal: (cb: () => void) => {
        walListeners.add(cb);
        return () => walListeners.delete(cb);
    },
}));
vi.mock("../../../app/lib/api/client", () => ({
    getAuthJwt: () => getAuthJwt(),
    dropAuthJwt: (t: string) => dropAuthJwt(t),
    isSessionHeld: () => false,
    PAGE_ORIGIN: "tab-1",
}));
vi.mock("../../../app/lib/env", () => ({ API_BASE_URL: "https://app.test" }));
vi.mock("../../../app/hooks/auth/use-auth-state", () => ({
    useAuthState: () => ({
        authReady: true,
        isAuthenticated: signedIn,
        session: signedIn ? { user: { id: "u1" } } : null,
    }),
}));

import { useLiveSync } from "../../../app/hooks/core/use-live-sync";
import { subscribeSessionRevoked, type SessionRevokeReason } from "../../../app/lib/auth/session";
import { queryKeys } from "../../../app/lib/api/query-keys";
import { makeTask } from "../../support/helpers";
import type { Task } from "@cadence/contracts/task";
import { WAKE_EVENT } from "../../../app/hooks/core/use-wake-refresh";

class FakeSocket {
    static all: FakeSocket[] = [];
    static OPEN = 1;
    readyState = 1;
    sent: string[] = [];
    onopen: (() => void) | null = null;
    onmessage: ((e: { data: string }) => void) | null = null;
    onclose: ((e: { code: number; reason?: string }) => void) | null = null;
    close = vi.fn((code = 1000) => {
        this.readyState = 3;
        this.onclose?.({ code });
    });
    constructor(
        public url: string,
        public protocols: string[],
    ) {
        FakeSocket.all.push(this);
    }
    send(data: string) {
        this.sent.push(data);
    }
    open() {
        this.onopen?.();
    }
    message(data: unknown) {
        this.onmessage?.({ data: typeof data === "string" ? data : JSON.stringify(data) });
    }
    drop(code = 1006, reason = "") {
        this.readyState = 3;
        this.onclose?.({ code, reason });
    }
}

let client: QueryClient;
let invalidate: ReturnType<typeof vi.spyOn>;
const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const last = () => FakeSocket.all[FakeSocket.all.length - 1];
const settle = () =>
    act(async () => {
        await vi.advanceTimersByTimeAsync(0);
        await vi.dynamicImportSettled();
    });
const advance = (ms: number) =>
    act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
    });

async function mount() {
    const view = renderHook(() => useLiveSync(), { wrapper });
    await settle();
    last()?.open();
    return view;
}

beforeEach(() => {
    vi.useFakeTimers();
    FakeSocket.all = [];
    wal.length = 0;
    signedIn = true;
    jwt = "jwt-1";
    dropAuthJwt.mockClear();
    vi.stubGlobal("WebSocket", FakeSocket);
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    client = new QueryClient();
    invalidate = vi.spyOn(client, "invalidateQueries").mockResolvedValue();
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe("useLiveSync", () => {
    it("connects with the subprotocol, jwt and page origin, and the first version only records", async () => {
        await mount();
        expect(last().url).toBe("wss://app.test/api/v1/live");
        expect(last().protocols).toEqual(["cadence.live", "jwt-1", "tab-1"]);
        last().message({ v: 4 });
        await advance(10_000);
        expect(invalidate).not.toHaveBeenCalled();
    });

    it("does not connect when signed out", async () => {
        signedIn = false;
        await mount();
        expect(FakeSocket.all).toHaveLength(0);
    });

    it("a new version marks live roots stale and refetches those on screen, once for a burst, never restarting a refetch", async () => {
        await mount();
        last().message({ v: 1 });
        for (let v = 2; v <= 11; v++) last().message({ v });
        await advance(1_000);
        expect(invalidate).toHaveBeenCalledOnce();
        const filters = invalidate.mock.calls[0][0] as {
            refetchType: string;
            predicate: (q: { queryKey: unknown[] }) => boolean;
        };
        expect(filters.refetchType).toBe("active");
        expect(invalidate.mock.calls[0][1]).toEqual({ cancelRefetch: false });
        expect(filters.predicate({ queryKey: ["tasks", {}] })).toBe(true);
        expect(filters.predicate({ queryKey: ["weather"] })).toBe(false);
        expect(filters.predicate({ queryKey: ["ai", "chat"] })).toBe(false);
    });

    it("waits while writes are queued or in flight, then refreshes once they settle", async () => {
        await mount();
        last().message({ v: 1 });
        wal.push({ status: "pending" });
        last().message({ v: 2 });
        await advance(10_000);
        expect(invalidate).not.toHaveBeenCalled();
        wal.length = 0;
        act(() => walListeners.forEach((cb) => cb()));
        expect(invalidate).toHaveBeenCalledOnce();
    });

    describe("pushed rows", () => {
        const cached = () => client.getQueryData<Task[]>(queryKeys.tasks.list({ state: "ACTIVE" }));
        const owner = "22222222-2222-4222-8222-222222222222";
        const change = (task: Task) => ({
            type: "task",
            task: {
                ...task,
                id: task.id === "task-1" ? "33333333-3333-4333-8333-333333333333" : task.id,
                userId: owner,
            },
        });

        it("keeps messages in order while the first change is still being read", async () => {
            client.setQueryData(queryKeys.tasks.list({ state: "ACTIVE" }), []);
            await mount();
            const row = makeTask({ id: "11111111-1111-4111-8111-111111111111" });
            last().message({ v: 1 });
            last().message({ v: 2, changes: [change({ ...row, title: "First" })] });
            last().message({ v: 3, changes: [change({ ...row, title: "Second" })] });
            await settle();
            await advance(10_000);
            expect(cached()?.map((task) => task.title)).toEqual(["Second"]);
            expect(invalidate).not.toHaveBeenCalled();
        });

        it("a consecutive version with a row puts it in the caches and refetches nothing", async () => {
            client.setQueryData(queryKeys.tasks.list({ state: "ACTIVE" }), []);
            await mount();
            last().message({ v: 1 });
            last().message({
                v: 2,
                changes: [change(makeTask({ id: "11111111-1111-4111-8111-111111111111", title: "Buy milk" }))],
            });
            await advance(10_000);
            expect(cached()?.map((task) => task.title)).toEqual(["Buy milk"]);
            expect(invalidate).not.toHaveBeenCalled();
        });

        it("drops a task that was deleted", async () => {
            const id = "11111111-1111-4111-8111-111111111111";
            client.setQueryData(queryKeys.tasks.list({ state: "ACTIVE" }), [makeTask({ id })]);
            await mount();
            last().message({ v: 1 });
            last().message({ v: 2, changes: [{ type: "task.gone", id }] });
            await settle();
            expect(cached()).toEqual([]);
            expect(invalidate).not.toHaveBeenCalled();
        });

        it("a list-level change refetches the lists, sections, tasks, subtasks and notes on screen", async () => {
            await mount();
            last().message({ v: 1 });
            last().message({ v: 2, changes: [{ type: "list", listId: "11111111-1111-4111-8111-111111111111" }] });
            await settle();
            const filters = invalidate.mock.calls[0][0] as { predicate: (q: { queryKey: unknown[] }) => boolean };
            expect(
                ["projects", "sections", "tasks", "subtasks", "notes"].map((root) =>
                    filters.predicate({ queryKey: [root] }),
                ),
            ).toEqual([true, true, true, true, true]);
            expect(filters.predicate({ queryKey: ["tags"] })).toBe(false);
        });

        it("refetches instead when a version was missed, the rows can't be read, or a write is in flight", async () => {
            client.setQueryData(queryKeys.tasks.list({ state: "ACTIVE" }), []);
            await mount();
            last().message({ v: 1 });
            last().message({ v: 3, changes: [change(makeTask({ title: "Gap" }))] });
            await advance(1_000);
            expect(invalidate).toHaveBeenCalledTimes(1);
            last().message({ v: 4, changes: [{ type: "task", task: { nope: true } }] });
            await advance(1_000);
            expect(invalidate).toHaveBeenCalledTimes(2);
            wal.push({ status: "pending" });
            last().message({ v: 5, changes: [change(makeTask({ title: "Mid-write" }))] });
            await advance(10_000);
            expect(cached()).toEqual([]);
            expect(invalidate).toHaveBeenCalledTimes(2);
            wal.length = 0;
            act(() => walListeners.forEach((cb) => cb()));
            expect(invalidate).toHaveBeenCalledTimes(3);
        });
    });

    it("an unchanged version after a reconnect costs no refetch; a changed one does", async () => {
        await mount();
        last().message({ v: 5 });
        last().drop(1006);
        await advance(1_000);
        expect(FakeSocket.all).toHaveLength(2);
        last().open();
        last().message({ v: 5 });
        await advance(6_000);
        expect(invalidate).not.toHaveBeenCalled();
        last().drop(1006);
        await advance(2_000);
        last().open();
        last().message({ v: 9 });
        await advance(1_000);
        expect(invalidate).toHaveBeenCalledOnce();
    });

    it("backs off exponentially up to 30 minutes", async () => {
        await mount();
        const delays: number[] = [];
        for (let i = 0; i < 14; i++) {
            const before = FakeSocket.all.length;
            last().drop(1006);
            let waited = 0;
            while (FakeSocket.all.length === before) {
                await advance(1_000);
                waited += 1_000;
            }
            delays.push(waited);
        }
        expect(delays.slice(0, 4)).toEqual([1_000, 2_000, 4_000, 8_000]);
        expect(Math.max(...delays)).toBe(30 * 60_000);
    });

    it("pings every 45 s and reconnects when no pong comes within 10 s", async () => {
        await mount();
        await advance(45_000);
        expect(last().sent).toEqual(["ping"]);
        last().message("pong");
        await advance(10_000);
        expect(FakeSocket.all).toHaveLength(1);
        await advance(35_000);
        expect(last().sent).toEqual(["ping", "ping"]);
        await advance(10_000);
        await advance(1_000);
        expect(FakeSocket.all).toHaveLength(2);
    });

    it("4401 retries once with a new token, then stops until a wake signal", async () => {
        await mount();
        last().drop(4401);
        await settle();
        expect(dropAuthJwt).toHaveBeenCalledWith("jwt-1");
        expect(last().protocols[1]).toBe("jwt-2");
        last().open();
        last().drop(4401);
        await advance(60 * 60_000);
        expect(FakeSocket.all).toHaveLength(2);
        act(() => {
            window.dispatchEvent(new Event(WAKE_EVENT));
        });
        await settle();
        expect(FakeSocket.all).toHaveLength(3);
    });

    it("4001 never retries; 4429 waits at least a minute", async () => {
        await mount();
        last().drop(4429);
        await advance(59_000);
        expect(FakeSocket.all).toHaveLength(1);
        await advance(1_000);
        expect(FakeSocket.all).toHaveLength(2);
        last().drop(4001);
        await advance(60 * 60_000);
        expect(FakeSocket.all).toHaveLength(2);
    });

    it("stays off while offline and connects when the connection returns", async () => {
        vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
        await mount();
        expect(FakeSocket.all).toHaveLength(0);
        vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
        act(() => {
            window.dispatchEvent(new Event("online"));
        });
        await settle();
        expect(FakeSocket.all).toHaveLength(1);
    });

    it("a socket's first version refreshes when a live read failed while it was away", async () => {
        client
            .getQueryCache()
            .build(client, { queryKey: ["tasks"] })
            .setState({ status: "error" });
        vi.spyOn(client.getQueryCache(), "findAll").mockImplementation(() => client.getQueryCache().getAll());
        await mount();
        last().message({ v: 3 });
        await advance(1_000);
        expect(invalidate).toHaveBeenCalledOnce();
    });

    it("a token fetch that fails retries with backoff instead of stopping", async () => {
        jwt = new Error("offline");
        await mount();
        expect(FakeSocket.all).toHaveLength(0);
        jwt = "jwt-1";
        await advance(1_000);
        expect(FakeSocket.all).toHaveLength(1);
        last().open();
        jwt = new Error("auth down");
        last().drop(4401);
        await settle();
        jwt = "jwt-3";
        await advance(2_000);
        expect(FakeSocket.all).toHaveLength(2);
    });

    it("a wake doesn't cut short a 4429's minute", async () => {
        await mount();
        last().drop(4429);
        act(() => {
            window.dispatchEvent(new Event(WAKE_EVENT));
        });
        await settle();
        expect(FakeSocket.all).toHaveLength(1);
        await advance(60_000);
        expect(FakeSocket.all).toHaveLength(2);
    });

    it("reconnects with the server's ticket instead of a new JWT, and falls back to a JWT if the ticket is refused", async () => {
        await mount();
        last().message({ v: 1, ticket: "t.u1.secret" });
        last().drop(1006);
        await advance(1_000);
        expect(last().protocols).toEqual(["cadence.live", "t.u1.secret", "tab-1"]);
        last().open();
        last().drop(4401);
        await settle();
        expect(last().protocols).toEqual(["cadence.live", "jwt-1", "tab-1"]);
        expect(dropAuthJwt).not.toHaveBeenCalled();
    });

    it("closes on unmount and ignores later events", async () => {
        const { unmount } = await mount();
        const socket = last();
        unmount();
        expect(socket.close).toHaveBeenCalledWith(1000);
        socket.message({ v: 1 });
        socket.message({ v: 2 });
        await advance(10_000);
        expect(invalidate).not.toHaveBeenCalled();
        expect(FakeSocket.all).toHaveLength(1);
    });

    it("publishes session_revoked on server frames and close codes 4001/4002 without reconnecting", async () => {
        const seen: SessionRevokeReason[] = [];
        const unsub = subscribeSessionRevoked((reason) => seen.push(reason));
        try {
            const first = await mount();
            last().message({ type: "session_revoked", reason: "disconnected" });
            await advance(60_000);
            expect(seen).toEqual(["disconnected"]);
            expect(FakeSocket.all).toHaveLength(1);
            first.unmount();

            const second = await mount();
            last().drop(4001, "account deleted");
            await advance(60_000);
            expect(seen).toEqual(["disconnected", "deleted"]);
            expect(FakeSocket.all).toHaveLength(2);
            second.unmount();

            const third = await mount();
            last().drop(4002, "signed_out");
            await advance(60_000);
            expect(seen).toEqual(["disconnected", "deleted", "signed_out"]);
            expect(FakeSocket.all).toHaveLength(3);
            third.unmount();
        } finally {
            unsub();
        }
    });
});
