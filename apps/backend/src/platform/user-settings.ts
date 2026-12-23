import { eq } from "drizzle-orm";
import { users } from "../db/schema";
import type { Tx } from "../types/db";

/** The caller's stored settings. Lock the row when the read decides a write. */
export async function storedSettings(tx: Tx, userId: string, lock?: "share" | "update") {
    const query = tx.select({ settings: users.settings }).from(users).where(eq(users.id, userId)).limit(1);
    const [row] = await (lock ? query.for(lock) : query);
    return row?.settings;
}
