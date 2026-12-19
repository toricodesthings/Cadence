import { Hono } from "hono";
import type { AppEnv } from "../../platform/types";
import { getIdempotencyKey } from "../../platform/idempotency";
import { withCallerRls } from "../../platform/rls";
import { insertProjectSchema, updateProjectSchema } from "@cadence/contracts/project";
import { uuidParamSchema } from "@cadence/contracts/common";
import { throwIfNotFound } from "../../platform/errors";
import { listAccess, ownerChange } from "../../platform/list-access";
import { apiValidator } from "../../platform/validation";
import { evictFromPresence } from "../sharing/list-presence";
import { createProject, deleteProject, readProjects, updateProject } from "./projects.service";

export const projectRoutes = new Hono<AppEnv>()
    .post("/", apiValidator("json", insertProjectSchema), async (c) => {
        const body = c.req.valid("json");
        const idempotencyKey = getIdempotencyKey(c);

        const project = await withCallerRls(c, (tx, userId) => createProject(tx, userId, body, idempotencyKey));

        return c.json({ data: { ...project, access: "owner" as const, members: [] } }, 201);
    })
    .patch("/:id", apiValidator("param", uuidParamSchema), apiValidator("json", updateProjectSchema), async (c) => {
        const { id } = c.req.valid("param");
        const body = c.req.valid("json");

        const { result: updated } = await ownerChange(
            c,
            (tx, userId) => listAccess(tx, userId, id),
            async (tx, userId) => {
                await updateProject(tx, userId, id, body);
                const [row] = await readProjects(tx, userId, id);
                return row;
            },
            { type: "list", listId: id },
        );
        return c.json({ data: updated });
    })
    .get("/", async (c) => {
        const userProjects = await withCallerRls(c, (tx, userId) => readProjects(tx, userId));

        return c.json({ data: userProjects });
    })
    .get("/:id", apiValidator("param", uuidParamSchema), async (c) => {
        const { id } = c.req.valid("param");

        const [project] = await withCallerRls(c, (tx, userId) => readProjects(tx, userId, id));

        throwIfNotFound(project, "Project");

        return c.json({ data: project });
    })
    .delete("/:id", apiValidator("param", uuidParamSchema), async (c) => {
        const { id } = c.req.valid("param");

        const { result: deleted } = await ownerChange(
            c,
            (tx, userId) => listAccess(tx, userId, id),
            (tx, userId) => deleteProject(tx, userId, id),
            { type: "list", listId: id },
        );
        await evictFromPresence(c.env, id);
        return c.json({ data: { ...deleted.project, access: "owner" as const, members: [] } });
    });
