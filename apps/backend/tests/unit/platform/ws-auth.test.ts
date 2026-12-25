import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from "jose";

const keys = vi.hoisted(() => ({ resolve: null as null | ((...args: any[]) => Promise<any>) }));
const dbMock = vi.hoisted(() => ({
    inserted: [] as Array<Record<string, unknown>>,
    existing: [] as Array<{ id: string }>,
}));

vi.mock("jose", async (importOriginal) => ({
    ...(await importOriginal<typeof import("jose")>()),
    createRemoteJWKSet:
        () =>
        (...args: any[]) =>
            keys.resolve!(...args),
}));

vi.mock("../../../src/platform/db", () => ({ getDbClient: () => ({}) }));
vi.mock("../../../src/platform/rls", () => ({
    withRls: async (_db: unknown, _userId: string, fn: (tx: any) => Promise<any>) =>
        fn({
            select: () => ({
                from: () => ({
                    where: () => ({
                        limit: async () => dbMock.existing,
                    }),
                }),
            }),
            insert: () => ({
                values: (row: Record<string, unknown>) => ({
                    onConflictDoNothing: async () => {
                        dbMock.inserted.push(row);
                    },
                }),
            }),
        }),
}));

const redisMock = vi.hoisted(() => ({
    get: vi.fn(async () => null as string | null),
    set: vi.fn(async () => "OK"),
}));

vi.mock("../../../src/platform/redis", () => ({
    getRateLimitRedis: () => redisMock,
}));

import {
    ensureUserExists,
    isSessionRevoked,
    markSessionRevoked,
    MISTWOOD_RESOURCE,
    verifyAppToken,
} from "../../../src/platform/auth";

const PROD_ISSUER = "https://ep-bold-hat-behq8bra.neonauth.c-9.us-east-2.aws.neon.tech/accounts/auth";
const DEV_ISSUER = "https://ep-bold-unit-beztisnz.neonauth.c-9.us-east-2.aws.neon.tech/accounts/auth";
const OLD_NEON_ISSUER = "https://ep-orange-frost-bbu28rxx.neonauth.c-15.us-east-1.aws.neon.tech/neondb/auth";
const SUB = "22222222-2222-4222-8222-222222222222";

const prodEnv = { MISTWOOD_ISSUER: PROD_ISSUER, DEPLOYMENT_STAGE: "production" } as any;

let signing: CryptoKey;

beforeAll(async () => {
    const pair = await generateKeyPair("EdDSA");
    signing = pair.privateKey;
    const jwk: JWK = { ...(await exportJWK(pair.publicKey)), alg: "EdDSA", kid: "mw1" };
    keys.resolve = createLocalJWKSet({ keys: [jwk] });
});

afterEach(() => {
    dbMock.inserted = [];
    dbMock.existing = [];
    redisMock.get.mockReset();
    redisMock.get.mockResolvedValue(null);
    redisMock.set.mockClear();
    vi.restoreAllMocks();
});

const sign = (iss: string, aud: string | string[]) =>
    new SignJWT({})
        .setProtectedHeader({ alg: "EdDSA", kid: "mw1" })
        .setIssuer(iss)
        .setAudience(aud)
        .setSubject(SUB)
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(signing);

describe("Mistwood token verification", () => {
    it("accepts a Mistwood token with [resource, userinfo] audience", async () => {
        const token = await sign(PROD_ISSUER, [MISTWOOD_RESOURCE, `${PROD_ISSUER}/oauth2/userinfo`]);
        expect(await verifyAppToken(prodEnv, token)).toEqual({ userId: SUB });
    });

    it("rejects a Mistwood token for another app's audience", async () => {
        const token = await sign(PROD_ISSUER, ["https://check.mistwood.app", `${PROD_ISSUER}/oauth2/userinfo`]);
        await expect(verifyAppToken(prodEnv, token)).rejects.toMatchObject({
            statusCode: 401,
            code: "INVALID_AUDIENCE",
        });
    });

    it("rejects a Mistwood dev-issuer token on production config", async () => {
        const token = await sign(DEV_ISSUER, [MISTWOOD_RESOURCE, `${DEV_ISSUER}/oauth2/userinfo`]);
        await expect(verifyAppToken(prodEnv, token)).rejects.toMatchObject({
            statusCode: 401,
            code: "INVALID_ISSUER",
        });
    });

    it("rejects an old Cadence Neon Auth token", async () => {
        const token = await sign(OLD_NEON_ISSUER, MISTWOOD_RESOURCE);
        await expect(verifyAppToken(prodEnv, token)).rejects.toMatchObject({
            statusCode: 401,
            code: "INVALID_ISSUER",
        });
    });

    it("seeds profile.name and image from userinfo on a first request", async () => {
        const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
            new Response(
                JSON.stringify({
                    sub: SUB,
                    name: "  Grace Hopper  ",
                    picture: "https://example.test/grace.png",
                }),
                { status: 200, headers: { "Content-Type": "application/json" } },
            ),
        );

        await ensureUserExists(prodEnv, SUB, "Bearer test-access-token");

        expect(fetchMock).toHaveBeenCalledWith(`${PROD_ISSUER}/oauth2/userinfo`, {
            headers: { Authorization: "Bearer test-access-token" },
            signal: expect.any(AbortSignal),
        });
        expect(dbMock.inserted).toEqual([
            {
                id: SUB,
                image: "https://example.test/grace.png",
                settings: { profile: { name: "Grace Hopper" } },
            },
        ]);
    });

    it("asks Redis about deletion only for users it does not know yet", async () => {
        const userId = "66666666-6666-4666-8666-666666666666";
        redisMock.get.mockResolvedValueOnce("1");
        await expect(ensureUserExists(prodEnv, userId)).rejects.toMatchObject({ statusCode: 401 });
        await ensureUserExists(prodEnv, userId, "Bearer test-access-token");
        redisMock.get.mockClear();
        await ensureUserExists(prodEnv, userId);
        expect(redisMock.get).not.toHaveBeenCalled();
    });

    it("caches Redis revocation lookups per isolate for 30s unless fresh is requested", async () => {
        const userId = "44444444-4444-4444-8444-444444444444";
        const now = Math.floor(Date.now() / 1000);
        expect(await isSessionRevoked(prodEnv, userId, now)).toBe(false);
        expect(await isSessionRevoked(prodEnv, userId, now)).toBe(false);
        expect(redisMock.get).toHaveBeenCalledTimes(1);

        redisMock.get.mockResolvedValueOnce(String(now + 10));
        expect(await isSessionRevoked(prodEnv, userId, now, { fresh: true })).toBe(true);
        expect(redisMock.get).toHaveBeenCalledTimes(2);
    });

    it("verifyAppToken with allowExpired accepts a recently expired token unless revoked", async () => {
        const sub = "55555555-5555-4555-8555-555555555555";
        const now = Math.floor(Date.now() / 1000);
        const expired = await new SignJWT({})
            .setProtectedHeader({ alg: "EdDSA", kid: "mw1" })
            .setIssuer(PROD_ISSUER)
            .setAudience(MISTWOOD_RESOURCE)
            .setSubject(sub)
            .setIssuedAt(now - 3600)
            .setExpirationTime(now - 60)
            .sign(signing);

        await expect(verifyAppToken(prodEnv, expired)).rejects.toMatchObject({
            statusCode: 401,
            code: "TOKEN_EXPIRED",
        });
        expect(await verifyAppToken(prodEnv, expired, { allowExpired: true, freshRevocation: true })).toEqual({
            userId: sub,
        });

        await markSessionRevoked(prodEnv, sub, now - 10);
        await expect(
            verifyAppToken(prodEnv, expired, { allowExpired: true, freshRevocation: true }),
        ).rejects.toMatchObject({ statusCode: 401, code: "UNAUTHORIZED" });
    });
});

it("markSessionRevoked fails loudly when Redis can't store the revocation", async () => {
    redisMock.set.mockRejectedValueOnce(new Error("redis down"));
    await expect(markSessionRevoked(prodEnv, crypto.randomUUID())).rejects.toThrow("redis down");
});
