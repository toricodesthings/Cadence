import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchWebSession } from "../../../app/lib/auth/session";

const jwt = (claims: object) => `h.${btoa(JSON.stringify(claims))}.s`;
const live = jwt({ sub: "from-token", exp: Date.now() / 1000 + 600 });
const noSub = jwt({ exp: Date.now() / 1000 + 600 });
const stale = jwt({ sub: "a", exp: 1 });

const respond = (response: () => Response | Promise<Response>) =>
    vi.stubGlobal(
        "fetch",
        vi.fn(async () => response()),
    );

describe("fetchWebSession", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("reads the user from either payload shape", async () => {
        const results = [];
        for (const body of [
            { data: { token: live, user: { sub: "s", email: "e@x", picture: "p" } } },
            { token: live, user: { sub: "", email: 1 } },
            { data: { token: live } },
            { data: { token: noSub } },
            { data: { token: stale } },
            { data: {} },
            null,
        ]) {
            respond(() => Response.json(body));
            const session = await fetchWebSession();
            results.push(session && JSON.stringify(session.user) + String(Boolean(session.session.token)));
        }
        respond(() => new Response("not json"));
        results.push(await fetchWebSession());
        expect(results).toMatchInlineSnapshot(`
          [
            "{"id":"s","email":"e@x","image":"p"}true",
            "{"id":"from-token","email":null,"image":null}true",
            "{"id":"from-token","email":null,"image":null}true",
            null,
            null,
            null,
            null,
            null,
          ]
        `);
    });

    it("tells signed-out apart from unreachable", async () => {
        for (const status of [401, 403]) {
            respond(() => new Response("", { status }));
            await expect(fetchWebSession()).resolves.toBeNull();
        }
        for (const failing of [
            () => Promise.reject(new TypeError("offline")),
            () => new Response("", { status: 404 }),
            () => new Response("", { status: 429 }),
            () => new Response("", { status: 500 }),
            () => new Response("<p>", { headers: { "content-type": "text/html" } }),
        ]) {
            respond(failing);
            await expect(fetchWebSession()).rejects.toMatchObject({ code: "NETWORK_UNAVAILABLE" });
        }
    });
});
