import type { Input } from "hono";
import { getDbClient } from "./db";
import { withRls } from "./rls";
import type { AppContext } from "./types";
import type { Tx } from "../types/db";

export function withCallerRls<T, P extends string = string, I extends Input = Input>(
    c: AppContext<P, I>,
    fn: (tx: Tx, userId: string) => Promise<T>,
): Promise<T> {
    const userId = c.get("userId");
    return withRls(getDbClient(c.env), userId, (tx) => fn(tx, userId));
}
