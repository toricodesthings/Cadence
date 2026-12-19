import { beforeAll, describe, expect, it, vi } from "vitest";
import { asOwner, createUser, getTestDb, startTestDb } from "../../support/db";
vi.mock("../../../src/platform/db", async (orig) => ({
    ...(await orig<typeof import("../../../src/platform/db")>()),
    getDbClient: (await import("../../support/db")).getTestDb,
}));
import { withRls } from "../../../src/platform/rls";
import { assertRowRoom, assertStorageRoom, LARGE_TEXT_CHARS } from "../../../src/platform/storage-ceiling";
import { apiAs } from "../../support/app";
import { taskRoutes } from "../../../src/domains/tasks/tasks.route";

beforeAll(startTestDb);

const asUser = <T>(userId: string, fn: (tx: any) => Promise<T>) => withRls(getTestDb(), userId, fn);

describe("storage ceilings", () => {
    it("refuses a new row past the kind's ceiling, counting only this account", async () => {
        const userId = await createUser();
        const other = await createUser();
        await asOwner((pg) =>
            pg.query(
                "INSERT INTO tasks (user_id, title, order_index) VALUES ($1, 'a', 0), ($1, 'b', 1), ($2, 'c', 0)",
                [userId, other],
            ),
        );

        await expect(asUser(userId, (tx) => assertRowRoom(tx, userId, "tasks", 1, 3))).resolves.toBeUndefined();
        await expect(asUser(userId, (tx) => assertRowRoom(tx, userId, "tasks", 1, 2))).rejects.toMatchObject({
            statusCode: 413,
            code: "STORAGE_FULL",
        });
        await expect(asUser(other, (tx) => assertRowRoom(tx, other, "tasks", 1, 2))).resolves.toBeUndefined();
    });

    it("checks the text ceiling only for a large write, then sums descriptions and notes", async () => {
        const userId = await createUser();
        const big = "x".repeat(LARGE_TEXT_CHARS + 1);
        await asOwner(async (pg) => {
            const {
                rows: [t],
            } = await pg.query<{ id: string }>(
                "INSERT INTO tasks (user_id, title, order_index) VALUES ($1, 'a', 0) RETURNING id",
                [userId],
            );
            await pg.query("INSERT INTO task_notes (user_id, task_id, body) VALUES ($1, $2, $3)", [userId, t.id, big]);
        });

        await expect(asUser(userId, (tx) => assertStorageRoom(tx, userId, ["small"], 10))).resolves.toBeUndefined();
        await expect(asUser(userId, (tx) => assertStorageRoom(tx, userId, [big], 10))).rejects.toMatchObject({
            statusCode: 413,
            code: "STORAGE_FULL",
        });
        await expect(asUser(userId, (tx) => assertStorageRoom(tx, userId, [big]))).resolves.toBeUndefined();
    });

    it("leaves everyday creates alone", async () => {
        const userId = await createUser();
        const api = apiAs(userId, "/tasks", taskRoutes);
        const created = await api("POST", "", { title: "Buy milk", orderIndex: 1 });
        expect(created.status).toBe(201);
        expect(created.body.data.title).toBe("Buy milk");
    });
});
