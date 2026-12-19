import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { apiAs, createTestApp } from "../../../support/app";
import { asOwner, createUser, startTestDb } from "../../../support/db";
import type { Env } from "../../../../src/types/env";

vi.mock("../../../../src/platform/db", async (orig) => ({
    ...(await orig<typeof import("../../../../src/platform/db")>()),
    getDbClient: (await import("../../../support/db")).getTestDb,
}));

import { avatarFileRoutes, avatarRoutes } from "../../../../src/domains/settings/avatar.route";
import { settingsRoutes } from "../../../../src/domains/settings/settings.route";
import { syncUserProfile } from "../../../../src/domains/session/session.route";

beforeAll(startTestDb);

const TINY_WEBP = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x16, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x4c, 0x08, 0, 0, 0, 0x2f, 0x01,
    0x40, 0, 0, 0, 0, 0, 0x45, 0x58, 0x49, 0x46, 0x02, 0, 0, 0, 0xaa, 0xbb,
]);
const MISTWOOD_PICTURE = "https://accounts.mistwood.link/api/picture/abc?v=1";

function createBucket() {
    const objects = new Map<string, Uint8Array>();
    return {
        objects,
        put: vi.fn(async (key: string, value: Uint8Array) => void objects.set(key, value)),
        get: vi.fn(async (key: string) => {
            const value = objects.get(key);
            return value ? { body: new Blob([value]).stream(), httpEtag: '"etag"' } : null;
        }),
        list: vi.fn(async ({ prefix }: { prefix: string }) => ({
            objects: [...objects.keys()].filter((key) => key.startsWith(prefix)).map((key) => ({ key })),
            truncated: false,
        })),
        delete: vi.fn(async (keys: string | string[]) => {
            for (const key of Array.isArray(keys) ? keys : [keys]) objects.delete(key);
        }),
    };
}

function uploadForm(bytes: Uint8Array = TINY_WEBP) {
    const form = new FormData();
    form.set("file", new File([bytes], "picture.webp", { type: "image/webp" }));
    return form;
}

const storedImage = (userId: string) =>
    asOwner(
        async (pg) =>
            (await pg.query<{ image: string | null }>("SELECT image FROM users WHERE id = $1", [userId])).rows[0].image,
    );

describe("avatar routes", () => {
    let bucket: ReturnType<typeof createBucket>;
    let userId: string;
    const app = () => createTestApp("/settings/avatar", avatarRoutes, userId);
    const upload = () =>
        app().request("/settings/avatar", { method: "PUT", body: uploadForm() }, { USER_ASSETS: bucket });

    beforeEach(async () => {
        bucket = createBucket();
        userId = await createUser({ image: MISTWOOD_PICTURE });
    });

    it("stores a Cadence-only picture that the Mistwood sync no longer overwrites", async () => {
        const res = await upload();
        expect(res.status).toBe(200);
        const picture = ((await res.json()) as { data: any }).data.profile.picture as string;
        expect(picture).toMatch(new RegExp(`^/api/v1/avatars/${userId}/[0-9a-f-]+$`));
        expect(await storedImage(userId)).toBe(picture);

        await syncUserProfile({ HYPERDRIVE: {} } as unknown as Env, userId, "https://accounts.mistwood.link/new");
        expect(await storedImage(userId)).toBe(picture);
    });

    it("keeps one picture per person and serves it publicly by its id", async () => {
        await upload();
        const second = ((await (await upload()).json()) as { data: any }).data.profile.picture as string;
        expect(bucket.objects.size).toBe(1);

        const files = createTestApp("/api/v1/avatars", avatarFileRoutes);
        const served = await files.request(second, {}, { USER_ASSETS: bucket });
        expect(served.status).toBe(200);
        expect(served.headers.get("Content-Type")).toBe("image/webp");
        const missing = await files.request(
            `/api/v1/avatars/${userId}/${crypto.randomUUID()}`,
            {},
            { USER_ASSETS: bucket },
        );
        expect(missing.status).toBe(404);
    });

    it("rejects files that are not WebP without storing anything", async () => {
        const res = await app().request(
            "/settings/avatar",
            { method: "PUT", body: uploadForm(new Uint8Array(40)) },
            { USER_ASSETS: bucket },
        );
        expect(res.status).toBe(415);
        expect(bucket.put).not.toHaveBeenCalled();
    });

    it("never lets a settings patch set the picture", async () => {
        await apiAs(userId, "/settings", settingsRoutes)("PATCH", "", { profile: { picture: "https://evil.test/x" } });
        expect(await storedImage(userId)).toBe(MISTWOOD_PICTURE);
    });

    it("removing it goes back to the Mistwood picture and syncing resumes", async () => {
        await upload();
        vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ sub: userId, picture: MISTWOOD_PICTURE }));
        const res = await app().request(
            "/settings/avatar",
            { method: "DELETE", headers: { Authorization: "Bearer t" } },
            { USER_ASSETS: bucket, MISTWOOD_ISSUER: "https://issuer.test" },
        );
        expect(((await res.json()) as { data: any }).data.profile.picture).toBeNull();
        expect(bucket.objects.size).toBe(0);
        expect(await storedImage(userId)).toBe(MISTWOOD_PICTURE);

        await syncUserProfile({ HYPERDRIVE: {} } as unknown as Env, userId, "https://accounts.mistwood.link/new");
        expect(await storedImage(userId)).toBe("https://accounts.mistwood.link/new");
    });
});
