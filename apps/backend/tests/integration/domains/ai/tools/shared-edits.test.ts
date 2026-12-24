import { beforeAll, describe, expect, it, vi } from "vitest";
import { apiAs } from "../../../../support/app";
import { createUser, startTestDb } from "../../../../support/db";
import { tokenOf } from "../../../../support/sharing";

vi.mock("../../../../../src/platform/db", async () => ({
    getDbClient: (await import("../../../../support/db")).getTestDb,
}));

import { taskTools } from "../../../../../src/domains/ai/tools/tasks";
import { type AgentContext } from "../../../../../src/domains/ai/tools/runtime";
import { projectRoutes } from "../../../../../src/domains/projects/projects.route";
import { sharingRoutes } from "../../../../../src/domains/sharing/sharing.route";
import { taskRoutes } from "../../../../../src/domains/tasks/tasks.route";
import type { Env } from "../../../../../src/types/env";

beforeAll(startTestDb);

const ctx: AgentContext = {
    today: "2030-03-04",
    timezone: "UTC",
    currentDate: "2030-03-04T12:00:00.000Z",
    weekStart: "Sunday",
    waitUntil: () => {},
};

const call = (tool: { execute?: unknown }, input: object) =>
    (tool.execute as (i: object, o: object) => Promise<any>)(input, { toolCallId: crypto.randomUUID(), messages: [] });

async function setup() {
    const ownerId = await createUser({ name: "Ada" });
    const editorId = await createUser({ name: "Sam" });
    const projects = apiAs(ownerId, "/projects", projectRoutes);
    const ownerTasks = apiAs(ownerId, "/tasks", taskRoutes);
    const shared = (await projects("POST", "", { name: "Our House" })).body.data;
    const own = (await projects("POST", "", { name: "Mine" })).body.data;
    const invite = (await apiAs(ownerId, "/lists", sharingRoutes)("POST", `/${shared.id}/invites`, { role: "edit" }))
        .body.data;
    await apiAs(editorId, "/lists", sharingRoutes)("POST", "/join", { token: tokenOf(invite.url) });
    const add = async (title: string, projectId: string) =>
        (await ownerTasks("POST", "", { title, orderIndex: 1, projectId, dueDate: "2030-03-04" })).body.data
            .id as string;
    const theirs = (await apiAs(editorId, "/projects", projectRoutes)("POST", "", { name: "Sam's" })).body.data;
    const env = {} as Env;
    return {
        shared,
        theirs,
        sharedTask: await add("Buy milk", shared.id),
        ownTask: await add("Pay rent", own.id),
        owner: taskTools(env, ownerId, ctx),
        editor: taskTools(env, editorId, ctx),
    };
}

const REMINDER = "2030-03-05T09:00:00+00:00";

describe("assistant edits across a shared list", () => {
    it("keeps a member's reminder and tags personal and refuses moving the task out", async () => {
        const { theirs: list, sharedTask, owner, editor } = await setup();
        const only = await call(editor.update_tasks, {
            taskIds: [sharedTask],
            patch: { reminderAt: REMINDER, addTagNames: ["errand"] },
        });
        expect(only).toEqual({ updated: 1 });
        const mine = await call(editor.get_task_detail, { taskId: sharedTask });
        expect(mine.task.reminderAt).toBeDefined();
        expect(mine.tags.map((t: { name: string }) => t.name)).toEqual(["errand"]);
        const theirs = await call(owner.get_task_detail, { taskId: sharedTask });
        expect(theirs.task.reminderAt).toBeUndefined();
        expect(theirs.tags).toEqual([]);

        const both = await call(editor.update_tasks, {
            taskIds: [sharedTask],
            patch: { title: "Buy oat milk", reminderAt: REMINDER },
        });
        expect(both).toEqual({ updated: 1 });
        expect((await call(owner.get_task_detail, { taskId: sharedTask })).task).toMatchObject({
            title: "Buy oat milk",
        });
        expect((await call(owner.get_task_detail, { taskId: sharedTask })).task.reminderAt).toBeUndefined();

        const moved = await call(editor.update_tasks, { taskIds: [sharedTask], patch: { projectId: list.id } });
        expect(moved).toMatchObject({ ok: false, code: "OWNER_ONLY" });
    });

    it("moves the owner's task into the shared list with its other changes, and copies it onto another day", async () => {
        const { shared, ownTask, owner, editor } = await setup();
        const moved = await call(owner.update_tasks, {
            taskIds: [ownTask],
            patch: { projectId: shared.id, priority: 2, said: { priority: "asap" }, reminderAt: REMINDER },
        });
        expect(moved).toEqual({ updated: 1 });
        const seen = await call(editor.get_task_detail, { taskId: ownTask });
        expect(seen.task).toMatchObject({ projectId: shared.id, shared: true, createdBy: "Ada" });
        expect(typeof seen.task.updatedAt).toBe("string");
        expect(seen.task.reminderAt).toBeUndefined();
        expect((await call(owner.get_task_detail, { taskId: ownTask })).task.reminderAt).toBeDefined();

        const stayed = await call(owner.update_tasks, { taskIds: [ownTask], patch: { projectId: shared.id } });
        expect(stayed).toEqual({ updated: 1 });

        const copied = await call(editor.duplicate_tasks, {
            tasks: [{ taskId: ownTask, title: "Pay rent again", targetDate: "2030-03-09" }],
        });
        expect(copied.created).toEqual([{ taskId: expect.any(String), title: "Pay rent again", from: ownTask }]);
        const copy = await call(owner.get_task_detail, { taskId: copied.created[0].taskId });
        expect(copy.task).toMatchObject({ projectId: shared.id, dueDate: "2030-03-09" });
    });
});
