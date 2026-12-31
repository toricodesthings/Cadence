import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { asSchema } from "ai";
import { apiAs } from "../../../../support/app";
import { asOwner, createUser, getTestDb, startTestDb } from "../../../../support/db";
vi.mock("../../../../../src/platform/db", async (orig) => ({
    ...(await orig<typeof import("../../../../../src/platform/db")>()),
    getDbClient: (await import("../../../../support/db")).getTestDb,
}));
import { taskRoutes } from "../../../../../src/domains/tasks/tasks.route";
import { projectRoutes } from "../../../../../src/domains/projects/projects.route";
import { subtaskRoutes } from "../../../../../src/domains/subtasks/subtasks.route";
import { noteRoutes } from "../../../../../src/domains/notes/notes.route";
import { inboxRoutes } from "../../../../../src/domains/inbox/inbox.route";
import { personalEventRoutes } from "../../../../../src/domains/personal-events/personal-events.route";
import { buildToolRegistry } from "../../../../../src/domains/ai/tools";
import { withRls } from "../../../../../src/platform/rls";
import { projects, taskSections } from "../../../../../src/db/schema";

let userId: string;
let call: (name: string, input: unknown, toolCallId?: string) => Promise<any>;
let api: ReturnType<typeof apiAs>;
let subApi: ReturnType<typeof apiAs>;

beforeAll(startTestDb);
beforeEach(async () => {
    userId = await createUser({ zone: "America/New_York" });
    api = apiAs(userId, "/tasks", taskRoutes);
    subApi = apiAs(userId, "", subtaskRoutes);
    const tools = buildToolRegistry({} as never, userId, {
        timezone: "America/New_York",
        currentDate: "2026-09-23T12:00:00Z",
        today: "2026-09-23",
    }) as any;
    let seq = 0;
    call = (name, input, toolCallId = `call_${++seq}`) => tools[name].execute(input, { toolCallId, messages: [] });
});

const allTasks = async () => (await api("GET", "?limit=100")).body.data as any[];
const steps = async (taskId: string) => (await subApi("GET", `/tasks/${taskId}/subtasks`)).body.data as any[];

describe("task order", () => {
    const listOrder = async (projectId: string) =>
        (await call("get_tasks", { projectId, sort: "list", limit: 50 })).tasks.map((t: any) => t.title);
    const newList = async () => (await call("create_project", { name: "Groceries" })).projectId as string;

    it("keeps a batch of 12 in the order given", async () => {
        const projectId = await newList();
        const titles = Array.from({ length: 12 }, (_, i) => `Step ${i + 1}`);
        await call("create_tasks", { tasks: titles.map((title) => ({ title, projectId })) });
        expect(await listOrder(projectId)).toEqual(titles);
    });

    it("keeps the order of a batch mixing plain and capture-made tasks, after what's there", async () => {
        const projectId = await newList();
        await call("create_tasks", { tasks: [{ title: "Existing", projectId }] });
        const inbox = apiAs(userId, "/inbox", inboxRoutes);
        const capture = (await inbox("POST", "", { rawText: "Milk" })).body.data.id;
        await call("create_tasks", {
            tasks: [
                { title: "Eggs", projectId },
                { title: "Milk", projectId, inboxItemId: capture },
                { title: "Bread", projectId },
            ],
        });
        expect(await listOrder(projectId)).toEqual(["Existing", "Eggs", "Milk", "Bread"]);
    });

    it("follows the newTaskPlacement setting, and an explicit spot", async () => {
        const projectId = await newList();
        const { created } = await call("create_tasks", {
            tasks: [
                { title: "A", projectId },
                { title: "B", projectId },
            ],
        });
        await asOwner((pg) =>
            pg.query(
                `UPDATE users SET settings = jsonb_set(settings, '{tasks}', '{"newTaskPlacement":"top"}') WHERE id = $1`,
                [userId],
            ),
        );
        await call("create_tasks", {
            tasks: [
                { title: "Top 1", projectId },
                { title: "Top 2", projectId },
            ],
        });
        expect(await listOrder(projectId)).toEqual(["Top 1", "Top 2", "A", "B"]);
        await call("create_tasks", { tasks: [{ title: "After A", projectId }], afterTaskId: created[0].taskId });
        expect(await listOrder(projectId)).toEqual(["Top 1", "Top 2", "A", "After A", "B"]);
    });

    it("refuses a spot for tasks bound for different lists", async () => {
        const projectId = await newList();
        const tools = buildToolRegistry({} as never, userId, {
            timezone: "America/New_York",
            currentDate: "2026-09-23T12:00:00Z",
            today: "2026-09-23",
        }) as any;
        const check = await asSchema(tools.create_tasks.inputSchema).validate!({
            tasks: [{ title: "One", projectId }, { title: "Two" }],
            to: "top",
        });
        expect(check.success).toBe(false);
    });

    it("reorder_tasks places tasks right after another", async () => {
        const projectId = await newList();
        const { created } = await call("create_tasks", {
            tasks: ["A", "B", "C"].map((title) => ({ title, projectId })),
        });
        await call("reorder_tasks", { taskIds: [created[2].taskId], afterTaskId: created[0].taskId });
        expect(await listOrder(projectId)).toEqual(["A", "C", "B"]);
    });
});

describe("get_projects counts and names", () => {
    it("counts open tasks per list and section, and puts an exact name first", async () => {
        const { projectId, sections } = await call("create_project", { name: "Cadence", sections: ["Now", "Empty"] });
        await call("create_project", { name: "Cadence notes" });
        await call("create_tasks", {
            tasks: [
                { title: "One", projectId, sectionId: sections[0].sectionId },
                { title: "Two", projectId },
            ],
        });
        const found = await call("get_projects", { query: "cadence" });
        expect(found.projects.map((p: any) => p.name)).toEqual(["Cadence", "Cadence notes"]);
        expect(found.projects[0]).toMatchObject({
            openTasks: 2,
            sections: [
                { name: "Now", openTasks: 1 },
                { name: "Empty", openTasks: 0 },
            ],
        });
    });
});

describe("list destinations", () => {
    it("finds and pages lists and empty sections beyond both caps, then places an image draft in the matching section", async () => {
        const { university, course } = await withRls(getTestDb(), userId, async (tx) => {
            const [university] = await tx
                .insert(projects)
                .values({ userId, name: "University Deadline", createdAt: "2000-01-01T00:00:00Z" })
                .returning();
            const others = await tx
                .insert(projects)
                .values(Array.from({ length: 50 }, (_, i) => ({ userId, name: `List ${i}` })))
                .returning();
            await tx.insert(taskSections).values(
                Array.from({ length: 205 }, (_, i) => ({
                    userId,
                    projectId: others[0].id,
                    name: `Other ${i}`,
                    orderIndex: -i - 1,
                })),
            );
            const sections = await tx
                .insert(taskSections)
                .values(
                    Array.from({ length: 205 }, (_, i) => ({
                        userId,
                        projectId: university.id,
                        name: i === 204 ? "COMP2000" : `Course ${i}`,
                        orderIndex: i,
                    })),
                )
                .returning();
            return { university, course: sections[204] };
        });
        const otherUser = await createUser();
        await apiAs(otherUser, "/projects", projectRoutes)("POST", "", { name: "University Private" });

        const first = await call("get_projects", {});
        expect(first).toMatchObject({ more: true, nextOffset: 50 });
        const last = await call("get_projects", { offset: first.nextOffset });
        expect(last.projects.map((p: any) => p.id)).toEqual([university.id]);
        expect(last.more).toBeUndefined();
        expect(new Set([...first.projects, ...last.projects].map((p: any) => p.id)).size).toBe(51);

        const found = await call("get_projects", { query: "university" });
        expect(found.projects).toHaveLength(1);
        expect(found.projects[0].sections).toHaveLength(200);
        expect(found.projects[0].sections[0].name).toBe("Course 0");
        expect(found.projects[0].partial).toBe(true);
        const focused = await call("get_projects", { projectId: university.id });
        expect(focused).toMatchObject({ more: true, nextOffset: 200 });
        const tail = await call("get_projects", { projectId: university.id, offset: focused.nextOffset });
        expect(tail.projects[0].sections).toHaveLength(5);
        expect(tail.more).toBeUndefined();
        const matched = await call("get_projects", { projectId: university.id, sectionQuery: "comp2000" });
        expect(matched.projects[0].sections).toEqual([{ id: course.id, name: "COMP2000", openTasks: 0 }]);
        expect((await call("get_projects", { query: "%" })).projects).toEqual([]);
        expect(
            (await call("get_projects", { projectId: university.id, sectionQuery: "_" })).projects[0].sections,
        ).toEqual([]);

        const { created } = await call("create_tasks", {
            tasks: [
                {
                    title: "Assignment",
                    dueDate: "2026-10-22",
                    projectId: university.id,
                    sectionId: course.id,
                    fromImage: { title: "Assignment", dueDate: "Oct 22" },
                },
            ],
        });
        expect((await api("GET", `/${created[0].taskId}`)).body.data).toMatchObject({
            projectId: university.id,
            sectionId: course.id,
            dueDate: "2026-10-22",
            scheduledStart: null,
        });
        expect((await call("get_task_detail", { taskId: created[0].taskId })).task.sectionId).toBe(course.id);
        expect((await call("get_tasks", { projectId: university.id })).tasks[0].sectionId).toBe(course.id);
    });

    it("rejects wrong-list sections atomically and keeps moves consistent", async () => {
        const { a, b, section } = await withRls(getTestDb(), userId, async (tx) => {
            const [a, b] = await tx
                .insert(projects)
                .values([
                    { userId, name: "A" },
                    { userId, name: "B" },
                ])
                .returning();
            const [section] = await tx
                .insert(taskSections)
                .values({ userId, projectId: a.id, name: "COMP2000", orderIndex: 0 })
                .returning();
            return { a, b, section };
        });
        for (const projectId of [b.id, undefined, null]) {
            expect(
                await call("create_tasks", {
                    tasks: [{ title: "Fine" }, { title: "Wrong", projectId, sectionId: section.id }],
                }),
            ).toMatchObject({ ok: false, error: expect.stringContaining("Section does not belong") });
            expect(await allTasks()).toEqual([]);
        }
        const { created } = await call("create_tasks", {
            tasks: [{ title: "Essay", projectId: a.id, sectionId: section.id }],
        });
        const taskIds = [created[0].taskId];
        expect(await call("update_tasks", { taskIds, patch: { projectId: a.id } })).toEqual({ updated: 1 });
        expect((await allTasks())[0].sectionId).toBe(section.id);
        expect(
            await call("update_tasks", { taskIds, patch: { projectId: b.id, sectionId: section.id } }),
        ).toMatchObject({ ok: false });
        expect((await allTasks())[0]).toMatchObject({ projectId: a.id, sectionId: section.id });
        expect(await call("update_tasks", { taskIds, patch: { projectId: b.id } })).toEqual({ updated: 1 });
        expect((await allTasks())[0]).toMatchObject({ projectId: b.id, sectionId: null });
        expect(await call("update_tasks", { taskIds, patch: { sectionId: section.id } })).toMatchObject({ ok: false });
        expect(await call("update_tasks", { taskIds, patch: { projectId: a.id, sectionId: section.id } })).toEqual({
            updated: 1,
        });
        expect(await call("update_tasks", { taskIds, patch: { projectId: null } })).toEqual({ updated: 1 });
        expect((await allTasks())[0]).toMatchObject({ projectId: null, sectionId: null });
    });

    it("allows unscoped sections only without a list and rejects another user's section", async () => {
        const otherUser = await createUser();
        const [foreign] = await withRls(getTestDb(), otherUser, (tx) =>
            tx.insert(taskSections).values({ userId: otherUser, name: "Private", orderIndex: 0 }).returning(),
        );
        const [unscoped] = await withRls(getTestDb(), userId, (tx) =>
            tx.insert(taskSections).values({ userId, name: "General", orderIndex: 0 }).returning(),
        );
        expect(await call("create_tasks", { tasks: [{ title: "Wrong", sectionId: foreign.id }] })).toMatchObject({
            ok: false,
        });
        expect(await allTasks()).toEqual([]);
        const { created } = await call("create_tasks", { tasks: [{ title: "General task", sectionId: unscoped.id }] });
        expect((await api("GET", `/${created[0].taskId}`)).body.data).toMatchObject({
            projectId: null,
            sectionId: unscoped.id,
        });
        const { projectId } = await call("create_project", { name: "New list" });
        expect(
            await call("update_tasks", { taskIds: [created[0].taskId], patch: { projectId, sectionId: unscoped.id } }),
        ).toMatchObject({ ok: false });
    });
});

describe("create_tasks", () => {
    it("creates 20 tasks of 30 steps each in one go, steps in order", async () => {
        const drafts = Array.from({ length: 20 }, (_, t) => ({
            title: `Task ${t}`,
            subtasks: Array.from({ length: 30 }, (_, s) => `Step ${s}`),
        }));

        const { created } = await call("create_tasks", { tasks: drafts });

        expect(created).toHaveLength(20);
        expect(created[0].subtaskIds).toHaveLength(30);
        expect(await allTasks()).toHaveLength(20);
        expect((await steps(created[19].taskId)).map((s) => s.title)).toEqual(drafts[19].subtasks);
    });

    it("creates nothing when one task names another user's list", async () => {
        const otherId = await createUser();
        const theirs = (await apiAs(otherId, "/projects", projectRoutes)("POST", "", { name: "Theirs" })).body.data;

        const result = await call("create_tasks", {
            tasks: [
                { title: "Fine", subtasks: ["a"] },
                { title: "Sneaky", projectId: theirs.id },
            ],
        });

        expect(result).toMatchObject({ ok: false, error: expect.stringContaining("Nothing was changed") });
        expect(await allTasks()).toHaveLength(0);
    });

    it("reads a clock time as timed and a bare date as all-day, marks Fixed blocks, and writes the note", async () => {
        const { created } = await call("create_tasks", {
            tasks: [
                {
                    title: "Class",
                    scheduledStart: "2026-09-24T09:00:00-04:00",
                    scheduledEnd: "2026-09-24T10:00:00-04:00",
                    fixed: true,
                    recurrenceRule: "FREQ=WEEKLY",
                },
                { title: "Essay", dueDate: "2026-10-03", note: "Three sources." },
            ],
        });
        const [klass, essay] = await Promise.all(
            created.map(async (c: any) => (await api("GET", `/${c.taskId}`)).body.data),
        );
        const note = (await apiAs(userId, "", noteRoutes)("GET", `/tasks/${essay.id}/note`)).body.data;

        expect(klass).toMatchObject({ interactionMode: "timetable", zone: "America/New_York" });
        expect(essay).toMatchObject({ dueDate: "2026-10-03", scheduledStart: null });
        expect(note.body).toBe("Three sources.");
    });

    it("leaves an ended Fixed block out of the assistant's reads", async () => {
        const block = (title: string, day: string) => ({
            title,
            fixed: true,
            scheduledStart: `${day}T09:00:00-04:00`,
            scheduledEnd: `${day}T10:00:00-04:00`,
        });
        const { created } = await call("create_tasks", {
            tasks: [block("Sat exam", "2026-09-22"), block("Next exam", "2026-09-24")],
        });
        const window = await call("get_schedule_window", { start: "2026-09-21", end: "2026-09-25" });

        expect(window.tasks.map((t: any) => t.title)).toEqual(["Next exam"]);
        expect(await call("get_task_detail", { taskId: created[0].taskId })).toMatchObject({ ok: false });
        expect(await allTasks()).toHaveLength(2);
    });

    it("runs once per tool call: a replayed call writes nothing new and returns the same ids", async () => {
        const input = { tasks: [{ title: "Once" }] };
        const first = await call("create_tasks", input, "call_same");
        const replay = await call("create_tasks", input, "call_same");

        expect(replay).toEqual({ ...first, deduped: true });
        expect(await allTasks()).toHaveLength(1);
    });
});

describe("edit_subtasks", () => {
    it("adds after the last step, ticks, renames and removes in one go", async () => {
        const { created } = await call("create_tasks", {
            tasks: [{ title: "Trip", subtasks: ["Book", "Pack", "Go"] }],
        });
        const [book, pack, go] = created[0].subtaskIds;

        const result = await call("edit_subtasks", {
            taskId: created[0].taskId,
            add: ["Come home"],
            update: [
                { subtaskId: book, isComplete: true },
                { subtaskId: pack, title: "Pack light" },
            ],
            remove: [{ subtaskId: go, title: "Go" }],
        });

        expect(result).toMatchObject({ added: [expect.any(String)], updated: 2, removed: 1 });
        expect((await steps(created[0].taskId)).map((s) => [s.title, s.isComplete])).toEqual([
            ["Book", true],
            ["Pack light", false],
            ["Come home", false],
        ]);
    });

    it("changes nothing when one subtask belongs to another task", async () => {
        const { created } = await call("create_tasks", {
            tasks: [
                { title: "A", subtasks: ["a1"] },
                { title: "B", subtasks: ["b1"] },
            ],
        });
        const [a, b] = created;

        const result = await call("edit_subtasks", {
            taskId: a.taskId,
            add: ["a2"],
            remove: [{ subtaskId: b.subtaskIds[0], title: "b1" }],
        });

        expect(result).toMatchObject({ ok: false });
        expect((await steps(a.taskId)).map((s) => s.title)).toEqual(["a1"]);
        expect((await steps(b.taskId)).map((s) => s.title)).toEqual(["b1"]);
    });
});

describe("update_tasks, set_task_state, delete_tasks", () => {
    it("moves several tasks into a list and tags them without reading their tags first", async () => {
        const list = (await apiAs(userId, "/projects", projectRoutes)("POST", "", { name: "Work" })).body.data;
        const tag = (await call("create_tag", { name: "q4" })).tagId;
        const { created } = await call("create_tasks", { tasks: [{ title: "One" }, { title: "Two" }] });
        const ids = created.map((c: any) => c.taskId);

        expect(await call("update_tasks", { taskIds: ids, patch: { projectId: list.id, addTagIds: [tag] } })).toEqual({
            updated: 2,
        });
        const rows = await allTasks();
        expect(rows.every((row) => row.projectId === list.id && row.tagIds.includes(tag))).toBe(true);

        await call("update_tasks", { taskIds: [ids[0]], patch: { removeTagIds: [tag] } });
        expect((await allTasks()).find((row) => row.id === ids[0]).tagIds).toEqual([]);
    });

    it("refuses a stale note version and a whole rewrite of a long note, but adds to it", async () => {
        const { created } = await call("create_tasks", { tasks: [{ title: "Notes", note: "x".repeat(1_200) }] });
        const taskId = created[0].taskId;

        expect(
            await call("update_tasks", { taskIds: [taskId], patch: { note: "short", noteVersion: 1 } }),
        ).toMatchObject({ ok: false, code: "NOTE_TOO_LONG", status: 400 });
        expect(
            await call("update_tasks", { taskIds: [taskId], patch: { appendNote: "More", noteVersion: 0 } }),
        ).toMatchObject({
            ok: false,
            error: expect.stringContaining("modified"),
        });
        expect(
            await call("update_tasks", { taskIds: [taskId], patch: { appendNote: "More", noteVersion: 1 } }),
        ).toEqual({ updated: 1 });
        const note = (await apiAs(userId, "", noteRoutes)("GET", `/tasks/${taskId}/note`)).body.data;
        expect(note.body.endsWith("\nMore")).toBe(true);
    });

    it("puts tasks on hold, sends them to Trash, and deletes for good", async () => {
        const { created } = await call("create_tasks", {
            tasks: [{ title: "Hold" }, { title: "Trash" }, { title: "Gone" }],
        });
        const [hold, trash, gone] = created.map((c: any) => c.taskId);

        await call("set_task_state", { taskIds: [hold], state: "WAITING", waitingOn: "Maya" });
        await call("set_task_state", { taskIds: [trash], state: "ARCHIVED" });
        expect(await call("delete_tasks", { tasks: [{ taskId: gone, title: "Gone" }] })).toEqual({ deleted: 1 });

        const rows = await allTasks();
        expect(rows.find((row) => row.id === hold)).toMatchObject({ state: "WAITING", waitingOn: "Maya" });
        expect(rows.find((row) => row.id === trash)).toMatchObject({ state: "ARCHIVED" });
        expect(rows.find((row) => row.id === gone)).toBeUndefined();
    });
});

describe("captures", () => {
    const inbox = () => apiAs(userId, "/inbox", inboxRoutes);
    const capture = async (rawText: string) => (await inbox()("POST", "", { rawText })).body.data.id as string;

    it("places several captures at once, each in its own list and section, tagged by name, never adding a date it wasn't given", async () => {
        const [rent, paper] = [await capture("pay rent friday"), await capture("essay draft")];
        const { projectId, sections } = await call("create_project", { name: "School", sections: ["Essays", "Labs"] });
        const { created } = await call("create_tasks", {
            tasks: [
                {
                    inboxItemId: rent,
                    title: "Pay rent",
                    subtasks: ["Log in to bank"],
                    note: "Landlord's new account.",
                    tagNames: ["Money"],
                },
                {
                    inboxItemId: paper,
                    title: "Essay draft",
                    projectId,
                    sectionId: sections[0].sectionId,
                    tagNames: ["money", "School"],
                },
            ],
        });

        const [rentTask, paperTask] = await Promise.all(
            created.map(async (c: any) => (await api("GET", `/${c.taskId}`)).body.data),
        );
        expect(rentTask).toMatchObject({ title: "Pay rent", dueDate: null, scheduledStart: null, projectId: null });
        expect(paperTask).toMatchObject({ projectId, sectionId: sections[0].sectionId });
        expect(paperTask.tagIds).toHaveLength(2);
        expect(paperTask.tagIds).toContain(rentTask.tagIds[0]);
        expect((await steps(rentTask.id)).map((s) => s.title)).toEqual(["Log in to bank"]);
        expect((await call("get_inbox_items", {})).items).toEqual([]);
        expect(
            (await call("get_inbox_items", { includeProcessed: true })).items.map((i: any) => i.taskId).sort(),
        ).toEqual(created.map((c: any) => c.taskId).sort());
    });

    it("keeps, discards, ticks off, edits and restores captures, then deletes one for good", async () => {
        const [note, junk, done, placed] = [
            await capture("book idea"),
            await capture("junk"),
            await capture("call mum"),
            await capture("buy milk"),
        ];
        const { created } = await call("create_tasks", { tasks: [{ inboxItemId: placed, title: "Buy milk" }] });

        const { results } = await call("update_captures", {
            items: [
                { inboxItemId: note, action: "note", text: "Book idea: a lighthouse" },
                { inboxItemId: junk, action: "discard" },
                { inboxItemId: done, action: "done" },
                { inboxItemId: placed, action: "new" },
            ],
        });
        expect(results.map((r: any) => r.status)).toEqual(["kept", "discarded", "done", "clarifying"]);
        const completed = (await api("GET", `/${results[2].taskId}`)).body.data;
        expect(completed).toMatchObject({ title: "call mum", state: "COMPLETE", origin: "thought" });
        expect((await api("GET", `/${created[0].taskId}`)).body.data.state).toBe("ARCHIVED");

        const open = (await call("get_inbox_items", {})).items;
        expect(open.map((i: any) => [i.rawText, i.isNote])).toEqual([
            ["buy milk", false],
            ["Book idea: a lighthouse", true],
        ]);

        expect(await call("delete_captures", { items: [{ inboxItemId: junk, text: "junk" }] })).toEqual({ deleted: 1 });
        expect((await call("get_inbox_items", { includeProcessed: true })).items.map((i: any) => i.id)).not.toContain(
            junk,
        );
        expect((await call("update_captures", { items: [{ inboxItemId: junk, action: "note" }] })).ok).toBe(false);
    });

    it("pages captures past the cap", async () => {
        for (let i = 0; i < 7; i++) await capture(`thought ${i}`);
        const first = await call("get_inbox_items", { limit: 5 });
        expect(first).toMatchObject({ more: true, nextOffset: 5 });
        const rest = await call("get_inbox_items", { limit: 5, offset: first.nextOffset });
        expect(rest.items).toHaveLength(2);
        expect(rest.more).toBeUndefined();
    });
});

describe("events and routine emoji", () => {
    it("adds, reads, changes and deletes events in the user's table, and only theirs", async () => {
        const eventsApi = apiAs(userId, "/personal-events", personalEventRoutes);
        const { id: eventId } = await call("save_event", {
            patch: { label: "Mom's birthday", monthDay: "03-14", emoji: "🎂", startedOn: "1966-03-14" },
        });
        await call("save_event", { patch: { label: "Anniversary", monthDay: "09-30" } });
        await call("save_event", { patch: { label: "Dup", monthDay: "01-01" } }, "fixed");
        await call("save_event", { patch: { label: "Dup", monthDay: "01-01" } }, "fixed");

        const { events } = await call("get_events", {});
        expect(events.map((e: any) => e.label)).toEqual(["Anniversary", "Dup", "Mom's birthday"]);
        expect(events[0]).toMatchObject({ next: "2026-09-30", daysUntil: 7 });
        expect(events[2]).toMatchObject({ id: eventId, emoji: "🎂", next: "2027-03-14", years: 61 });

        expect(
            await call("save_event", { eventId, patch: { emoji: "🌷", notify: false, color: "rose" } }),
        ).toMatchObject({ emoji: "🌷", notify: false, color: "rose", label: "Mom's birthday" });
        expect(await call("delete_event", { eventId })).toEqual({ deleted: "Mom's birthday" });
        const items = (await eventsApi("GET", "")).body.data;
        expect(items.map((e: any) => e.label)).toEqual(["Anniversary", "Dup"]);
        expect(items[0]).toMatchObject({ emoji: null, notify: true, startedOn: null });

        expect((await call("save_event", { eventId, patch: { label: "x" } })).ok).toBe(false);
        const prefixed = await call("save_event", { eventId: items[0].id.slice(0, 8), patch: { label: "x" } });
        expect(prefixed.ok).toBe(false);
        const unknown = await call("save_event", {
            eventId: "01970000-0000-7000-8000-000000000009",
            patch: { label: "x" },
        });
        expect(unknown.ok).toBe(false);
        expect((await eventsApi("GET", "")).body.data.map((e: any) => e.label)).toEqual(["Anniversary", "Dup"]);
        for (let i = 0; i < 60; i++) await call("save_event", { patch: { label: `E${i}`, monthDay: "02-03" } });
        expect((await eventsApi("GET", "")).body.data).toHaveLength(62);
        const other = await createUser();
        const otherTools = buildToolRegistry({} as never, other, {
            timezone: "UTC",
            currentDate: "2026-09-23T12:00:00Z",
            today: "2026-09-23",
        }) as any;
        expect((await otherTools.get_events.execute({}, { toolCallId: "o1", messages: [] })).events).toEqual([]);
    });

    it("creates a routine, changes it keeping step ids, pauses, archives, and never touches another user's", async () => {
        const { habitId } = await call("create_habit", {
            title: "Stretch",
            recurrenceRule: "FREQ=WEEKLY;BYDAY=MO,WE,FR",
            targetTime: "21:30",
            emoji: "🧘",
            steps: ["Neck", "Hips"],
        });
        const [created] = (await call("get_habits", {})).habits;
        expect(created).toMatchObject({
            id: habitId,
            emoji: "🧘",
            targetTime: "21:30",
            recurrenceRule: "FREQ=WEEKLY;BYDAY=MO,WE,FR",
        });
        const [neck] = created.steps;

        await call("update_habit", {
            habitId,
            patch: { emoji: null, targetTime: null, steps: [{ id: neck.id, title: "Neck rolls" }, { title: "Back" }] },
        });
        const [changed] = (await call("get_habits", {})).habits;
        expect(changed.emoji).toBeUndefined();
        expect(changed.targetTime).toBeUndefined();
        expect(changed.steps.map((s: any) => s.title)).toEqual(["Neck rolls", "Back"]);
        expect(changed.steps[0].id).toBe(neck.id);

        await call("update_habit", { habitId, patch: { pausedUntil: "2026-09-30" } });
        expect((await call("get_habits", {})).habits[0].paused).toBe(true);
        await call("update_habit", { habitId, patch: { archived: true } });
        expect((await call("get_habits", {})).habits).toEqual([]);

        const other = await createUser();
        const otherTools = buildToolRegistry({} as never, other, {
            timezone: "UTC",
            currentDate: "2026-09-23T12:00:00Z",
            today: "2026-09-23",
        }) as any;
        expect(
            (
                await otherTools.update_habit.execute(
                    { habitId, patch: { title: "Mine" } },
                    { toolCallId: "o2", messages: [] },
                )
            ).ok,
        ).toBe(false);
    });
});

describe("sections", () => {
    it("adds sections in order, sorts tasks in and out, renames, reorders, and deletes keeping the tasks", async () => {
        const { projectId } = await call("create_project", { name: "Semester" });
        await call("create_sections", { projectId, names: ["Existing"] });
        const { sections } = await call("create_sections", { projectId, names: ["Readings", "Labs"] });
        const [readings, labs] = sections.map((s: any) => s.sectionId);
        const { created } = await call("create_tasks", {
            tasks: [
                { title: "Ch 1", projectId },
                { title: "Lab 1", projectId },
            ],
        });
        const [ch1, lab1] = created.map((t: any) => t.taskId);

        await call("update_tasks", { taskIds: [ch1], patch: { sectionId: readings } });
        await call("update_tasks", { taskIds: [lab1], patch: { sectionId: labs } });
        await call("update_tasks", { taskIds: [ch1], patch: { sectionId: labs } });
        await call("update_tasks", { taskIds: [ch1], patch: { sectionId: null } });
        expect((await api("GET", `/${ch1}`)).body.data.sectionId).toBeNull();

        await call("update_section", { sectionId: labs, name: "Lab work", position: 1 });
        const names = async () =>
            (await call("get_projects", { projectId })).projects[0].sections.map((s: any) => s.name);
        expect(await names()).toEqual(["Lab work", "Existing", "Readings"]);
        await call("update_section", { sectionId: labs, position: 99 });
        expect(await names()).toEqual(["Existing", "Readings", "Lab work"]);

        expect(await call("delete_section", { sectionId: labs })).toEqual({ deleted: "Lab work", tasksUnsectioned: 1 });
        expect((await api("GET", `/${lab1}`)).body.data).toMatchObject({ projectId, sectionId: null });
        expect(await names()).toEqual(["Existing", "Readings"]);
    });

    it("never touches another user's list or section", async () => {
        const { projectId } = await call("create_project", { name: "Mine" });
        const { sections } = await call("create_sections", { projectId, names: ["A"] });
        const other = await createUser();
        const otherTools = buildToolRegistry({} as never, other, {
            timezone: "UTC",
            currentDate: "2026-09-23T12:00:00Z",
            today: "2026-09-23",
        }) as any;
        const run = (name: string, input: unknown) =>
            otherTools[name].execute(input, { toolCallId: `o-${name}`, messages: [] });
        expect((await run("create_sections", { projectId, names: ["X"] })).ok).toBe(false);
        expect((await run("update_section", { sectionId: sections[0].sectionId, name: "X" })).ok).toBe(false);
        expect((await run("delete_section", { sectionId: sections[0].sectionId })).ok).toBe(false);
        expect((await call("get_projects", { projectId })).projects[0].sections.map((s: any) => s.name)).toEqual(["A"]);
    });
});
