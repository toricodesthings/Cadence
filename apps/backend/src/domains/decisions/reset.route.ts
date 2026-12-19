import { Hono } from "hono";
import type { AppEnv } from "../../platform/types";
import { resetSuggestionsRequestSchema } from "@cadence/contracts/planning";
import { apiValidator } from "../../platform/validation";
import { resetSuggestions } from "./reset";

export const decisionRoutes = new Hono<AppEnv>().post(
    "/reset",
    apiValidator("json", resetSuggestionsRequestSchema),
    async (c) => {
        const suggestions = await resetSuggestions(c.env, c.get("userId"), c.req.valid("json"));
        return c.json({ data: { suggestions } });
    },
);
