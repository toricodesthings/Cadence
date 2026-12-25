// @vitest-environment node
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const source = readFileSync(process.env.SW_SOURCE ?? new URL("../../public/sw.js", import.meta.url), "utf8");
const KEY = "cadence-mutation-wal:u1";
const token = `h.${btoa(JSON.stringify({ sub: "u1" }))}.s`;

type Entry = Record<string, any>;

const entry = (id: string, over: Entry = {}): Entry => ({
    id,
    status: "pending",
    createdAt: 0,
    op: { type: "update_task" },
    requests: [{ url: `/api/v1/tasks/${id}`, method: "PATCH", json: {} }],
    ...over,
});

async function replay(entries: Entry[], statuses: number[] = []) {
    const saved = new Map<string, any>([[KEY, entries]]);
    const request = (result: unknown) => ({ result });
    const indexedDB = {
        open: () => {
            const open: any = {};
            setTimeout(() => {
                open.result = {
                    transaction: () => {
                        const tx: any = {};
                        const done = (result: unknown) => {
                            setTimeout(() => tx.oncomplete());
                            return request(result);
                        };
                        tx.objectStore = () => ({
                            get: (key: string) => done(saved.get(key)),
                            getAllKeys: () => done([...saved.keys()]),
                            put: (value: unknown, key: string) => done(saved.set(key, value) && key),
                            delete: (key: string) => done(saved.delete(key)),
                        });
                        return tx;
                    },
                };
                open.onsuccess();
            });
            return open;
        },
    };
    const sent: string[] = [];
    const fetch = vi.fn(async (url: string, init: any) => {
        if (url === "/api/v1/session/token") return Response.json({ token });
        sent.push(`${url} ${init.headers["Idempotency-Key"]}`);
        const status = statuses.shift() ?? 200;
        return Response.json(status === 400 ? { error: { message: "Bad title" } } : {}, { status });
    });
    const handlers: Record<string, (event: any) => void> = {};
    runInNewContext(source.replace("/*__PRECACHE__*/ []", "[]"), {
        self: {
            location: { origin: "https://cadence.test" },
            addEventListener: (name: string, handler: any) => {
                handlers[name] = handler;
            },
            clients: { matchAll: async () => [] },
        },
        navigator: { locks: { request: async (_: string, a: any, b?: any) => (b ?? a)(true) } },
        BroadcastChannel: class {
            postMessage() {}
        },
        fetch,
        URL,
        Response,
        AbortSignal,
        setTimeout,
        atob,
        indexedDB,
    });
    let pending: Promise<unknown> = Promise.resolve();
    handlers.sync({ tag: "cadence-wal", waitUntil: (p: Promise<unknown>) => (pending = p) });
    const error = await pending.then(
        () => null,
        (e: Error) => e.message,
    );
    return { sent, error, left: saved.get(KEY) ?? [] };
}

describe("background replay", () => {
    it("sends every queued change in order and empties the queue", async () => {
        const two = entry("b", {
            requests: [
                { url: "/api/v1/a", method: "POST", key: "k" },
                { url: "/api/v1/b", method: "POST", key: "k" },
            ],
        });
        const { sent, left, error } = await replay([entry("a"), two], [404]);
        expect(sent).toEqual(["/api/v1/tasks/a a", "/api/v1/a k", "/api/v1/b k:1"]);
        expect(left).toEqual([]);
        expect(error).toBeNull();
    });

    it.each([401, 429, 500])("keeps the change and asks to retry on %i", async (status) => {
        const { error, left } = await replay([entry("a")], [status]);
        expect(error).toBe(`Retry later (${status})`);
        expect(left).toHaveLength(1);
    });

    it("stops on a conflict without marking the change", async () => {
        const { sent, left } = await replay([entry("a"), entry("b")], [409]);
        expect(sent).toHaveLength(1);
        expect(left.map((e: Entry) => e.status)).toEqual(["pending", "pending"]);
    });

    it("marks a refused change as failed and sends nothing after it", async () => {
        const { sent, left } = await replay([entry("a"), entry("b")], [400]);
        expect(sent).toHaveLength(1);
        expect(left[0]).toMatchObject({ status: "failed", error: "Bad title" });
    });

    it("waits behind a failed change", async () => {
        const { sent, left } = await replay([entry("a", { status: "failed" }), entry("b")]);
        expect(sent).toEqual([]);
        expect(left).toHaveLength(2);
    });

    it("sends a change left half sent before the edits queued after it", async () => {
        const { sent, left } = await replay([entry("a", { status: "replaying", attempted: true }), entry("b")]);
        expect(sent).toEqual(["/api/v1/tasks/a a", "/api/v1/tasks/b b"]);
        expect(left).toEqual([]);
    });

    it("holds only the changes that depend on a failed one", async () => {
        const { sent, left } = await replay([
            entry("a", { status: "failed", targets: ["t1"] }),
            entry("b", { targets: ["t1", "t2"] }),
            entry("c", { targets: ["t2"] }),
            entry("d", { targets: ["t3"] }),
        ]);
        expect(sent).toEqual(["/api/v1/tasks/d d"]);
        expect(left.map((e: Entry) => e.id)).toEqual(["a", "b", "c"]);
    });

    it("carries on past a refused change but holds what needs the thing it failed to create", async () => {
        const { sent, left } = await replay(
            [
                entry("p", { op: { type: "create_project" }, targets: ["p1"] }),
                entry("move", { targets: ["t1"], needs: ["p1"] }),
                entry("other", { targets: ["t2"] }),
            ],
            [400],
        );
        expect(sent).toEqual(["/api/v1/tasks/p p", "/api/v1/tasks/other other"]);
        expect(left.map((e: Entry) => e.id)).toEqual(["p", "move"]);
    });

    it("keeps an edit as failed when the list it moves into is gone", async () => {
        const { left } = await replay([entry("move", { targets: ["t1"], needs: ["p1"] })], [404]);
        expect(left[0]).toMatchObject({ status: "failed" });
    });

    it("refuses entries without requests, or pointing elsewhere, after flagging a note as attempted", async () => {
        expect((await replay([entry("a", { requests: undefined })])).error).toBe("Queued by an older version");
        const note = entry("n", {
            op: { type: "upsert_note" },
            requests: [{ url: "https://evil.test/api/v1/x", method: "PUT" }],
        });
        const { error, left, sent } = await replay([note]);
        expect(error).toBe("Not this app's API");
        expect(left[0].attempted).toBe(true);
        expect(sent).toEqual([]);
    });
});
