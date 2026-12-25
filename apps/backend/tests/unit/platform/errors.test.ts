import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { formatErrorResponse } from "../../../src/platform/errors";

const app = new Hono()
    .post("/", zValidator("json", z.object({})), (c) => c.json({}))
    .onError((err, c) => {
        const res = formatErrorResponse(err);
        return c.json(res.body, res.status as 400);
    });

describe("formatErrorResponse", () => {
    it("rejects a malformed body instead of asking for a retry", async () => {
        const res = await app.request("/", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{not json",
        });

        expect(res.status).toBe(400);
        expect(await res.json()).toMatchObject({ error: { code: "INVALID_REQUEST", isRetryable: false } });
    });
});
