import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { apiAs } from "../../support/app";
import { asOwner, createUser, getTestDb, startTestDb } from "../../support/db";

vi.mock("../../../src/platform/db", async () => ({ getDbClient: (await import("../../support/db")).getTestDb }));

import { habitLogSteps } from "../../../src/db/schema";
import * as rls from "../../../src/platform/rls";
import * as service from "../../../src/domains/habits/habits.service";
import { habitRoutes } from "../../../src/domains/habits/habits.route";
import { tagRoutes } from "../../../src/domains/tags/tags.route";

function day(offset = 0) {
    return new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
}

let habits: ReturnType<typeof apiAs>;
let tags: ReturnType<typeof apiAs>;
let otherHabits: ReturnType<typeof apiAs>;
let userId: string;

const setZone = (zone: string) =>
    asOwner((pg) => pg.query("UPDATE users SET time_zone = $2 WHERE id = $1", [userId, zone]));

beforeAll(startTestDb);
beforeEach(async () => {
    userId = await createUser();
    habits = apiAs(userId, "/habits", habitRoutes);
    tags = apiAs(userId, "/tags", tagRoutes);
    otherHabits = apiAs(await createUser(), "/habits", habitRoutes);
});

async function create(body: Record<string, unknown> = {}, client = habits) {
    const res = await client("POST", "", { title: "Stretch", recurrenceRule: "FREQ=DAILY", ...body });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body.data;
}

async function backdate(habitId: string, days: number) {
    await asOwner((pg) =>
        pg.query("UPDATE habits SET created_at = created_at - make_interval(days => $2) WHERE id = $1", [
            habitId,
            days,
        ]),
    );
}

const resolve = (id: string, targetDate: string, status: string) =>
    habits("POST", `/${id}/resolve`, { targetDate, status });

describe("creating and listing habits", () => {
    it("guards writes, old stored rules, and streak updates while allowing repair", async () => {
        const rejected = await habits("POST", "", { title: "Dense", recurrenceRule: "FREQ=SECONDLY" });
        expect(rejected.status).toBe(400);
        expect(rejected.body.error.code).toBe("INVALID_RECURRENCE_RULE");
        const habit = await create();
        expect((await habits("PATCH", `/${habit.id}`, { recurrenceRule: "FREQ=DAILY;INTERVAL=-1" })).status).toBe(400);
        await asOwner((pg) =>
            pg.query("UPDATE habits SET recurrence_rule = $2 WHERE id = $1", [habit.id, "FREQ=SECONDLY"]),
        );

        const read = await habits("GET", `/weekly?start=${day()}&end=${day(6)}`);
        expect(read.status).toBe(400);
        expect(read.body.error.code).toBe("INVALID_RECURRENCE_RULE");
        expect((await resolve(habit.id, day(), "COMPLETED")).status).toBe(400);
        expect((await habits("PATCH", `/${habit.id}`, { recurrenceRule: "FREQ=DAILY" })).status).toBe(200);
        expect((await resolve(habit.id, day(), "COMPLETED")).status).toBe(200);
        expect((await habits("GET", `/weekly?start=${day()}&end=${day(6)}`)).body.data[0].logs).toHaveLength(7);
    });

    it("creates a habit with DB defaults and its tags", async () => {
        const { body: tag } = await tags("POST", "", { name: "health" });

        const habit = await create({ tagIds: [tag.data.id] });

        expect(habit).toMatchObject({
            title: "Stretch",
            archived: false,
            currentStreak: 0,
            totalCompletions: 0,
            tagIds: [tag.data.id],
        });
    });

    it("refuses another user's tag", async () => {
        const theirTag = (await apiAs(await createUser(), "/tags", tagRoutes)("POST", "", { name: "x" })).body.data;

        expect(
            (await habits("POST", "", { title: "T", recurrenceRule: "FREQ=DAILY", tagIds: [theirTag.id] })).status,
        ).toBe(404);
    });

    it("lists active habits by default and archived ones on request, for the caller only", async () => {
        await create({ title: "Active" });
        const archived = await create({ title: "Old" });
        await habits("PATCH", `/${archived.id}`, { archived: true });
        await create({ title: "Theirs" }, otherHabits);

        expect((await habits("GET", "")).body.data.map((h: any) => h.title)).toEqual(["Active"]);
        expect((await habits("GET", "?archived=true")).body.data.map((h: any) => h.title)).toEqual(["Old"]);
    });
});

describe("updating habits", () => {
    it("archiving leaves colour and reminder untouched (regression: partial update reset them)", async () => {
        const habit = await create({ colorAccent: "emerald", reminderEnabled: true });

        const { body } = await habits("PATCH", `/${habit.id}`, { archived: true });

        expect(body.data).toMatchObject({ archived: true, colorAccent: "emerald", reminderEnabled: true });
    });

    it("replaces the tag set when tagIds is sent and keeps it when omitted", async () => {
        const [a, b] = [
            (await tags("POST", "", { name: "a" })).body.data,
            (await tags("POST", "", { name: "b" })).body.data,
        ];
        const habit = await create({ tagIds: [a.id] });

        expect((await habits("PATCH", `/${habit.id}`, { tagIds: [b.id] })).body.data.tagIds).toEqual([b.id]);
        expect((await habits("PATCH", `/${habit.id}`, { title: "Renamed" })).body.data.tagIds).toEqual([b.id]);
    });

    it("accepts the updatedAt it served as expectedUpdatedAt, and rejects a stale one with 409", async () => {
        const habit = await create();
        const { body: fresh } = await habits("GET", `/${habit.id}`);

        expect(
            (await habits("PATCH", `/${habit.id}`, { title: "A", expectedUpdatedAt: fresh.data.updatedAt })).status,
        ).toBe(200);
        expect(
            (await habits("PATCH", `/${habit.id}`, { title: "B", expectedUpdatedAt: fresh.data.updatedAt })).status,
        ).toBe(409);
    });

    it("treats another user's habit as not found for read, update, and delete, and never syncs tags onto it", async () => {
        const theirs = await create({ title: "Theirs" }, otherHabits);
        const { body: myTag } = await tags("POST", "", { name: "mine" });

        expect((await habits("GET", `/${theirs.id}`)).status).toBe(404);
        expect((await habits("PATCH", `/${theirs.id}`, { title: "hijacked", tagIds: [myTag.data.id] })).status).toBe(
            404,
        );
        expect((await habits("DELETE", `/${theirs.id}`)).status).toBe(404);
        expect((await otherHabits("GET", `/${theirs.id}`)).body.data.title).toBe("Theirs");
        const linked = await asOwner(
            async (pg) =>
                (await pg.query("SELECT count(*)::int n FROM habit_tags WHERE habit_id = $1", [theirs.id])).rows[0],
        );
        expect(linked).toEqual({ n: 0 });
    });
});

describe("a shared routine's log rows", () => {
    it("are readable with the log and writable only by whoever logged it", async () => {
        const habit = await create({ steps: [{ id: "a", title: "A" }] });
        await habits("POST", `/${habit.id}/resolve`, {
            targetDate: day(),
            status: "PENDING",
            stepStatus: { a: "COMPLETED" },
        });
        const member = await createUser();
        await asOwner((pg) =>
            pg.query("INSERT INTO routine_members (habit_id, user_id, role) VALUES ($1, $2, 'edit')", [
                habit.id,
                member,
            ]),
        );
        const as = <T>(user: string, fn: Parameters<typeof rls.withRls<T>>[2]) => rls.withRls(getTestDb(), user, fn);
        const rows = (user: string) => as(user, (tx) => tx.select().from(habitLogSteps));
        const stranger = await createUser();

        expect(await rows(member)).toHaveLength(1);
        expect(await rows(stranger)).toHaveLength(0);
        await as(member, (tx) => tx.delete(habitLogSteps));
        expect(await rows(userId)).toHaveLength(1);
        await as(userId, (tx) => tx.delete(habitLogSteps));
        expect(await rows(userId)).toHaveLength(0);
    });
});

describe("resolving occurrences", () => {
    it("a streak ends once a past due day goes unlogged, with no new check-in (regression 2.3.1)", async () => {
        const habit = await create();
        await backdate(habit.id, 10);
        for (const offset of [-3, -2, -1]) await resolve(habit.id, day(offset), "COMPLETED");
        const streakOf = async () => [
            (await habits("GET", "")).body.data.find((h: { id: string }) => h.id === habit.id).currentStreak,
            (await habits("GET", `/${habit.id}`)).body.data.currentStreak,
            (await habits("GET", `/weekly?start=${day(-5)}&end=${day()}`)).body.data.find(
                (h: { id: string }) => h.id === habit.id,
            ).currentStreak,
        ];
        expect(await streakOf()).toEqual([3, 3, 3]);

        await asOwner((pg) =>
            pg.query("DELETE FROM habit_logs WHERE habit_id = $1 AND target_date = $2", [habit.id, day(-1)]),
        );
        expect(await streakOf()).toEqual([0, 0, 0]);

        await resolve(habit.id, day(-1), "COMPLETED");
        expect(await streakOf()).toEqual([3, 3, 3]);
    });

    it("un-checking today after a missed yesterday drops to 0 (regression 2.3.1)", async () => {
        const habit = await create();
        await backdate(habit.id, 10);
        await resolve(habit.id, day(-3), "COMPLETED");
        await resolve(habit.id, day(), "COMPLETED");
        const undone = await resolve(habit.id, day(), "PENDING");
        expect(undone.body.data.habit.currentStreak).toBe(0);
    });

    it("completing today starts a streak; skipping it instead moves the count; clearing removes the log", async () => {
        const habit = await create();

        const done = await resolve(habit.id, day(), "COMPLETED");
        expect(done.status).toBe(200);
        expect(done.body.data.habit).toMatchObject({
            currentStreak: 1,
            longestStreak: 1,
            totalCompletions: 1,
        });
        expect(done.body.data.log).toMatchObject({ status: "COMPLETED", targetDate: day() });

        expect((await resolve(habit.id, day(), "SKIPPED")).body.data.habit).toMatchObject({
            currentStreak: 0,
            totalCompletions: 0,
        });

        expect((await resolve(habit.id, day(), "PENDING")).body.data.habit).toMatchObject({
            totalCompletions: 0,
        });
        const logs = await asOwner(
            async (pg) =>
                (await pg.query("SELECT count(*)::int n FROM habit_logs WHERE habit_id = $1", [habit.id])).rows[0],
        );
        expect(logs).toEqual({ n: 0 });
    });

    it("steps: a partial day stays pending and kept, every step settled completes it, un-ticking reopens it", async () => {
        const habit = await create({
            steps: [
                { id: "water", title: "Water" },
                { id: "stretch", title: "Stretch" },
            ],
        });
        const steps = (stepStatus: Record<string, string>) =>
            habits("POST", `/${habit.id}/resolve`, { targetDate: day(), status: "PENDING", stepStatus });

        const partial = await steps({ water: "COMPLETED" });
        expect(partial.body.data.log).toMatchObject({ status: "PENDING", stepStatus: { water: "COMPLETED" } });
        expect(partial.body.data.habit).toMatchObject({ totalCompletions: 0, currentStreak: 0 });

        const all = await steps({ water: "COMPLETED", stretch: "SKIPPED" });
        expect(all.body.data.log.status).toBe("COMPLETED");
        expect(all.body.data.habit).toMatchObject({ totalCompletions: 1, currentStreak: 1 });

        const reopened = await steps({ stretch: "SKIPPED" });
        expect(reopened.body.data.log).toMatchObject({ status: "PENDING", stepStatus: { stretch: "SKIPPED" } });
        expect(reopened.body.data.habit).toMatchObject({ totalCompletions: 0, currentStreak: 0 });

        const { body } = await habits("GET", `/weekly?start=${day()}&end=${day()}`);
        expect(body.data[0].logs[0]).toMatchObject({ status: "PENDING", stepStatus: { stretch: "SKIPPED" } });

        expect((await steps({})).body.data.log.status).toBe("PENDING");
        const logs = await asOwner(
            async (pg) =>
                (await pg.query("SELECT count(*)::int n FROM habit_logs WHERE habit_id = $1", [habit.id])).rows[0],
        );
        expect(logs).toEqual({ n: 0 });
    });

    it("set times: each time is recorded on its own, 3 of 3 alone completes the day, a whole-day tap is refused", async () => {
        const habit = await create({ title: "Medication", times: ["08:00", "14:00", "20:00"], reminderEnabled: true });
        const mark = (time: string, status: string, at?: string) =>
            habits("POST", `/${habit.id}/resolve`, { targetDate: day(), status, time, ...(at && { at }) });

        const first = await mark("08:00", "COMPLETED", "2026-10-08T12:07:00.000Z");
        expect(first.body.data.log).toMatchObject({
            status: "PENDING",
            timeMarks: { "08:00": { status: "COMPLETED", at: "2026-10-08T12:07:00.000Z" } },
        });
        const second = await mark("14:00", "COMPLETED");
        expect(second.body.data.log.status).toBe("PENDING");
        expect(Object.keys(second.body.data.log.timeMarks)).toEqual(["08:00", "14:00"]);
        expect(second.body.data.log.timeMarks["08:00"].at).toBe("2026-10-08T12:07:00.000Z");

        const replay = await mark("08:00", "COMPLETED", "2026-10-08T12:07:00.000Z");
        expect(replay.body.data.log.timeMarks["08:00"].at).toBe("2026-10-08T12:07:00.000Z");

        expect((await mark("20:00", "COMPLETED")).body.data.log.status).toBe("COMPLETED");
        expect((await mark("20:00", "SKIPPED")).body.data.log.status).toBe("SKIPPED");
        expect((await mark("20:00", "PENDING")).body.data.log.status).toBe("PENDING");

        expect((await resolve(habit.id, day(), "SKIPPED")).status).toBe(400);
        expect((await mark("09:30", "COMPLETED")).status).toBe(400);
        expect((await resolve(habit.id, day(), "PENDING")).body.data.log.timeMarks).toBeNull();
    });

    it("set times: a plain done takes the only open time on another day, else names the open ones; set times remind by default; one time is the usual time", async () => {
        const habit = await create({ title: "Medication", times: ["20:00", "08:00", "14:00"] });
        expect(habit).toMatchObject({ times: ["08:00", "14:00", "20:00"], reminderEnabled: true });
        const unclear = await resolve(habit.id, day(-1), "COMPLETED");
        expect(unclear.status).toBe(400);
        expect(JSON.stringify(unclear.body)).toContain("08:00, 14:00, 20:00");
        for (const time of ["08:00", "14:00"])
            await habits("POST", `/${habit.id}/resolve`, { targetDate: day(-1), status: "COMPLETED", time });
        const done = await resolve(habit.id, day(-1), "COMPLETED");
        expect(done.body.data.log.status).toBe("COMPLETED");

        const single = await create({ title: "Vitamin", times: ["09:00"] });
        expect(single).toMatchObject({ times: null, targetTime: "09:00" });
    });

    it("steps: reordering keeps the new order", async () => {
        const [a, b, c] = ["a", "b", "c"].map((id) => ({ id, title: id }));
        const habit = await create({ steps: [a, b, c] });

        const res = await habits("PATCH", `/${habit.id}`, { steps: [c, a, b] });

        expect(res.status, JSON.stringify(res.body)).toBe(200);
        const [read] = (await habits("GET", `/weekly?start=${day()}&end=${day()}`)).body.data;
        expect(read.steps.map((step: { id: string }) => step.id)).toEqual(["c", "a", "b"]);
    });

    it("steps: editing the steps re-derives today from its marks", async () => {
        const two = [
            { id: "a", title: "A" },
            { id: "b", title: "B" },
        ];
        const habit = await create({ steps: two });
        const mark = (stepStatus: Record<string, string>) =>
            habits("POST", `/${habit.id}/resolve`, { targetDate: day(), status: "PENDING", stepStatus });
        const today = async () => (await habits("GET", `/weekly?start=${day()}&end=${day()}`)).body.data[0];

        await mark({ a: "COMPLETED", b: "COMPLETED" });
        await habits("PATCH", `/${habit.id}`, { steps: [...two, { id: "c", title: "C" }] });
        expect((await today()).logs[0].status).toBe("PENDING");
        expect((await today()).totalCompletions).toBe(0);

        await mark({ a: "COMPLETED" });
        await habits("PATCH", `/${habit.id}`, { steps: [two[0]] });
        expect((await today()).logs[0].status).toBe("COMPLETED");
    });

    it("set times: moving a time keeps its mark, removing the open one closes today, steps and times don't mix", async () => {
        const habit = await create({ title: "Medication", times: ["08:00", "14:00", "20:00"] });
        const mark = (time: string) =>
            habits("POST", `/${habit.id}/resolve`, { targetDate: day(), status: "COMPLETED", time });
        await mark("08:00");
        await mark("14:00");

        await habits("PATCH", `/${habit.id}`, { times: ["08:00", "14:30", "20:00"] });
        const todayLog = async () =>
            (await habits("GET", `/weekly?start=${day()}&end=${day()}`)).body.data.find(
                (h: { id: string }) => h.id === habit.id,
            ).logs[0];
        expect(Object.keys((await todayLog()).timeMarks).sort()).toEqual(["08:00", "14:30"]);

        const closed = await habits("PATCH", `/${habit.id}`, { times: ["08:00", "14:30"] });
        expect(closed.body.data.totalCompletions).toBe(1);
        expect((await todayLog()).status).toBe("COMPLETED");

        expect((await habits("PATCH", `/${habit.id}`, { steps: [{ id: "s1", title: "Water" }] })).status).toBe(400);
    });

    it("a skipped day is neutral: done, skip, done keeps a run of 2 whichever day is logged last", async () => {
        const habit = await create();
        await backdate(habit.id, 3);
        await resolve(habit.id, day(-3), "COMPLETED");
        await resolve(habit.id, day(-1), "COMPLETED");
        await resolve(habit.id, day(-2), "SKIPPED");
        expect((await habits("GET", `/${habit.id}`)).body.data).toMatchObject({ currentStreak: 2, longestStreak: 2 });
        expect((await resolve(habit.id, day(), "COMPLETED")).body.data.habit).toMatchObject({ currentStreak: 3 });
    });

    it("counts a streak across past days, and un-completing one recomputes the longest streak from live logs", async () => {
        const habit = await create();
        await backdate(habit.id, 4);
        for (const offset of [-4, -3, -2, -1, 0]) await resolve(habit.id, day(offset), "COMPLETED");

        expect((await habits("GET", `/${habit.id}`)).body.data).toMatchObject({
            currentStreak: 5,
            longestStreak: 5,
            totalCompletions: 5,
        });

        const { body } = await resolve(habit.id, day(-2), "PENDING");

        expect(body.data.habit).toMatchObject({ currentStreak: 2, longestStreak: 2, totalCompletions: 4 });
    });

    it("checking off today keeps a run logged before the routine was created (regression: streak fell to 1)", async () => {
        const habit = await create();
        for (const offset of [-3, -2, -1]) await resolve(habit.id, day(offset), "COMPLETED");

        const { body } = await resolve(habit.id, day(), "COMPLETED");

        expect(body.data.habit).toMatchObject({ currentStreak: 4, longestStreak: 4 });
    });

    it("counts today as the caller's day (regression: a morning check-in in Tokyo read as UTC's yesterday)", async () => {
        vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-09-23T23:00:00.000Z") });
        try {
            await setZone("Asia/Tokyo");
            const habit = await create();
            await asOwner((pg) =>
                pg.query("UPDATE habits SET created_at = '2026-09-01T00:00:00Z' WHERE id = $1", [habit.id]),
            );
            const inTokyo = (targetDate: string) =>
                habits("POST", `/${habit.id}/resolve`, { targetDate, status: "COMPLETED" });
            await inTokyo("2026-09-23");

            expect((await inTokyo("2026-09-24")).body.data.habit.currentStreak).toBe(2);
        } finally {
            vi.useRealTimers();
        }
    });

    it("treats another user's habit as not found", async () => {
        const theirs = await create({}, otherHabits);

        expect((await resolve(theirs.id, day(), "COMPLETED")).status).toBe(404);
        expect((await otherHabits("GET", `/${theirs.id}`)).body.data.totalCompletions).toBe(0);
    });
});

describe("views", () => {
    it("weekly: commits the SQL snapshot before projecting non-empty routines", async () => {
        await create();
        const originalCallerRls = rls.withCallerRls;
        const originalProjection = service.projectHabitRange;
        let committed = false;
        vi.spyOn(rls, "withCallerRls").mockImplementation(async (c, fn) => {
            const result = await originalCallerRls(c, fn);
            committed = true;
            return result;
        });
        const projection = vi.spyOn(service, "projectHabitRange").mockImplementation((...args) => {
            expect(committed).toBe(true);
            return originalProjection(...args);
        });
        expect((await habits("GET", `/weekly?start=${day()}&end=${day()}`)).body.data).toHaveLength(1);
        expect(projection).toHaveBeenCalledTimes(1);
    });

    it("weekly: expands each day in the window with its log, and summarizes it", async () => {
        const { body: tag } = await tags("POST", "", { name: "t" });
        const habit = await create({ tagIds: [tag.data.id] });
        await backdate(habit.id, 3);
        await resolve(habit.id, day(-2), "COMPLETED");
        await resolve(habit.id, day(-1), "SKIPPED");

        const { body } = await habits("GET", `/weekly?start=${day(-2)}&end=${day(0)}`);
        const [week] = body.data;

        expect(week.logs.map((l: any) => [l.targetDate, l.status])).toEqual([
            [day(-2), "COMPLETED"],
            [day(-1), "SKIPPED"],
            [day(0), "PENDING"],
        ]);
        expect(week).toMatchObject({
            tagIds: [tag.data.id],
            isDueToday: true,
            isOverdue: false,
            scheduledCountInWindow: 3,
            completedCountInWindow: 1,
            pendingCountInWindow: 1,
            adherenceRateInWindow: 0.33,
        });
    });

    it("weekly: keeps creation-day and step-log rules across DST and different caller zones", async () => {
        await setZone("America/New_York");
        const habit = await create({
            steps: [
                { id: "step-a", title: "First" },
                { id: "step-b", title: "Second" },
            ],
        });
        await asOwner((pg) =>
            pg.query("UPDATE habits SET created_at = '2026-03-08T02:30:00.000Z' WHERE id = $1", [habit.id]),
        );
        const logged = await habits("POST", `/${habit.id}/resolve`, {
            targetDate: "2026-03-08",
            status: "PENDING",
            stepStatus: { "step-a": "COMPLETED" },
        });
        expect(logged.status).toBe(200);
        const ny = (await habits("GET", "/weekly?start=2026-03-06&end=2026-03-10")).body.data[0];
        await setZone("Asia/Tokyo");
        const tokyo = (await habits("GET", "/weekly?start=2026-03-06&end=2026-03-10")).body.data[0];
        expect(ny.logs.map((log: any) => log.targetDate)).toEqual([
            "2026-03-06",
            "2026-03-07",
            "2026-03-08",
            "2026-03-09",
            "2026-03-10",
        ]);
        expect(tokyo.logs.map((log: any) => log.targetDate)).toEqual([
            "2026-03-07",
            "2026-03-08",
            "2026-03-09",
            "2026-03-10",
        ]);
        expect(ny.logs.find((log: any) => log.targetDate === "2026-03-08")).toMatchObject({
            id: logged.body.data.log.id,
            status: "PENDING",
            stepStatus: { "step-a": "COMPLETED" },
        });
    });

    it("weekly: a pause hides today onward, never the days already checked", async () => {
        const habit = await create();
        await backdate(habit.id, 3);
        await resolve(habit.id, day(-2), "COMPLETED");
        await habits("PATCH", `/${habit.id}`, { pausedUntil: day(3) });

        const { body } = await habits("GET", `/weekly?start=${day(-2)}&end=${day(1)}`);

        expect(body.data[0].logs.map((l: any) => [l.targetDate, l.status])).toEqual([
            [day(-2), "COMPLETED"],
            [day(-1), "PENDING"],
        ]);
        expect(body.data[0].isDueToday).toBe(false);
    });

    it("weekly: shows the day before a routine was created, and earlier days only once logged", async () => {
        const habit = await create();
        await resolve(habit.id, day(-4), "COMPLETED");

        const { body } = await habits("GET", `/weekly?start=${day(-5)}&end=${day(0)}`);

        expect(body.data[0].logs.map((l: any) => [l.targetDate, l.status])).toEqual([
            [day(-4), "COMPLETED"],
            [day(-1), "PENDING"],
            [day(0), "PENDING"],
        ]);
    });
});

describe("deleting habits", () => {
    it("deletes a habit and its logs", async () => {
        const habit = await create();
        await resolve(habit.id, day(), "COMPLETED");

        expect((await habits("DELETE", `/${habit.id}`)).status).toBe(200);
        expect((await habits("GET", `/${habit.id}`)).status).toBe(404);
        const logs = await asOwner(
            async (pg) =>
                (await pg.query("SELECT count(*)::int n FROM habit_logs WHERE habit_id = $1", [habit.id])).rows[0],
        );
        expect(logs).toEqual({ n: 0 });
    });
});
