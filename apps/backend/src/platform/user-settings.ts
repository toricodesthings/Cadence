import { eq } from "drizzle-orm";
import { users } from "../db/schema";
import type { Tx } from "../types/db";

export async function storedSettings(tx: Tx, userId: string, lock: "share" | "update" | "none") {
    const query = tx.select({ settings: users.settings }).from(users).where(eq(users.id, userId)).limit(1);
    const [row] = await (lock === "none" ? query : query.for(lock));
    return row?.settings;
}
