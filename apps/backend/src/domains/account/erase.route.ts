import { Hono, type Context } from "hono";
import { z } from "zod";
import type { Env } from "../../types/env";
import { markSessionRevoked, type AuthVariables } from "../../platform/auth";
import { AppError } from "../../platform/errors";
import { forgetCodeMode } from "../mcp/code-mode";
import { revokeAllGrants } from "../mcp/oauth";
import { revokeLiveSessions } from "../push/reminder-clock";
import { closeUserSockets, eraseUser } from "./account.route";

const eraseBodySchema = z.object({
    sub: z.uuid(),
});

const revokeBodySchema = z.object({
    sub: z.uuid(),
    reason: z.enum(["disconnected", "signed_out"]).default("signed_out"),
});

async function secretsEqual(provided: string, expected: string): Promise<boolean> {
    const enc = new TextEncoder();
    const [a, b] = await Promise.all([
        crypto.subtle.digest("SHA-256", enc.encode(provided)),
        crypto.subtle.digest("SHA-256", enc.encode(expected)),
    ]);
    const subtle = crypto.subtle as SubtleCrypto & {
        timingSafeEqual?: (a: ArrayBuffer | ArrayBufferView, b: ArrayBuffer | ArrayBufferView) => boolean;
    };
    if (typeof subtle.timingSafeEqual === "function") {
        return subtle.timingSafeEqual(a, b);
    }
    const va = new Uint8Array(a);
    const vb = new Uint8Array(b);
    let diff = 0;
    for (let i = 0; i < va.length; i++) diff |= va[i]! ^ vb[i]!;
    return diff === 0;
}

async function assertMistwoodSecret(c: Context<{ Bindings: Env; Variables: AuthVariables }>): Promise<void> {
    const expected = c.env.MISTWOOD_ERASE_SECRET?.trim();
    if (!expected) {
        throw new AppError(503, "ACCOUNT_DELETION_UNAVAILABLE", "Account erasure is not configured");
    }

    const header = c.req.header("Authorization");
    if (!header?.startsWith("Bearer ")) {
        throw new AppError(401, "UNAUTHORIZED", "Missing erase secret");
    }

    if (!(await secretsEqual(header.slice(7), expected))) {
        throw new AppError(401, "UNAUTHORIZED", "Invalid erase secret");
    }
}

export const eraseRoutes = new Hono<{ Bindings: Env; Variables: AuthVariables }>().post("/", async (c) => {
    await assertMistwoodSecret(c);
    const raw = await c.req.json().catch(() => null);
    const parsed = eraseBodySchema.safeParse(raw);
    if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid sub");
    }

    await eraseUser(c.env, parsed.data.sub);
    return c.body(null, 204);
});

export const revokeRoutes = new Hono<{ Bindings: Env; Variables: AuthVariables }>().post("/", async (c) => {
    await assertMistwoodSecret(c);
    const raw = await c.req.json().catch(() => null);
    const parsed = revokeBodySchema.safeParse(raw);
    if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid sub");
    }

    const { sub, reason } = parsed.data;
    await markSessionRevoked(c.env, sub);
    await Promise.all([
        revokeLiveSessions(c.env, sub, reason),
        closeUserSockets(c.env, sub),
        // Assistants act as the user in Cadence, so they lose access along with Cadence itself.
        reason === "disconnected" && revokeAllGrants(c.env, sub).then(() => forgetCodeMode(c.env, sub)),
    ]);
    return c.body(null, 204);
});
