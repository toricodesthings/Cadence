import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { drizzle } from "drizzle-orm/pglite";
import { readFileSync } from "node:fs";
import { inject } from "vitest";
import * as schema from "../../src/db/schema";

let client: PGlite | undefined;
let db: ReturnType<typeof drizzle<typeof schema>> | undefined;

export async function startTestDb() {
    client = new PGlite({
        extensions: { vector, pg_trgm },
        loadDataDir: new Blob([readFileSync(inject("testDbSnapshot"))]),
    });
    db = drizzle(client, { schema });
    await client.exec("SET ROLE api_worker; SET TIME ZONE 'UTC';");
    const opened = client;
    return () => opened.close();
}

export function getTestDb(): any {
    if (!db) throw new Error("startTestDb() has not run — add `beforeAll(startTestDb)` to this file");
    return db;
}

export async function asOwner<T>(fn: (pg: PGlite) => Promise<T>): Promise<T> {
    if (!client) throw new Error("startTestDb() has not run");
    await client.exec("RESET ROLE;");
    try {
        return await fn(client);
    } finally {
        await client.exec("SET ROLE api_worker;");
    }
}

export async function createUser({
    settings,
    zone,
    name,
    image,
}: { settings?: Record<string, unknown>; zone?: string; name?: string; image?: string } = {}): Promise<string> {
    const id = crypto.randomUUID();
    const displayName = name ?? "Test User";
    await asOwner(async (pg) => {
        await pg.query("INSERT INTO users (id, image) VALUES ($1, $2)", [id, image ?? null]);
        await pg.query('INSERT INTO neon_auth."user" (id, name, image, email) VALUES ($1, $2, $3, $4)', [
            id,
            displayName,
            image ?? null,
            `${id}@example.test`,
        ]);
        const nextSettings = settings
            ? {
                  ...settings,
                  profile: {
                      ...(settings.profile as Record<string, unknown> | undefined),
                      name: (settings.profile as Record<string, unknown> | undefined)?.name ?? displayName,
                  },
              }
            : null;
        if (nextSettings) {
            await pg.query("UPDATE users SET settings = $2::jsonb, time_zone = COALESCE($3, time_zone) WHERE id = $1", [
                id,
                JSON.stringify(nextSettings),
                zone ?? null,
            ]);
        } else {
            await pg.query(
                `UPDATE users
                 SET settings = jsonb_set(
                         jsonb_set(settings, '{profile}', coalesce(settings -> 'profile', '{}'::jsonb), true),
                         '{profile,name}',
                         to_jsonb($2::text),
                         true
                     ),
                     time_zone = COALESCE($3, time_zone)
                 WHERE id = $1`,
                [id, displayName, zone ?? null],
            );
        }
    });
    return id;
}
