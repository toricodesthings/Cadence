import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const MIGRATIONS_DIR = join(fileURLToPath(import.meta.url), "../../../drizzle");

describe("0001_profile_in_cadence migration", () => {
    it("backfills profile.name and image from neon_auth.user without touching other settings keys", async () => {
        const pg = new PGlite({ extensions: { vector, pg_trgm } });
        try {
            await pg.exec("CREATE ROLE api_worker NOLOGIN;");
            await pg.exec(
                'CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id uuid PRIMARY KEY, name text, image text, email text);',
            );
            await pg.exec(readFileSync(join(MIGRATIONS_DIR, "0000_baseline.sql"), "utf8"));

            const userId = crypto.randomUUID();
            await pg.query("INSERT INTO users (id, settings) VALUES ($1, $2::jsonb)", [
                userId,
                JSON.stringify({
                    profile: { pronouns: "they/them" },
                    appearance: { theme: "daylight" },
                }),
            ]);
            await pg.query('INSERT INTO neon_auth."user" (id, name, image, email) VALUES ($1, $2, $3, $4)', [
                userId,
                "  Ada Lovelace  ",
                "https://example.test/ada.png",
                "ada@example.test",
            ]);

            await pg.exec(readFileSync(join(MIGRATIONS_DIR, "0001_profile_in_cadence.sql"), "utf8"));

            const { rows } = await pg.query<{
                image: string | null;
                settings: { profile?: { name?: string; pronouns?: string }; appearance?: { theme?: string } };
            }>("SELECT image, settings FROM users WHERE id = $1", [userId]);

            expect(rows).toHaveLength(1);
            expect(rows[0]!.image).toBe("https://example.test/ada.png");
            expect(rows[0]!.settings).toEqual({
                profile: { pronouns: "they/them", name: "Ada Lovelace" },
                appearance: { theme: "daylight" },
            });
        } finally {
            await pg.close();
        }
    });
});
