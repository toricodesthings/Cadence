import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SETTINGS_DEFAULTS } from "@cadence/contracts/settings";
import { apiAs } from "../../support/app";
import { asOwner, createUser, startTestDb } from "../../support/db";

vi.mock("../../../src/platform/db", async (orig) => ({
    ...(await orig<typeof import("../../../src/platform/db")>()),
    getDbClient: (await import("../../support/db")).getTestDb,
}));

import { meRoutes } from "../../../src/domains/account/account.route";
import { inboxRoutes } from "../../../src/domains/inbox/inbox.route";
import { settingsRoutes } from "../../../src/domains/settings/settings.route";
import { taskRoutes } from "../../../src/domains/tasks/tasks.route";

const FOCUS_DEFINITION = {
    states: ["ACTIVE"],
    needsDate: false,
    needsProject: false,
    priorityMin: null,
    effortMax: 1,
    dueWindow: null,
    waitingOnly: false,
    missingStructureOnly: false,
    sortMode: "smart",
};

let userId: string;
let settings: ReturnType<typeof apiAs>;
let otherId: string;
let otherSettings: ReturnType<typeof apiAs>;

beforeAll(startTestDb);
beforeEach(async () => {
    userId = await createUser();
    settings = apiAs(userId, "/settings", settingsRoutes);
    otherId = await createUser();
    otherSettings = apiAs(otherId, "/settings", settingsRoutes);
});

describe("reading and patching settings", () => {
    it("serves a new user's stored defaults filled out to the full canonical shape", async () => {
        const { status, body } = await settings("GET", "");

        expect(status).toBe(200);
        expect(body.data.appearance).toEqual(SETTINGS_DEFAULTS.appearance);
        expect(body.data.location.mode).toBe("approximate");
        expect(body.data.notifications.email).toBe(true);
    });

    it("deep-merges a patch, persists it, and leaves every other value alone", async () => {
        await settings("PATCH", "", { tasks: { hideCompleted: true }, dateTime: { timezone: "America/Toronto" } });

        const { body } = await settings("GET", "");

        expect(body.data.tasks.hideCompleted).toBe(true);
        expect(body.data.tasks.hideTrash).toBe(false);
        expect(body.data.dateTime).toMatchObject({ timezone: "America/Toronto", weekStart: "Sunday" });
    });

    it("turns quiet hours on with times that apply, and a cleared time goes back to its default", async () => {
        const quiet = async (patch: object) =>
            (await settings("PATCH", "", { notifications: patch })).body.data.notifications;
        const defaults = { quietHoursStart: "22:00", quietHoursEnd: "07:00" };

        expect(await quiet({ quietHoursEnabled: true })).toMatchObject({ quietHoursEnabled: true, ...defaults });
        expect(await quiet({ quietHoursStart: "23:30" })).toMatchObject({ ...defaults, quietHoursStart: "23:30" });
        expect(await quiet({ quietHoursStart: null })).toMatchObject(defaults);
    });

    it("rejects an invalid patch with field-level issues and saves nothing", async () => {
        vi.spyOn(console, "warn").mockImplementation(() => {});

        const { status, body } = await settings("PATCH", "", {
            notifications: { email: "yes" },
            tasks: { hideCompleted: true },
        });

        expect(status).toBe(400);
        expect(body.error.issues).toEqual(
            expect.arrayContaining([expect.objectContaining({ path: "notifications.email" })]),
        );
        expect((await settings("GET", "")).body.data.tasks.hideCompleted).toBe(false);
    });

    it("refuses events in a settings patch (they have their own table) but saves the display switch", async () => {
        const items = { calendar: { personalEvents: { items: [] } } };
        expect((await settings("PATCH", "", items)).status).toBe(400);
        const saved = await settings("PATCH", "", { calendar: { personalEvents: { enabled: false } } });
        expect(saved.status).toBe(200);
        expect(saved.body.data.calendar.personalEvents).toEqual({ enabled: false });
    });

    it("never lets a patch create a background photo (only the upload route can)", async () => {
        const { body } = await settings("PATCH", "", {
            appearance: {
                backgroundMode: "image",
                backgroundImage: { id: "22222222-2222-4222-8222-222222222222", blur: 10 },
            },
        });

        expect(body.data.appearance.backgroundImage).toBeNull();
        expect(body.data.appearance.backgroundMode).not.toBe("image");
    });

    it("keeps each user's settings separate", async () => {
        await settings("PATCH", "", { weather: { enabled: false } });

        expect((await otherSettings("GET", "")).body.data.weather.enabled).toBe(true);
    });
});

describe("saved focus views", () => {
    const own = (data: any[]) => data.filter((v) => v.presetKey === null).map((v) => v.name);

    it("creates a view (manual by default) and lists pinned views first", async () => {
        await settings("POST", "/focus-views", { name: "Later", definition: FOCUS_DEFINITION, orderIndex: 0 });
        const { status, body } = await settings("POST", "/focus-views", {
            name: "Quick Wins",
            definition: FOCUS_DEFINITION,
            isPinned: true,
            orderIndex: 5,
            icon: "Star",
            color: "rose",
        });

        expect(status).toBe(201);
        expect(body.data.source).toBe("manual");
        expect(body.data).toMatchObject({ icon: "Star", color: "rose" });
        const list = (await settings("GET", "/focus-views")).body.data;
        expect(list[0].name).toBe("Quick Wins");
        expect(own(list)).toEqual(["Quick Wins", "Later"]);
    });

    it("starts every account with the built-in presets, once", async () => {
        await settings("GET", "/focus-views");
        const list = (await settings("GET", "/focus-views")).body.data;
        expect(list.map((v: any) => v.presetKey)).toEqual([
            "quick-wins",
            "due-soon",
            "needs-dates",
            "waiting",
            "deep-focus",
            "clear-the-fog",
        ]);
        expect(list[0]).toMatchObject({ name: "Quick Wins", icon: "Zap", color: "lantern", source: "preset" });
    });

    it("hides a deleted built-in so it doesn't come back", async () => {
        const [first] = (await settings("GET", "/focus-views")).body.data;
        expect((await settings("DELETE", `/focus-views/${first.id}`)).status).toBe(200);
        const keys = (await settings("GET", "/focus-views")).body.data.map((v: any) => v.presetKey);
        expect(keys).not.toContain("quick-wins");
        expect(keys).toHaveLength(5);
    });

    it("renames, recolours and deletes a view", async () => {
        const { body: view } = await settings("POST", "/focus-views", { name: "Old", definition: FOCUS_DEFINITION });

        const patched = await settings("PATCH", `/focus-views/${view.data.id}`, {
            name: "New",
            icon: "Leaf",
            color: "jade",
        });
        expect(patched.body.data).toMatchObject({ name: "New", icon: "Leaf", color: "jade" });
        expect((await settings("PATCH", `/focus-views/${view.data.id}`, { icon: "Skull" })).status).toBe(400);
        expect((await settings("DELETE", `/focus-views/${view.data.id}`)).status).toBe(200);
        expect(own((await settings("GET", "/focus-views")).body.data)).toEqual([]);
    });

    it("treats another user's view as not found for update and delete", async () => {
        const { body: theirs } = await otherSettings("POST", "/focus-views", {
            name: "Theirs",
            definition: FOCUS_DEFINITION,
        });

        expect((await settings("PATCH", `/focus-views/${theirs.data.id}`, { name: "hijacked" })).status).toBe(404);
        expect((await settings("DELETE", `/focus-views/${theirs.data.id}`)).status).toBe(404);
        expect(own((await otherSettings("GET", "/focus-views")).body.data)).toEqual(["Theirs"]);
    });
});

describe("notification state", () => {
    it("saves one action for many items at once and skips any the caller can't see", async () => {
        const tasks = apiAs(userId, "/tasks", taskRoutes);
        const create = async (call: typeof tasks, title: string) =>
            (await call("POST", "", { title, orderIndex: 1 })).body.data.id as string;
        const [first, second] = [await create(tasks, "First"), await create(tasks, "Second")];
        const theirs = await create(apiAs(otherId, "/tasks", taskRoutes), "Theirs");
        const item = (objectId: string) => ({ objectType: "task", objectId, triggerId: "due" });
        const save = (action: string, ids: string[], extra = {}) =>
            settings("POST", "/notification-state", {
                action,
                at: "2026-03-10T09:00:00.000Z",
                items: ids.map(item),
                ...extra,
            });
        const until = "2026-03-11T09:00:00.000Z";
        expect((await save("deferred", [first], { until })).body.data).toEqual([
            expect.objectContaining({ actionTaken: "deferred", deferredUntil: until, dismissedAt: null }),
        ]);

        const read = await save("read", [first, first, second, theirs, crypto.randomUUID()]);
        expect(read.status).toBe(200);
        expect(read.body.data).toHaveLength(2);
        const saved = (await settings("GET", "/notification-state")).body.data;
        expect(saved).toHaveLength(2);
        expect(saved.find((row: { objectId: string }) => row.objectId === first)).toMatchObject({
            actionTaken: "read",
            dismissedAt: null,
            deferredUntil: null,
        });
        expect((await otherSettings("GET", "/notification-state")).body.data).toEqual([]);

        const dismissed = await save("dismissed", [first, second]);
        expect(dismissed.body.data).toEqual([
            expect.objectContaining({ actionTaken: "dismissed", dismissedAt: "2026-03-10T09:00:00.000Z" }),
            expect.objectContaining({ actionTaken: "dismissed", dismissedAt: "2026-03-10T09:00:00.000Z" }),
        ]);
        expect((await save("read", [theirs])).body.data).toEqual([]);
    });

    it("rejects an empty list and one over the limit", async () => {
        vi.spyOn(console, "warn").mockImplementation(() => {});
        const send = (count: number) =>
            settings("POST", "/notification-state", {
                action: "read",
                at: "2026-03-10T09:00:00.000Z",
                items: Array.from({ length: count }, () => ({
                    objectType: "task",
                    objectId: crypto.randomUUID(),
                    triggerId: "t",
                })),
            });
        expect((await send(0)).status).toBe(400);
        expect((await send(501)).status).toBe(400);
    });
});

describe("clearing intelligence history", () => {
    it("wipes NLP parses, dismissals, and inbox analysis for the caller only", async () => {
        const tasks = apiAs(userId, "/tasks", taskRoutes);
        const inbox = apiAs(userId, "/inbox", inboxRoutes);
        const { body: task } = await tasks("POST", "", {
            title: "T",
            orderIndex: 1,
            nlp: { rawInput: "T tomorrow", sourceSurface: "quick_add", dateStyle: "mdy" },
        });
        await tasks("POST", `/${task.data.id}/reparse`, { rawInput: "T friday" });
        const { body: item } = await inbox("POST", "", { rawText: "analyzed" });
        await inbox("PATCH", `/${item.data.id}`, { analysis: { dismissedEntityIds: ["project:1"] } });
        await settings("PATCH", "", { tasks: { intelligence: { dismissedEntityIds: ["project:1"] } } });
        await settings("POST", "/notification-state", {
            action: "read",
            at: "2026-03-10T09:00:00.000Z",
            items: [{ objectType: "task", objectId: task.data.id, triggerId: "t" }],
        });
        await otherSettings("PATCH", "", { tasks: { intelligence: { dismissedEntityIds: ["project:2"] } } });

        expect((await settings("POST", "/intelligence-history/clear")).body.data).toEqual({ cleared: true });

        const counts = await asOwner(async (pg) => ({
            metadata: (
                await pg.query<{ n: number }>("SELECT count(*)::int n FROM task_nlp_metadata WHERE user_id = $1", [
                    userId,
                ])
            ).rows[0].n,
            suggestions: (
                await pg.query<{ n: number }>("SELECT count(*)::int n FROM inbox_item_suggestions WHERE user_id = $1", [
                    userId,
                ])
            ).rows[0].n,
            dismissed: (
                await pg.query<{ n: number }>(
                    "SELECT count(*)::int n FROM inbox_item_dismissed_entities WHERE inbox_item_id = $1",
                    [item.data.id],
                )
            ).rows[0].n,
        }));
        expect(counts).toEqual({ metadata: 0, suggestions: 0, dismissed: 0 });
        expect((await settings("GET", "")).body.data.tasks.intelligence.dismissedEntityIds).toEqual([]);
        expect((await settings("GET", "/notification-state")).body.data).toEqual([]);
        expect((await tasks("GET", `/${task.data.id}`)).status).toBe(200);
        expect((await otherSettings("GET", "")).body.data.tasks.intelligence.dismissedEntityIds).toEqual(["project:2"]);
    });
});

describe("the user's time zone", () => {
    const storedZone = async (id = userId) =>
        (
            await asOwner(
                async (pg) =>
                    (await pg.query<{ time_zone: string }>("SELECT time_zone FROM users WHERE id = $1", [id])).rows,
            )
        )[0].time_zone;
    let me: ReturnType<typeof apiAs>;
    beforeEach(() => {
        me = apiAs(userId, "/me", meRoutes);
    });

    it("PUT /me/time-zone stores a valid IANA zone and answers with it", async () => {
        const { status, body } = await me("PUT", "/time-zone", { timeZone: "Asia/Tokyo" });

        expect(status).toBe(200);
        expect(body.data).toEqual({ timeZone: "Asia/Tokyo" });
        expect(await storedZone()).toBe("Asia/Tokyo");
        expect((await me("PUT", "/time-zone", { timeZone: "America/Toronto" })).body.data.timeZone).toBe(
            "America/Toronto",
        );
        expect(await storedZone()).toBe("America/Toronto");
    });

    it.each(["device", "+05:00"])("rejects %j with 400 and keeps the stored zone", async (timeZone) => {
        vi.spyOn(console, "warn").mockImplementation(() => {});
        await me("PUT", "/time-zone", { timeZone: "Asia/Tokyo" });

        expect((await me("PUT", "/time-zone", { timeZone })).status).toBe(400);
        expect(await storedZone()).toBe("Asia/Tokyo");
    });

    it("only changes the caller's own zone", async () => {
        const other = await createUser();
        await me("PUT", "/time-zone", { timeZone: "Asia/Tokyo" });

        expect(await storedZone(other)).toBe("UTC");
    });

    it("a zone pinned in Settings wins over a device report", async () => {
        await settings("PATCH", "", { dateTime: { timezone: "America/Toronto" } });

        const { body } = await me("PUT", "/time-zone", { timeZone: "Asia/Tokyo" });

        expect(body.data.timeZone).toBe("America/Toronto");
        expect(await storedZone()).toBe("America/Toronto");
    });

    it('with Settings on "device", the device report is the zone', async () => {
        await settings("PATCH", "", { dateTime: { timezone: "America/Toronto" } });
        await settings("PATCH", "", { dateTime: { timezone: "device" } });

        expect(await storedZone()).toBe("America/Toronto");
        expect((await me("PUT", "/time-zone", { timeZone: "Asia/Tokyo" })).body.data.timeZone).toBe("Asia/Tokyo");
        expect(await storedZone()).toBe("Asia/Tokyo");
    });

    it("PATCH settings with an IANA timezone sets users.time_zone at once", async () => {
        await settings("PATCH", "", { dateTime: { timezone: "Pacific/Auckland" } });

        expect(await storedZone()).toBe("Pacific/Auckland");
        expect((await settings("GET", "")).body.data.dateTime.timezone).toBe("Pacific/Auckland");
    });
});
