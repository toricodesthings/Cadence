import { Hono } from "hono";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { formatErrorResponse } from "../../../src/platform/errors";
import { asOwner, createUser, startTestDb } from "../../support/db";
import { seedSharedList } from "../../support/sharing";

vi.mock("../../../src/platform/db", async (orig) => ({
    ...(await orig<typeof import("../../../src/platform/db")>()),
    getDbClient: (await import("../../support/db")).getTestDb,
}));
vi.mock("../../../src/platform/redis", () => ({
    getRedis: () => null,
    getRateLimitRedis: () => null,
}));

import { eraseRoutes } from "../../../src/domains/account/erase.route";

beforeAll(startTestDb);

const SECRET = "erase-integration-secret";

async function callErase(body: unknown, secret: string | null = SECRET) {
    const app = new Hono();
    app.onError((err, c) => {
        const res = formatErrorResponse(err);
        return c.json(res.body, res.status as any);
    });
    app.route("/api/v1/mistwood/erase", eraseRoutes);
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (secret) headers.Authorization = `Bearer ${secret}`;
    return app.request(
        "http://localhost/api/v1/mistwood/erase",
        { method: "POST", headers, body: JSON.stringify(body) },
        { MISTWOOD_ERASE_SECRET: SECRET },
    );
}

const count = async (table: string, userId: string) =>
    (
        await asOwner((pg) =>
            pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table} WHERE user_id = $1`, [userId]),
        )
    ).rows[0]!.n;

const userExists = async (id: string) =>
    (await asOwner((pg) => pg.query("SELECT 1 FROM users WHERE id = $1", [id]))).rows.length === 1;

async function withTask(userId: string) {
    await asOwner((pg) =>
        pg.query("INSERT INTO tasks (user_id, title, order_index) VALUES ($1, 'Keep me', 1)", [userId]),
    );
}

describe("POST /api/v1/mistwood/erase", () => {
    it("removes the workspace and everything under it, only for that sub, and is idempotent", async () => {
        const [me, other] = [await createUser(), await createUser()];
        await withTask(me);
        await withTask(other);

        const first = await callErase({ sub: me });
        expect(first.status).toBe(204);
        expect(await userExists(me)).toBe(false);
        expect(await count("tasks", me)).toBe(0);
        expect(await userExists(other)).toBe(true);
        expect(await count("tasks", other)).toBe(1);

        const second = await callErase({ sub: me });
        expect(second.status).toBe(204);
    });

    it("refuses wrong secret without touching any rows", async () => {
        const me = await createUser();
        await withTask(me);

        const res = await callErase({ sub: me }, "wrong-secret");
        expect(res.status).toBe(401);
        expect(await userExists(me)).toBe(true);
        expect(await count("tasks", me)).toBe(1);
    });
});

describe("closeUserSockets", () => {
    it("evicts the user from every shared list and its notes, never from private ones", async () => {
        const { closeUserSockets } = await import("../../../src/domains/account/account.route");
        const { owner, member, listId } = await seedSharedList("edit");
        const privateList = crypto.randomUUID();
        const sharedTask = crypto.randomUUID();
        await asOwner(async (pg) => {
            await pg.query("INSERT INTO projects (id, user_id, name) VALUES ($1, $2, 'Mine')", [privateList, owner]);
            await pg.query("INSERT INTO tasks (id, user_id, project_id, title, order_index) VALUES ($1,$2,$3,'A',1)", [
                sharedTask,
                owner,
                listId,
            ]);
            await pg.query("INSERT INTO tasks (user_id, project_id, title, order_index) VALUES ($1,$2,'B',1)", [
                owner,
                privateList,
            ]);
        });
        const rooms = (evict: (room: string, userId: string) => void) =>
            ({
                idFromName: (name: string) => name,
                get: (name: string) => ({ evict: (u: string) => evict(name, u) }),
            }) as never;

        for (const userId of [owner, member]) {
            const presence = vi.fn();
            const collab = vi.fn();
            await closeUserSockets({ LIST_PRESENCE: rooms(presence), NOTE_COLLAB: rooms(collab) } as never, userId);
            expect(presence.mock.calls).toEqual([[listId, userId]]);
            expect(collab.mock.calls).toEqual([[sharedTask, userId]]);
        }
    });
});
