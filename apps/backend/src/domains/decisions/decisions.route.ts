import { eq, inArray, or } from "drizzle-orm";
import { Hono } from "hono";
import { resetSuggestionsRequestSchema } from "@cadence/contracts/planning";
import { didYouMeanQuerySchema, type SearchNote } from "@cadence/contracts/search";
import { noteHeadings, searchTerms } from "@cadence/search/terms";
import { taskNotes, tasks } from "../../db/schema";
import { memberView } from "../../db/schema/columns";
import { withCallerRls } from "../../platform/rls";
import type { AppEnv } from "../../platform/types";
import { apiValidator } from "../../platform/validation";
import { didYouMean } from "./did-you-mean";
import { resetSuggestions } from "./reset";

export const searchRoutes = new Hono<AppEnv>()
    .get("/task-notes", async (c) => {
        const userId = c.get("userId");
        const notes = await withCallerRls(c, (tx) =>
            tx
                .select({ taskId: taskNotes.taskId, body: taskNotes.body })
                .from(taskNotes)
                .where(
                    or(
                        eq(taskNotes.userId, userId),
                        inArray(
                            taskNotes.taskId,
                            tx.select({ id: tasks.id }).from(tasks).where(inArray(tasks.projectId, memberView)),
                        ),
                    ),
                ),
        );
        const data: SearchNote[] = notes.map(({ taskId, body }) => ({
            taskId,
            terms: searchTerms(body),
            headings: noteHeadings(body),
        }));
        return c.json({ data });
    })
    .post("/did-you-mean", apiValidator("json", didYouMeanQuerySchema), async (c) => {
        const task = await didYouMean(c.env, c.get("userId"), c.req.valid("json").query, "search");
        return c.json({ data: { task } });
    });

export const decisionRoutes = new Hono<AppEnv>().post(
    "/reset",
    apiValidator("json", resetSuggestionsRequestSchema),
    async (c) => {
        const suggestions = await resetSuggestions(c.env, c.get("userId"), c.req.valid("json"));
        return c.json({ data: { suggestions } });
    },
);
