import type { LiveChange } from "@cadence/contracts/live";
import { eq } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { Env } from "../types/env";
import type { AppContext } from "./types";
import { AppError, createErrorBody } from "./errors";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyOptions } from "jose";
import { getRequestId, setRequestErrorCode } from "./request-log";
import { logger, hashIdentifier, issuesFromError } from "./log";
import { getDbClient } from "./db";
import { withRls } from "./rls";
import { users } from "../db/schema";
import { getRateLimitRedis } from "./redis";
import { tracing } from "cloudflare:workers";

export const MISTWOOD_RESOURCE = "https://api.cadenceapp.cloud";

let jwksCache: ReturnType<typeof createRemoteJWKSet> | null = null;
let cachedUrl = "";

const CLOCK_TOLERANCE_SECONDS = 30;

export function toBase64Url(bytes: Uint8Array): string {
    let bin = "";
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function fromBase64Url(input: string): Uint8Array<ArrayBuffer> {
    const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
    return Uint8Array.from(atob(padded), (ch) => ch.charCodeAt(0));
}

export type AuthVariables = {
    userId: string;
    requestId: string;
    requestStartedAt: number;
    errorCode?: string;
    logged?: boolean;
    liveAudience?: string[];
    liveChanges?: LiveChange[];
};

export interface MistwoodUserinfo {
    sub?: string;
    name?: string;
    email?: string;
    picture?: string;
}

const USERINFO_TIMEOUT_MS = 5_000;

export async function fetchMistwoodUserinfo(issuer: string, authorization: string): Promise<MistwoodUserinfo | null> {
    try {
        const res = await fetch(`${issuer.replace(/\/$/, "")}/oauth2/userinfo`, {
            headers: { Authorization: authorization },
            signal: AbortSignal.timeout(USERINFO_TIMEOUT_MS),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as Record<string, unknown>;
        return {
            sub: typeof data.sub === "string" ? data.sub : undefined,
            name: typeof data.name === "string" ? data.name : undefined,
            email: typeof data.email === "string" ? data.email : undefined,
            picture: typeof data.picture === "string" ? data.picture : undefined,
        };
    } catch {
        return null;
    }
}

function parseCsvList(value?: string | null) {
    if (!value) return [];
    return value
        .split(",")
        .map((entry) => entry.trim().toLowerCase())
        .filter(Boolean);
}

export function isAdminUser(env: Env, identity: { userId: string }) {
    const allowedUserIds = parseCsvList(env.ADMIN_USER_IDS);
    return allowedUserIds.includes(identity.userId.toLowerCase());
}

function classifyAuthFailure(error: unknown) {
    const message = (error instanceof Error ? error.message : "Invalid token").toLowerCase();

    if (isTransientKeyFailure(error)) {
        return new AppError(503, "AUTH_PROVIDER_UNAVAILABLE", "Authentication provider unavailable", true);
    }

    if (message.includes('"exp"') || message.includes("expired")) {
        return new AppError(401, "TOKEN_EXPIRED", "Session expired");
    }

    if (message.includes('"iss"') || message.includes("issuer")) {
        return new AppError(401, "INVALID_ISSUER", "Token issuer not trusted");
    }

    if (message.includes('"aud"') || message.includes("audience")) {
        return new AppError(401, "INVALID_AUDIENCE", "Token not intended for this API");
    }

    return new AppError(401, "UNAUTHORIZED", "Invalid token");
}

function respondWithError(c: AppContext, error: AppError) {
    setRequestErrorCode(c, error.code);
    return c.json(
        createErrorBody({
            code: error.code,
            message: error.message,
            status: error.statusCode,
            isRetryable: error.isRetryable,
            requestId: getRequestId(c),
        }),
        error.statusCode as ContentfulStatusCode,
    );
}

const ensuredUsers = new Set<string>();
const revokedBefore = new Map<string, number>();
const revokedCheckedAt = new Map<string, number>();

const DELETED_TTL_S = 60 * 60;
const REVOKED_TTL_S = 30 * 24 * 60 * 60;
const REVOKED_CHECK_TTL_MS = 30_000;
const MAX_CACHE_ENTRIES = 10_000;
const deletedKey = (userHash: string) => `deleted:${userHash}`;
const revokedKey = (userHash: string) => `revoked:${userHash}`;

function setBounded<V>(map: Map<string, V>, key: string, value: V) {
    if (map.has(key)) map.delete(key);
    else if (map.size >= MAX_CACHE_ENTRIES) {
        const oldest = map.keys().next().value;
        if (oldest !== undefined) map.delete(oldest);
    }
    map.set(key, value);
}

export async function markAccountDeleted(env: Env, userId: string): Promise<void> {
    ensuredUsers.delete(userId);
    await getRateLimitRedis(env)?.set(deletedKey(await hashIdentifier(userId)), "1", { ex: DELETED_TTL_S });
}

export async function markSessionRevoked(
    env: Env,
    userId: string,
    nowSeconds = Math.floor(Date.now() / 1000),
): Promise<void> {
    setBounded(revokedBefore, userId, Math.max(revokedBefore.get(userId) ?? 0, nowSeconds));
    setBounded(revokedCheckedAt, userId, Date.now());
    await getRateLimitRedis(env)?.set(revokedKey(await hashIdentifier(userId)), String(nowSeconds), {
        ex: REVOKED_TTL_S,
    });
}

async function readRevokedAt(env: Env, userId: string, known: number): Promise<number> {
    const redis = getRateLimitRedis(env);
    if (!redis) return known;
    const now = Date.now();
    let revokedAt = known;
    try {
        const stored = await redis.get(revokedKey(await hashIdentifier(userId)));
        const parsed = stored !== null && stored !== undefined ? Number(stored) : 0;
        if (Number.isFinite(parsed) && parsed > revokedAt) {
            revokedAt = parsed;
            setBounded(revokedBefore, userId, revokedAt);
        }
        setBounded(revokedCheckedAt, userId, now);
    } catch (error) {
        logger.warn("auth", "revocation_check_failed", { issues: issuesFromError(error) });
    }
    return revokedAt;
}

const revocationCovers = (revokedAt: number, issuedAtSeconds: number | undefined) =>
    issuedAtSeconds === undefined || issuedAtSeconds <= revokedAt;

export async function isSessionRevoked(
    env: Env,
    userId: string,
    issuedAtSeconds?: number,
    options?: { fresh?: boolean },
): Promise<boolean> {
    let revokedAt = revokedBefore.get(userId) ?? 0;
    if (revokedAt > 0 && revocationCovers(revokedAt, issuedAtSeconds)) {
        return true;
    }

    const lastChecked = revokedCheckedAt.get(userId);
    if (options?.fresh === true || lastChecked === undefined || Date.now() - lastChecked >= REVOKED_CHECK_TTL_MS) {
        revokedAt = await readRevokedAt(env, userId, revokedAt);
    }

    if (revokedAt <= 0) return false;
    return revocationCovers(revokedAt, issuedAtSeconds);
}

export async function ensureUserExists(env: Env, userId: string, authorization?: string) {
    const deleted = await getRateLimitRedis(env)
        ?.get(deletedKey(await hashIdentifier(userId)))
        .catch(() => null);
    if (deleted) {
        ensuredUsers.delete(userId);
        throw new AppError(401, "UNAUTHORIZED", "This account was deleted");
    }
    if (ensuredUsers.has(userId)) return;
    const db = getDbClient(env);
    const existing = await withRls(db, userId, async (tx) =>
        tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1),
    );
    if (existing.length === 0) {
        const info = await userinfoFor(env, authorization);
        const picture = info?.picture?.trim() || null;
        await withRls(db, userId, async (tx) => {
            await tx
                .insert(users)
                .values(newUserRow(userId, picture, info?.name))
                .onConflictDoNothing();
        });
    }
    if (ensuredUsers.size >= 10_000) ensuredUsers.clear();
    ensuredUsers.add(userId);
}

export const userinfoFor = async (env: Env, authorization: string | undefined) =>
    authorization && env.MISTWOOD_ISSUER ? fetchMistwoodUserinfo(env.MISTWOOD_ISSUER, authorization) : null;

export function newUserRow(userId: string, picture: string | null, name?: string | null) {
    const trimmedName = name?.trim().slice(0, 64) || undefined;
    return {
        id: userId,
        ...(picture ? { image: picture } : {}),
        ...(trimmedName ? { settings: { profile: { name: trimmedName } } } : {}),
    };
}

function keySetFor(jwksUrl: string) {
    if (!jwksCache || cachedUrl !== jwksUrl) {
        jwksCache = createRemoteJWKSet(new URL(jwksUrl), {
            cooldownDuration: 30000,
            timeoutDuration: 5000,
        });
        cachedUrl = jwksUrl;
    }
    return jwksCache;
}

function isTransientKeyFailure(err: unknown) {
    const { code, message } = (err ?? {}) as { code?: string; message?: string };
    return (
        code === "ERR_JOSE_GENERIC" ||
        code === "ERR_JWKS_TIMEOUT" ||
        Boolean(message?.includes("fetch") || message?.includes("network"))
    );
}

const MAX_VERIFY_ATTEMPTS = 3;

async function verifyToken(token: string, keySet: ReturnType<typeof createRemoteJWKSet>, options: JWTVerifyOptions) {
    for (let attempt = 1; ; attempt++) {
        try {
            return (await tracing.enterSpan("auth.verify", () => jwtVerify(token, keySet, options))).payload;
        } catch (err) {
            if (!isTransientKeyFailure(err) || attempt >= MAX_VERIFY_ATTEMPTS) throw err;
            await new Promise((res) => setTimeout(res, Math.pow(2, attempt) * 100));
        }
    }
}

function requireIssuer(env: Env) {
    const issuer = env.MISTWOOD_ISSUER?.replace(/\/$/, "");
    if (!issuer) {
        throw new AppError(500, "AUTH_MISCONFIGURED", "Missing MISTWOOD_ISSUER");
    }
    return issuer;
}

export async function verifyAppToken(
    env: Env,
    token: string,
    options?: { freshRevocation?: boolean; allowExpired?: boolean },
): Promise<{ userId: string }> {
    try {
        const issuer = requireIssuer(env);

        const payload = await verifyToken(token, keySetFor(`${issuer}/.well-known/jwks.json`), {
            issuer,
            audience: MISTWOOD_RESOURCE,
            algorithms: ["EdDSA"],
            clockTolerance: options?.allowExpired ? REVOKED_TTL_S : CLOCK_TOLERANCE_SECONDS,
        });

        if (!payload?.sub) {
            throw new AppError(401, "UNAUTHORIZED", "Missing subject in token");
        }
        const iat = typeof payload.iat === "number" ? payload.iat : undefined;
        if (await isSessionRevoked(env, payload.sub, iat, { fresh: options?.freshRevocation })) {
            throw new AppError(401, "UNAUTHORIZED", "Session revoked");
        }
        return { userId: payload.sub };
    } catch (e) {
        throw e instanceof AppError ? e : classifyAuthFailure(e);
    }
}

// A database failure here must not fail the request; an AppError (deleted account) must.
async function syncUser(env: Env, userId: string, authorization: string) {
    try {
        await tracing.enterSpan("auth.user.ensure", () => ensureUserExists(env, userId, authorization));
    } catch (dbErr) {
        if (dbErr instanceof AppError) throw dbErr;
        logger.error("auth", "user_sync_failed", {
            userHash: await hashIdentifier(userId),
            issues: issuesFromError(dbErr),
        });
    }
}

export const authMiddleware = createMiddleware<{
    Bindings: Env;
    Variables: AuthVariables;
}>(async (c, next) => {
    const header = c.req.header("Authorization");

    try {
        if (!header?.startsWith("Bearer ")) {
            throw new AppError(401, "UNAUTHORIZED", "Missing token");
        }

        const { userId } = await verifyAppToken(c.env, header.slice(7));

        c.set("userId", userId);

        const isWrite = c.req.method !== "GET" && c.req.method !== "HEAD";
        if (isWrite) await syncUser(c.env, userId, header);
    } catch (e: unknown) {
        return respondWithError(c, e instanceof AppError ? e : classifyAuthFailure(e));
    }

    await next();
});
