import { beforeAll, describe, expect, it, vi } from "vitest";
import { apiAs } from "../../support/app";
import { asOwner, createUser, startTestDb } from "../../support/db";

vi.mock("../../../src/platform/db", async (orig) => ({
    ...(await orig<typeof import("../../../src/platform/db")>()),
    getDbClient: (await import("../../support/db")).getTestDb,
}));

import { eventRoutes } from "../../../src/domains/events/events.route";
import { logger } from "../../../src/platform/log";

beforeAll(startTestDb);

async function storedEvents(userId: string) {
    return asOwner(
        async (pg) =>
            (
                await pg.query(
                    "SELECT event, surface, object_type, input_method, outcome, route FROM usage_events WHERE user_id = $1 ORDER BY created_at, event",
                    [userId],
                )
            ).rows,
    );
}

describe("usage events", () => {
    const sample = {
        phase: "reveal",
        route: "capture",
        duration_ms: 1200,
        elapsed_ms: 1200,
        cache: "warm",
        outcome: "ready",
        platform: "web",
        viewport: "compact",
    };

    it("sends sanitized client errors to Workers Logs only after checking saved consent", async () => {
        const report = { kind: "render", name: "TypeError", route: "capture", platform: "web", version: "1.0.0" };
        const log = vi.spyOn(logger, "error");
        const userId = await createUser({ settings: { privacy: { usageDiagnostics: false, crashReports: true } } });
        expect((await apiAs(userId, "/events", eventRoutes)("POST", "/errors", { errors: [report] })).status).toBe(201);
        expect(log).toHaveBeenCalledWith(
            "frontend",
            "frontend_error",
            expect.objectContaining({ ...report, origin: "frontend" }),
        );
        expect(await storedEvents(userId)).toEqual([]);
        log.mockClear();
        const optedOut = await createUser({ settings: { privacy: { crashReports: false } } });
        expect(
            (await apiAs(optedOut, "/events", eventRoutes)("POST", "/errors", { errors: [report] })).body.data.tracked,
        ).toBe(false);
        expect(log).not.toHaveBeenCalled();
        log.mockRestore();
        expect(
            (
                await apiAs(userId, "/events", eventRoutes)("POST", "/errors", {
                    errors: [{ ...report, message: "private" }],
                })
            ).status,
        ).toBe(400);
    });
    it("writes consent-enabled frontend timings to structured Observability logs only", async () => {
        const userId = await createUser();
        const log = vi.spyOn(logger, "info");
        const res = await apiAs(userId, "/events", eventRoutes)("POST", "/performance", { samples: [sample] });
        expect(res.status).toBe(201);
        expect(log).toHaveBeenCalledWith(
            "frontend",
            "frontend_startup",
            expect.objectContaining({ ...sample, origin: "frontend", schema: 1 }),
        );
        expect(log.mock.calls[0][2]).not.toHaveProperty("userId");
        expect(await storedEvents(userId)).toEqual([]);
        log.mockRestore();
    });
    it("does not log frontend timings when diagnostics are off", async () => {
        const userId = await createUser({ settings: { privacy: { usageDiagnostics: false } } });
        const log = vi.spyOn(logger, "info");
        const res = await apiAs(userId, "/events", eventRoutes)("POST", "/performance", { samples: [sample] });
        expect(res.body.data.tracked).toBe(false);
        expect(log).not.toHaveBeenCalled();
        log.mockRestore();
    });
    it.each([
        { ...sample, route: "/project/private-id" },
        { ...sample, token: "private" },
        { ...sample, duration_ms: -1 },
        { ...sample, phase: "arbitrary" },
    ])("rejects unsafe performance dimensions", async (unsafe) => {
        const userId = await createUser({ settings: { privacy: { usageDiagnostics: false, crashReports: true } } });
        expect(
            (await apiAs(userId, "/events", eventRoutes)("POST", "/performance", { samples: [unsafe] })).status,
        ).toBe(400);
    });
    it.each([
        [
            "/events",
            {
                event: "task.reschedule",
                metadata: { surface: "schedule", outcome: "moved", taskId: "0190a000-0000-7000-8000-000000000000" },
            },
            ["task.reschedule"],
        ],
        [
            "/events/batch",
            { events: [{ event: "task.complete" }, { event: "schedule.open", metadata: { route: "/schedule" } }] },
            ["task.complete", "schedule.open"],
        ],
    ])("%s logs events anonymously and stores nothing", async (path, body, actions) => {
        const userId = await createUser();
        const log = vi.spyOn(logger, "info");

        const { status, body: res } = await apiAs(userId, "/events", eventRoutes)(
            "POST",
            path.replace("/events", ""),
            body,
        );

        expect(status).toBe(201);
        expect(res.data).toEqual({ tracked: true });
        expect(log.mock.calls.map(([, , fields]) => fields?.action)).toEqual(actions);
        const logged = JSON.stringify(log.mock.calls);
        for (const id of [userId, "userId", "userHash", "taskId", "0190a000"]) expect(logged).not.toContain(id);
        expect(await storedEvents(userId)).toEqual([]);
        log.mockRestore();
    });

    it.each([
        ["/events", { event: "task.complete" }],
        ["/events/batch", { events: [{ event: "task.complete" }] }],
    ])("%s stores nothing once the user opts out", async (path, body) => {
        const userId = await createUser({ settings: { privacy: { usageDiagnostics: false } } });

        const { status, body: res } = await apiAs(userId, "/events", eventRoutes)(
            "POST",
            path.replace("/events", ""),
            body,
        );

        expect(status).toBe(200);
        expect(res.data).toEqual({ tracked: false });
        expect(await storedEvents(userId)).toEqual([]);
    });

    it("never logs an id or free text a client put in the metadata", async () => {
        const userId = await createUser();
        const log = vi.spyOn(logger, "info");
        const id = "0190a000-0000-7000-8000-000000000000";

        await apiAs(userId, "/events", eventRoutes)("POST", "", {
            event: "task.complete",
            metadata: { route: `/project/${id}`, surface: id, outcome: "buy milk" },
        });

        expect(log.mock.calls[0][2]).toMatchObject({ route: "project", surface: undefined, outcome: undefined });
        expect(JSON.stringify(log.mock.calls)).not.toContain(id);
        log.mockRestore();
    });

    it.each([
        ["", { event: "not.a.real.event" }],
        ["", {}],
        ["/batch", { events: [] }],
        ["/batch", { events: [{ event: "task.complete" }, { event: "bad.event.name" }] }],
    ])("POST /events%s rejects %j with 400 and stores nothing", async (path, body) => {
        const userId = await createUser();

        expect((await apiAs(userId, "/events", eventRoutes)("POST", path, body)).status).toBe(400);
        expect(await storedEvents(userId)).toEqual([]);
    });
});
