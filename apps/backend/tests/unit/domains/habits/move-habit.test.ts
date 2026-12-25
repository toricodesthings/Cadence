import { describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { moveHabit } from "../../../../src/domains/habits/habits.service";

function mockTx(ids: string[]) {
    const where = vi.fn(async () => undefined);
    const set = vi.fn(() => ({ where }));
    const tx = {
        select: () => ({ from: () => ({ where: () => ({ orderBy: async () => ids.map((id) => ({ id })) }) }) }),
        update: vi.fn(() => ({ set })),
    };
    return { tx, set };
}

describe("moveHabit", () => {
    it("writes every routine's new place in one statement", async () => {
        const { tx, set } = mockTx(["a", "b", "c"]);

        await moveHabit(tx as never, "user", "c", 1);

        expect(tx.update).toHaveBeenCalledTimes(1);
        const { sortOrder } = (set.mock.calls[0] as unknown as [{ sortOrder: SQL }])[0];
        expect(new PgDialect().sqlToQuery(sortOrder).params).toEqual(["c", 0, "a", 1, "b", 2]);
    });

    it("refuses a routine that isn't yours", async () => {
        const { tx } = mockTx(["a"]);

        await expect(moveHabit(tx as never, "user", "z", 1)).rejects.toThrow("Habit");
        expect(tx.update).not.toHaveBeenCalled();
    });
});
