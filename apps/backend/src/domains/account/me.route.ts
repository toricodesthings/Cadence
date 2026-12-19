import { Hono } from "hono";
import type { AppEnv } from "../../platform/types";
import { setTimeZoneSchema } from "@cadence/contracts/account";
import { getDbClient } from "../../platform/db";
import { withRls } from "../../platform/rls";
import { syncUserZone } from "../../platform/user-zone";
import { apiValidator } from "../../platform/validation";
export const meRoutes = new Hono<AppEnv>().put("/time-zone", apiValidator("json", setTimeZoneSchema), async (c) => {
    const userId = c.get("userId");
    const { timeZone } = c.req.valid("json");
    const stored = await withRls(getDbClient(c.env), userId, (tx) => syncUserZone(tx, userId, timeZone));
    return c.json({ data: { timeZone: stored } });
});
