import { WS_CLOSE } from "@cadence/contracts/constants";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "../../../src/platform/errors";
import type { Env } from "../../../src/types/env";

const verify = vi.hoisted(() => vi.fn());
vi.mock("../../../src/platform/auth", () => ({ verifyAppToken: verify }));
vi.mock("cloudflare:workers", () => ({
    DurableObject: class {
        ctx: any;
        env: any;
        constructor(ctx: any, env: any) {
            this.ctx = ctx;
            this.env = env;
        }
    },
}));
import { connectLive, ReminderClock } from "../../../src/domains/push/reminder-clock";

const closed: number[] = [];
beforeEach(() => {
    closed.length = 0;
    vi.stubGlobal("WebSocketRequestResponsePair", class {});
    vi.stubGlobal(
        "WebSocketPair",
        class {
            0 = {};
            1 = { accept() {}, close: (code: number) => closed.push(code) };
        },
    );
    vi.stubGlobal(
        "Response",
        class {
            constructor(
                public body: unknown,
                public init: unknown,
            ) {}
        },
    );
});

const knock = (env: object) =>
    connectLive(
        new Request("https://x/api/v1/live", {
            headers: { Upgrade: "websocket", "Sec-WebSocket-Protocol": "cadence.live, a.jwt" },
        }),
        env as Env,
    );

describe("the live socket's door: who is told what", () => {
    it("a rejected token is told to sign in again (4401)", async () => {
        verify.mockRejectedValue(new AppError(401, "TOKEN_EXPIRED", "expired"));
        await knock({});
        expect(closed).toEqual([4401]);
    });

    it("a Mistwood outage is 1011 (retry), never a sign-out", async () => {
        verify.mockRejectedValue(new AppError(503, "STORAGE_UNAVAILABLE", "down"));
        await knock({});
        expect(closed).toEqual([1011]);
        verify.mockRejectedValue(new Error("network"));
        await knock({});
        expect(closed).toEqual([1011, 1011]);
    });

    it("a good token with no clock bound is 1011, and with a clock is handed to that person's clock", async () => {
        verify.mockResolvedValue({ userId: "u1" });
        await knock({});
        expect(closed).toEqual([1011]);

        const fetch = vi.fn(async () => ({ status: 101 }));
        const names: string[] = [];
        await knock({ REMINDER_CLOCK: { idFromName: (n: string) => (names.push(n), n), get: () => ({ fetch }) } });
        expect(names).toEqual(["u1"]);
        const forwarded = (fetch.mock.calls[0] as unknown as [Request])[0];
        expect(forwarded.headers.get("X-Live-User")).toBe("u1");
        expect(forwarded.headers.get("X-Live-Auth")).toBe("jwt");
    });

    it("ReminderClock.revokeSession and forget notify open sockets and close with 4002 / 4001", async () => {
        const sent: string[] = [];
        const wsClose = vi.fn();
        const storage = {
            delete: vi.fn(async () => {}),
            deleteAlarm: vi.fn(async () => {}),
            deleteAll: vi.fn(async () => {}),
        };
        const ctx = {
            setWebSocketAutoResponse: vi.fn(),
            getWebSockets: () => [{ send: (msg: string) => sent.push(msg), close: wsClose }],
            storage,
        };
        const clock = new ReminderClock(ctx as any, {} as Env);

        await clock.revokeSession("disconnected");
        expect(storage.delete).toHaveBeenCalledWith("tickets");
        expect(sent).toEqual([JSON.stringify({ type: "session_revoked", reason: "disconnected" })]);
        expect(wsClose).toHaveBeenCalledWith(WS_CLOSE.sessionRevoked, "disconnected");

        sent.length = 0;
        wsClose.mockClear();
        await clock.forget();
        expect(sent).toEqual([JSON.stringify({ type: "session_revoked", reason: "deleted" })]);
        expect(wsClose).toHaveBeenCalledWith(WS_CLOSE.accountGone, "account deleted");
        expect(storage.deleteAlarm).toHaveBeenCalled();
        expect(storage.deleteAll).toHaveBeenCalled();
    });
});
