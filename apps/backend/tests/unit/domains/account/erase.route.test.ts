import { afterEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import type { Env } from "../../../../src/types/env";
import { formatErrorResponse } from "../../../../src/platform/errors";

const eraseUserMock = vi.hoisted(() => vi.fn(async () => {}));
const markSessionRevokedMock = vi.hoisted(() => vi.fn(async () => {}));
const revokeLiveSessionsMock = vi.hoisted(() => vi.fn(async () => {}));
const closeUserSocketsMock = vi.hoisted(() => vi.fn(async () => {}));
const revokeAllGrantsMock = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../../../../src/domains/account/account.route", () => ({
    eraseUser: eraseUserMock,
    closeUserSockets: closeUserSocketsMock,
}));
vi.mock("../../../../src/domains/mcp/oauth", () => ({ revokeAllGrants: revokeAllGrantsMock }));
vi.mock("../../../../src/domains/mcp/code-mode", () => ({ forgetCodeMode: vi.fn(async () => {}) }));
vi.mock("../../../../src/platform/auth", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../../../src/platform/auth")>()),
    markSessionRevoked: markSessionRevokedMock,
}));
vi.mock("../../../../src/domains/push/reminder-clock", () => ({
    revokeLiveSessions: revokeLiveSessionsMock,
}));

import { eraseRoutes, revokeRoutes } from "../../../../src/domains/account/erase.route";

const SECRET = "super-secret-erase-key";
const SUB = "11111111-1111-4111-8111-111111111111";

function makeApp() {
    const app = new Hono<{ Bindings: Env }>();
    app.onError((err, c) => {
        const res = formatErrorResponse(err);
        return c.json(res.body, res.status as any);
    });
    app.route("/api/v1/mistwood/erase", eraseRoutes);
    app.route("/api/v1/mistwood/revoke", revokeRoutes);
    return app;
}

afterEach(() => {
    eraseUserMock.mockClear();
    markSessionRevokedMock.mockClear();
    revokeLiveSessionsMock.mockClear();
    closeUserSocketsMock.mockClear();
    revokeAllGrantsMock.mockClear();
    markSessionRevokedMock.mockImplementation(async () => {});
});

describe("POST /api/v1/mistwood/erase", () => {
    it("rejects a wrong or missing secret with 401 and erases nothing", async () => {
        const app = makeApp();
        const env = { MISTWOOD_ERASE_SECRET: SECRET } as Env;

        const missing = await app.request(
            "/api/v1/mistwood/erase",
            { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub: SUB }) },
            env,
        );
        expect(missing.status).toBe(401);

        const wrong = await app.request(
            "/api/v1/mistwood/erase",
            {
                method: "POST",
                headers: { "content-type": "application/json", Authorization: "Bearer wrong-secret" },
                body: JSON.stringify({ sub: SUB }),
            },
            env,
        );
        expect(wrong.status).toBe(401);
        expect(eraseUserMock).not.toHaveBeenCalled();
    });

    it("rejects a non-UUID sub with 400", async () => {
        const app = makeApp();
        const env = { MISTWOOD_ERASE_SECRET: SECRET } as Env;

        const res = await app.request(
            "/api/v1/mistwood/erase",
            {
                method: "POST",
                headers: { "content-type": "application/json", Authorization: `Bearer ${SECRET}` },
                body: JSON.stringify({ sub: "not-a-uuid" }),
            },
            env,
        );
        expect(res.status).toBe(400);
        expect(eraseUserMock).not.toHaveBeenCalled();
    });

    it("answers 204 on success and is idempotent on a second call", async () => {
        const app = makeApp();
        const env = { MISTWOOD_ERASE_SECRET: SECRET } as Env;

        const first = await app.request(
            "/api/v1/mistwood/erase",
            {
                method: "POST",
                headers: { "content-type": "application/json", Authorization: `Bearer ${SECRET}` },
                body: JSON.stringify({ sub: SUB }),
            },
            env,
        );
        expect(first.status).toBe(204);

        const second = await app.request(
            "/api/v1/mistwood/erase",
            {
                method: "POST",
                headers: { "content-type": "application/json", Authorization: `Bearer ${SECRET}` },
                body: JSON.stringify({ sub: SUB }),
            },
            env,
        );
        expect(second.status).toBe(204);
        expect(eraseUserMock).toHaveBeenCalledTimes(2);
        expect(eraseUserMock).toHaveBeenCalledWith(env, SUB);
    });
});

describe("POST /api/v1/mistwood/revoke", () => {
    it("returns 503 when MISTWOOD_ERASE_SECRET is missing and 401 on wrong secret", async () => {
        const app = makeApp();
        const unconfigured = await app.request(
            "/api/v1/mistwood/revoke",
            {
                method: "POST",
                headers: { "content-type": "application/json", Authorization: `Bearer ${SECRET}` },
                body: JSON.stringify({ sub: SUB }),
            },
            {} as Env,
        );
        expect(unconfigured.status).toBe(503);

        const wrong = await app.request(
            "/api/v1/mistwood/revoke",
            {
                method: "POST",
                headers: { "content-type": "application/json", Authorization: "Bearer nope" },
                body: JSON.stringify({ sub: SUB }),
            },
            { MISTWOOD_ERASE_SECRET: SECRET } as Env,
        );
        expect(wrong.status).toBe(401);
        expect(markSessionRevokedMock).not.toHaveBeenCalled();
        expect(revokeLiveSessionsMock).not.toHaveBeenCalled();
    });

    it("rejects a non-UUID sub with 400", async () => {
        const app = makeApp();
        const res = await app.request(
            "/api/v1/mistwood/revoke",
            {
                method: "POST",
                headers: { "content-type": "application/json", Authorization: `Bearer ${SECRET}` },
                body: JSON.stringify({ sub: "bad-id", reason: "disconnected" }),
            },
            { MISTWOOD_ERASE_SECRET: SECRET } as Env,
        );
        expect(res.status).toBe(400);
        expect(markSessionRevokedMock).not.toHaveBeenCalled();
    });

    it("marks the session revoked and notifies live sockets with the reason", async () => {
        const app = makeApp();
        const env = { MISTWOOD_ERASE_SECRET: SECRET } as Env;

        const disconnected = await app.request(
            "/api/v1/mistwood/revoke",
            {
                method: "POST",
                headers: { "content-type": "application/json", Authorization: `Bearer ${SECRET}` },
                body: JSON.stringify({ sub: SUB, reason: "disconnected" }),
            },
            env,
        );
        expect(disconnected.status).toBe(204);
        expect(markSessionRevokedMock).toHaveBeenCalledWith(env, SUB);
        expect(revokeLiveSessionsMock).toHaveBeenCalledWith(env, SUB, "disconnected");
        expect(closeUserSocketsMock).toHaveBeenCalledWith(env, SUB);
        expect(revokeAllGrantsMock).toHaveBeenCalledWith(env, SUB);
        revokeAllGrantsMock.mockClear();

        const defaulted = await app.request(
            "/api/v1/mistwood/revoke",
            {
                method: "POST",
                headers: { "content-type": "application/json", Authorization: `Bearer ${SECRET}` },
                body: JSON.stringify({ sub: SUB }),
            },
            env,
        );
        expect(defaulted.status).toBe(204);
        expect(revokeLiveSessionsMock).toHaveBeenLastCalledWith(env, SUB, "signed_out");
        expect(revokeAllGrantsMock).not.toHaveBeenCalled();
    });

    it("reports failure when the revocation can't be recorded, so Mistwood can retry", async () => {
        markSessionRevokedMock.mockImplementation(async () => {
            throw new Error("redis down");
        });
        const res = await makeApp().request(
            "/api/v1/mistwood/revoke",
            {
                method: "POST",
                headers: { "content-type": "application/json", Authorization: `Bearer ${SECRET}` },
                body: JSON.stringify({ sub: SUB }),
            },
            { MISTWOOD_ERASE_SECRET: SECRET } as Env,
        );
        expect(res.ok).toBe(false);
    });
});
