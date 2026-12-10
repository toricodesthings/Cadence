import { eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { deleteCookie, setCookie } from "hono/cookie";
import type { Context } from "hono";
import type { Env } from "../../types/env";
import { appOrigin, getDeploymentStage, isAllowedOrigin } from "../../types/env";
import {
    fetchMistwoodUserinfo,
    isSessionRevoked,
    MISTWOOD_RESOURCE,
    verifyAppToken,
    type AuthVariables,
} from "../../platform/auth";
import { getDbClient } from "../../platform/db";
import { AppError, createErrorBody } from "../../platform/errors";
import { withRls } from "../../platform/rls";
import { users } from "../../db/schema";

const SESSION_PATH = "/api/v1/session";
// __Host- needs Path=/ and no Domain, so no sibling *.cadenceapp.cloud page can plant or overwrite these.
const FLOW_COOKIE = "__Host-cadence_flow";
const RT_COOKIE = "__Host-cadence_rt";
const AT_COOKIE = "__Host-cadence_at";
const USER_COOKIE = "__Host-cadence_user";

const FLOW_MAX_AGE_S = 10 * 60;
const RT_MAX_AGE_S = 30 * 24 * 60 * 60;
const REFRESH_MARGIN_S = 120;
const TOKEN_TIMEOUT_MS = 10_000;
const REVOKE_TIMEOUT_MS = 5_000;
// Browsers drop a cookie over 4 KB; imported pictures can be data URLs far larger than that.
const MAX_COOKIE_PICTURE = 1024;
const SCOPES = "openid profile email offline_access";
const DESKTOP_PORTS = new Set(["61827", "61828"]);

export interface SessionUser {
    sub: string;
    email: string | null;
    /** Absent when the picture is too large for the cookie; it is then read from users.image. */
    picture?: string | null;
    signedInAt?: number;
}

interface FlowState {
    state: string;
    verifier: string;
    returnTo: string;
}

function toBase64Url(bytes: Uint8Array): string {
    let bin = "";
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(input: string): string {
    const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
    return atob(padded);
}

function randomBase64Url(byteLength: number): string {
    const bytes = new Uint8Array(byteLength);
    crypto.getRandomValues(bytes);
    return toBase64Url(bytes);
}

async function pkceChallenge(verifier: string): Promise<string> {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
    return toBase64Url(new Uint8Array(digest));
}

function encodeJsonCookie(value: unknown): string {
    return toBase64Url(new TextEncoder().encode(JSON.stringify(value)));
}

function decodeJsonCookie<T>(raw?: string): T | null {
    if (!raw) return null;
    try {
        const bytes = Uint8Array.from(fromBase64Url(raw), (c) => c.charCodeAt(0));
        return JSON.parse(new TextDecoder().decode(bytes)) as T;
    } catch {
        return null;
    }
}

async function sessionCookieKey(secret: string): Promise<CryptoKey> {
    return crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(`cadence-session-cookie-v1:${secret}`),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign", "verify"],
    );
}

export async function signUserCookie(user: SessionUser, secret: string): Promise<string> {
    const payload = encodeJsonCookie(user);
    const sig = await crypto.subtle.sign("HMAC", await sessionCookieKey(secret), new TextEncoder().encode(payload));
    return `${payload}.${toBase64Url(new Uint8Array(sig))}`;
}

async function verifyUserCookie(raw: string | undefined, secret: string): Promise<SessionUser | null> {
    if (!raw) return null;
    const dot = raw.indexOf(".");
    if (dot <= 0 || dot === raw.length - 1 || raw.indexOf(".", dot + 1) !== -1) return null;
    try {
        const payload = raw.slice(0, dot);
        const sigBytes = Uint8Array.from(fromBase64Url(raw.slice(dot + 1)), (c) => c.charCodeAt(0));
        const valid = await crypto.subtle.verify(
            "HMAC",
            await sessionCookieKey(secret),
            sigBytes,
            new TextEncoder().encode(payload),
        );
        if (!valid) return null;
        return decodeJsonCookie<SessionUser>(payload);
    } catch {
        return null;
    }
}

// HTTP/3 clients (iOS Safari) send several Cookie fields, which the Workers runtime joins with ", " instead of "; ".
function getCookie(c: Context, name: string): string | undefined {
    for (const pair of (c.req.header("cookie") ?? "").split(/;\s*|,\s*(?=[^\s=;,]+=)/)) {
        const eq = pair.indexOf("=");
        if (eq <= 0 || pair.slice(0, eq).trim() !== name) continue;
        const value = pair.slice(eq + 1).trim();
        try {
            return decodeURIComponent(value);
        } catch {
            return value;
        }
    }
    return undefined;
}

function decodeJwtPayload(token: string): { sub?: string; exp?: number; iat?: number } | null {
    const parts = token.split(".");
    if (parts.length !== 3 || !parts[1]) return null;
    try {
        return JSON.parse(fromBase64Url(parts[1])) as { sub?: string; exp?: number; iat?: number };
    } catch {
        return null;
    }
}

function safeReturnPath(raw?: string | null): string {
    if (
        !raw ||
        !raw.startsWith("/") ||
        raw.startsWith("//") ||
        raw.startsWith("/api/") ||
        raw.includes("\\") ||
        raw.length > 2048 ||
        /[\x00-\x1f\x7f]/.test(raw)
    )
        return "/";
    return raw;
}

function callbackOrigin(env: Env): string {
    return getDeploymentStage(env) === "development" ? "http://localhost:8787" : appOrigin(env);
}

function basicAuthHeader(clientId: string, clientSecret: string): string {
    return `Basic ${btoa(`${encodeURIComponent(clientId)}:${encodeURIComponent(clientSecret)}`)}`;
}

function cookieOptions(maxAge: number) {
    return {
        httpOnly: true,
        secure: true,
        sameSite: "Lax" as const,
        path: "/",
        maxAge,
    };
}

function clearSessionCookies(c: Context) {
    for (const name of [RT_COOKIE, AT_COOKIE, USER_COOKIE]) {
        deleteCookie(c, name, { path: "/", secure: true, httpOnly: true, sameSite: "Lax" });
    }
}

function requireOAuthConfig(env: Env, requireSecret = false) {
    const issuer = env.MISTWOOD_ISSUER?.replace(/\/$/, "");
    const clientId = env.MISTWOOD_CLIENT_ID?.trim();
    const clientSecret = env.MISTWOOD_CLIENT_SECRET?.trim();
    if (!issuer || !clientId || (requireSecret && !clientSecret)) {
        throw new AppError(500, "AUTH_MISCONFIGURED", "Mistwood OAuth is not configured");
    }
    return { issuer, clientId, clientSecret: clientSecret ?? "" };
}

function accessTokenMaxAge(token: string, expiresIn?: number): number {
    const exp = decodeJwtPayload(token)?.exp;
    if (typeof exp === "number") {
        return Math.max(0, Math.floor(exp - Date.now() / 1000));
    }
    if (typeof expiresIn === "number" && expiresIn > 0) {
        return Math.floor(expiresIn);
    }
    return 3600;
}

export async function syncUserProfile(env: Env, userId: string, picture: string | null, name?: string) {
    if (!env.HYPERDRIVE) return;
    try {
        const db = getDbClient(env);
        const trimmedName = name?.trim().slice(0, 64) || undefined;
        await withRls(db, userId, async (tx) => {
            await tx
                .insert(users)
                .values({
                    id: userId,
                    ...(picture ? { image: picture } : {}),
                    ...(trimmedName ? { settings: { profile: { name: trimmedName } } } : {}),
                })
                .onConflictDoUpdate({
                    target: users.id,
                    set: { image: picture },
                    setWhere: sql`${users.image} IS DISTINCT FROM ${picture} AND ${users.settings} -> 'profile' ->> 'picture' IS NULL`,
                });
        });
    } catch {}
}

async function storedPicture(env: Env, userId: string): Promise<string | null> {
    if (!env.HYPERDRIVE) return null;
    try {
        const [row] = await withRls(getDbClient(env), userId, (tx) =>
            tx.select({ image: users.image }).from(users).where(eq(users.id, userId)).limit(1),
        );
        return row?.image ?? null;
    } catch {
        return null;
    }
}

interface MistwoodTokenBody {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
}

async function exchangeMistwoodTokens(
    issuer: string,
    clientId: string,
    clientSecret: string,
    params: Record<string, string>,
): Promise<{ status: number; ok: boolean; body: MistwoodTokenBody } | null> {
    try {
        const res = await fetch(`${issuer}/oauth2/token`, {
            method: "POST",
            headers: {
                Authorization: basicAuthHeader(clientId, clientSecret),
                "Content-Type": "application/x-www-form-urlencoded",
            },
            body: new URLSearchParams({ ...params, resource: MISTWOOD_RESOURCE }),
            signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
        });
        const body = (await res.json().catch(() => ({}))) as MistwoodTokenBody;
        return { status: res.status, ok: res.ok, body };
    } catch {
        return null;
    }
}

async function revokeRefreshToken(env: Env, refreshToken: string | undefined): Promise<void> {
    if (!refreshToken || !env.MISTWOOD_ISSUER || !env.MISTWOOD_CLIENT_ID || !env.MISTWOOD_CLIENT_SECRET) return;
    const issuer = env.MISTWOOD_ISSUER.replace(/\/$/, "");
    try {
        await fetch(`${issuer}/oauth2/revoke`, {
            method: "POST",
            headers: {
                Authorization: basicAuthHeader(env.MISTWOOD_CLIENT_ID, env.MISTWOOD_CLIENT_SECRET),
                "Content-Type": "application/x-www-form-urlencoded",
            },
            body: new URLSearchParams({ token: refreshToken, token_type_hint: "refresh_token" }),
            signal: AbortSignal.timeout(REVOKE_TIMEOUT_MS),
        });
    } catch {}
}

async function persistMistwoodSession(
    c: Context<{ Bindings: Env; Variables: AuthVariables }>,
    issuer: string,
    clientSecret: string,
    body: { access_token: string; refresh_token?: string; expires_in?: number },
    fallbackUser?: SessionUser | null,
): Promise<SessionUser> {
    const info = await fetchMistwoodUserinfo(issuer, `Bearer ${body.access_token}`);
    const jwtPayload = decodeJwtPayload(body.access_token);
    const sub = info?.sub ?? jwtPayload?.sub ?? "";
    const signedInAt = jwtPayload?.iat ?? Math.floor(Date.now() / 1000);
    const user: SessionUser = {
        sub,
        email: info?.email ?? fallbackUser?.email ?? null,
        picture: info?.picture ?? (fallbackUser ? fallbackUser.picture : null),
        signedInAt,
    };

    if (sub && info) {
        await syncUserProfile(c.env, sub, info.picture ?? null, info.name);
    }

    const atMaxAge = accessTokenMaxAge(body.access_token, body.expires_in);
    setCookie(c, AT_COOKIE, body.access_token, cookieOptions(atMaxAge));
    const cookieUser =
        user.picture && user.picture.length > MAX_COOKIE_PICTURE ? { ...user, picture: undefined } : user;
    setCookie(c, USER_COOKIE, await signUserCookie(cookieUser, clientSecret), cookieOptions(RT_MAX_AGE_S));
    if (body.refresh_token) {
        setCookie(c, RT_COOKIE, body.refresh_token, cookieOptions(RT_MAX_AGE_S));
    }
    return { sub: user.sub, email: user.email, picture: user.picture ?? null };
}

const COOKIE_POSTS = new Set([`${SESSION_PATH}/token`, `${SESSION_PATH}/sign-out`]);

export const sessionRoutes = new Hono<{ Bindings: Env; Variables: AuthVariables }>()
    .use(async (c, next) => {
        // SameSite=Lax still lets a sibling *.cadenceapp.cloud page post these with the session cookies.
        const origin = c.req.header("Origin");
        if (c.req.method === "POST" && COOKIE_POSTS.has(c.req.path) && origin && !isAllowedOrigin(origin, c.env)) {
            throw new AppError(403, "FORBIDDEN", "Request origin not allowed");
        }
        await next();
        c.header("Cache-Control", "no-store");
    })
    .post("/token", async (c) => {
        const { issuer, clientId, clientSecret } = requireOAuthConfig(c.env, true);
        const currentAt = getCookie(c, AT_COOKIE);
        const currentUser = await verifyUserCookie(getCookie(c, USER_COOKIE), clientSecret);
        const refreshToken = getCookie(c, RT_COOKIE);
        const atPayload = currentAt ? decodeJwtPayload(currentAt) : null;

        if (!currentUser?.sub) {
            if (refreshToken) await revokeRefreshToken(c.env, refreshToken);
            clearSessionCookies(c);
            throw new AppError(401, "UNAUTHORIZED", "No active session");
        }

        const issuedAt =
            atPayload?.sub === currentUser.sub &&
            typeof atPayload.iat === "number" &&
            typeof currentUser.signedInAt === "number"
                ? Math.min(atPayload.iat, currentUser.signedInAt)
                : (currentUser.signedInAt ?? (atPayload?.sub === currentUser.sub ? atPayload.iat : undefined));

        if (await isSessionRevoked(c.env, currentUser.sub, issuedAt, { fresh: true })) {
            await revokeRefreshToken(c.env, refreshToken);
            clearSessionCookies(c);
            throw new AppError(401, "UNAUTHORIZED", "Session revoked");
        }

        if (currentAt && atPayload?.sub === currentUser.sub) {
            const exp = atPayload?.exp;
            if (typeof exp === "number" && exp - Date.now() / 1000 > REFRESH_MARGIN_S) {
                return c.json({
                    data: {
                        token: currentAt,
                        user: {
                            sub: currentUser.sub,
                            email: currentUser.email,
                            picture:
                                currentUser.picture === undefined
                                    ? await storedPicture(c.env, currentUser.sub)
                                    : currentUser.picture,
                        },
                    },
                });
            }
        }

        if (!refreshToken) {
            clearSessionCookies(c);
            throw new AppError(401, "UNAUTHORIZED", "No active session");
        }

        const tokenRes = await exchangeMistwoodTokens(issuer, clientId, clientSecret, {
            grant_type: "refresh_token",
            refresh_token: refreshToken,
        });
        if (!tokenRes || tokenRes.status >= 500) {
            throw new AppError(503, "AUTH_PROVIDER_UNAVAILABLE", "Authentication provider unavailable", true);
        }

        const { body } = tokenRes;
        if (!tokenRes.ok || !body.access_token) {
            if (body.error === "invalid_grant" || tokenRes.status === 400 || tokenRes.status === 401) {
                clearSessionCookies(c);
                throw new AppError(401, "UNAUTHORIZED", "Session expired");
            }
            throw new AppError(503, "AUTH_PROVIDER_UNAVAILABLE", "Authentication provider unavailable", true);
        }

        const user = await persistMistwoodSession(
            c,
            issuer,
            clientSecret,
            { access_token: body.access_token, refresh_token: body.refresh_token, expires_in: body.expires_in },
            currentUser,
        );
        return c.json({ data: { token: body.access_token, user } });
    })
    .post("/check", async (c) => {
        const header = c.req.header("Authorization");
        if (!header?.startsWith("Bearer ")) {
            throw new AppError(401, "UNAUTHORIZED", "Missing token");
        }
        await verifyAppToken(c.env, header.slice(7), { freshRevocation: true, allowExpired: true });
        return c.body(null, 204);
    })
    .post("/sign-out", async (c) => {
        await revokeRefreshToken(c.env, getCookie(c, RT_COOKIE));
        deleteCookie(c, FLOW_COOKIE, { path: "/", secure: true, httpOnly: true, sameSite: "Lax" });
        clearSessionCookies(c);
        return c.body(null, 204);
    })
    .get("/sign-in", async (c) => {
        const { issuer, clientId } = requireOAuthConfig(c.env);
        const returnTo = safeReturnPath(c.req.query("return"));
        const state = randomBase64Url(24);
        const verifier = randomBase64Url(32);
        const challenge = await pkceChallenge(verifier);

        setCookie(
            c,
            FLOW_COOKIE,
            encodeJsonCookie({ state, verifier, returnTo } satisfies FlowState),
            cookieOptions(FLOW_MAX_AGE_S),
        );

        const redirectUri = `${callbackOrigin(c.env)}/api/v1/session/callback`;
        const authorizeUrl = new URL(`${issuer}/oauth2/authorize`);
        authorizeUrl.searchParams.set("response_type", "code");
        authorizeUrl.searchParams.set("client_id", clientId);
        authorizeUrl.searchParams.set("redirect_uri", redirectUri);
        authorizeUrl.searchParams.set("scope", SCOPES);
        authorizeUrl.searchParams.set("resource", MISTWOOD_RESOURCE);
        authorizeUrl.searchParams.set("state", state);
        authorizeUrl.searchParams.set("code_challenge", challenge);
        authorizeUrl.searchParams.set("code_challenge_method", "S256");

        return c.redirect(authorizeUrl.toString(), 302);
    })
    .get("/callback", async (c) => {
        const flow = decodeJsonCookie<FlowState>(getCookie(c, FLOW_COOKIE));
        deleteCookie(c, FLOW_COOKIE, { path: "/", secure: true, httpOnly: true, sameSite: "Lax" });

        const code = c.req.query("code");
        const state = c.req.query("state");
        const error = c.req.query("error");
        const origin = appOrigin(c.env);

        if (error || !code || !state || !flow || flow.state !== state) {
            return c.redirect(`${origin}/auth?auth_error=STATE`, 302);
        }

        const { issuer, clientId, clientSecret } = requireOAuthConfig(c.env, true);
        const redirectUri = `${callbackOrigin(c.env)}/api/v1/session/callback`;

        const tokenRes = await exchangeMistwoodTokens(issuer, clientId, clientSecret, {
            grant_type: "authorization_code",
            code,
            code_verifier: flow.verifier,
            redirect_uri: redirectUri,
        });
        if (!tokenRes || !tokenRes.ok || !tokenRes.body.access_token) {
            return c.redirect(`${origin}/auth?auth_error=EXCHANGE`, 302);
        }

        await persistMistwoodSession(c, issuer, clientSecret, {
            access_token: tokenRes.body.access_token,
            refresh_token: tokenRes.body.refresh_token,
            expires_in: tokenRes.body.expires_in,
        });

        return c.redirect(`${origin}${safeReturnPath(flow.returnTo)}`, 302);
    })
    .get("/desktop", (c) => {
        const state = c.req.query("state") ?? "";
        const dot = state.indexOf(".");
        const port = dot > 0 ? state.slice(0, dot) : "";
        const rest = dot > 0 ? state.slice(dot + 1) : "";
        if (!DESKTOP_PORTS.has(port) || !rest) {
            return c.json(
                createErrorBody({ code: "INVALID_REQUEST", message: "Invalid desktop callback state", status: 400 }),
                400,
            );
        }

        const target = new URL(`http://127.0.0.1:${port}/callback`);
        const code = c.req.query("code");
        const error = c.req.query("error");
        if (code) target.searchParams.set("code", code);
        if (error) target.searchParams.set("error", error);
        target.searchParams.set("state", state);

        return c.redirect(target.toString(), 302);
    });
