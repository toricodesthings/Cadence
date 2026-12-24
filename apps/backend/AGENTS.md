# apps/backend — API, data, assistant and jobs

One Cloudflare Worker API (Hono + Drizzle + Neon via Hyperdrive), shared by web, desktop and future clients. It owns data, auth, the assistant and jobs, and never renders product UI, so every client gets the same rules.

- Platform-neutral: API routes use Mistwood Bearer JWTs (`MISTWOOD_ISSUER`, audience `https://api.cadenceapp.cloud`); only `/api/v1/session/*` sets HttpOnly cookies for web sign-in.
- Edge-safe: no Node-only APIs, no long-lived connections.
- A broken route contract breaks every client. `AppType` in `src/index.ts` is what the frontend types against.
- Shared shapes and rules: `packages/AGENTS.md`.
- **Proxy** (`/proxy`): weather, geocoding, approximate location (`GET /geo/approximate` from `request.cf`), and holidays. Coordinates round to 2 decimals before upstream calls; successful holiday responses share an edge cache (dates 7d, metadata 1d), failures uncached.

## Where to go

- `src/domains/tasks/AGENTS.md`: tasks.
- `src/domains/habits/AGENTS.md`: routines.
- `src/domains/settings/AGENTS.md`: settings.
- `src/domains/push/AGENTS.md`: reminders and live sync.
- `src/domains/account/AGENTS.md`: export and deletion.
- `src/domains/mcp/AGENTS.md`: outside assistants.
- `src/domains/decisions/AGENTS.md`: suggestions.
- `src/domains/ai/AGENTS.md`: the assistant.

## Structure

- Types come from `@cadence/contracts`. Never hand-write a type that mirrors a contract.
- Pure rules come from `@cadence/domain`. Its `DomainError` becomes an `AppError` at the boundary.
- Routers must be method-chained and mounted with `.route()` on the chained `apiApp`. Otherwise they silently drop out of `AppType`.
- Handler flow: validate (`apiValidator()`) → authorize → delegate → return `{ data }`.
- `types/` holds declarations used in 2+ places. No re-export shims.
- Never pass a raw `tx` into pure logic. Pass data or a loader.

**UCURD order** in route and DB files: helpers and types, create (and actions), update, read, delete; primary resource before sub-resources.

`pnpm lint` enforces domain imports, route verb order, `getDbClient` per request, `rlsUserId`, `id()` keys, `STORED`/`VIRTUAL` and log shape.

## Database

- User work runs inside `withRls(db, userId, fn)`.
- Removing user work is reversible where it can be (Trash, archive, snooze, Undo), never a silent erase.
- Never trust a `userId` sent by the client.
- Another user's row is a 404 under RLS, except rows in a list shared with the caller (`cadence_member_lists`).
- A route touching a shared list, event or routine resolves `listAccess`/`tasksByOwner`/`eventAccess`/`routineAccess`/`ownerChange` (`platform/list-access.ts`), enforces the role and passes `ownerId` to services. Never relax a service's `user_id` filter. Check referenced ids with the `platform/ownership.ts` asserts.
- Shared writes call `noteAudience`; writes that return a row (or refetch hint) call `noteChange`.
- Personal data on a shared row goes in a `(row_id, user_id)` table, never a column on the row.
- `task_personal` holds members' reminders; tags are per person via `task_tags` RLS; `cadence_transfer_list` and `cadence_move_task_to_list` are the only paths that re-own rows.
- New shareable things get their own `<thing>_members` table on `share_role`, and a target column on `share_invites`.
- Live list presence (`ListPresence` DO) and shared note co-editing (`NoteCollab` DO via `y-partyserver`) live on per-resource Durable Objects and never wake Neon on idle.
- Every new create path calls `assertRowRoom`, and `assertStorageRoom` for long text (`platform/storage-ceiling.ts`). These are abuse ceilings, never tiers or nudges: the message says so plainly and blames nobody.
- Every write that creates a row (creates, duplicate, process) honours `Idempotency-Key`: `checkIdempotency` → mutate → `recordMutation`. PATCH, PUT, DELETE and set-style action POSTs (resolve, link, reschedule, batch) are idempotent by nature and take no key. Usage telemetry is exempt.
- A replayed key returns the first result whatever the new body says; keys are per queued mutation, so a mismatch is a client bug.
- Creates that accept a client `id` insert through `insertWithClientId`.

### Migrations

1. Edit the schema.
2. `pnpm db:generate` → `pnpm --filter @cadence/backend db:check` → `pnpm db:migrate`.
3. `pnpm db:migrate:prod` before pushing. The `pre-push` hook blocks a push while prod is behind.

- Never `drizzle-kit push`.
- Never read time from an id (UUIDv7); `created_at` is the record.
- Tests run on PGlite (PostgreSQL 19), the same major as Neon.
- Keep everything, checks included, in the schema files. Hand-write SQL only for data, extensions or grants.

## Background work

- Neon sleeps after 5 idle minutes. Nothing may wake Postgres more often than that, retries included.
- The only cron runs hourly and skips the database except at 06:00 UTC.
- Start work from the event that makes it due: a delayed queue message or a Durable Object alarm.

## Logging

- Never log 2xx/3xx responses.
- Never log raw user ids or emails. Use `hashIdentifier`.
- Telemetry carries no account id or content, and one tap turns it off.
- HTTP failures are logged centrally. Don't add per-route failure logs.
- Pass failure details as `issues` (`issuesFromError`).

## Tests

Ship a change's tests with it (root **Proof**). Test behaviour through public entry points, not internals.

- `tests/unit`: new or changed logic (validation, transforms, time math, branching). Pure, no HTTP or DB. Never mock the DB to unit-test a query.
- `tests/integration`: new or changed route, service or query. Real routes on PGlite, running as `api_worker` so RLS applies. Create users with `createUser()` and call routes with `apiAs()`. Only external services are faked.
- `tests/e2e`: one flow test per user-visible feature: the full user sequence through the API with the integration helpers. Happy path only; edge cases stay in unit/integration.
- A new user-owned table goes in `USER_SCOPED_TABLES` (`tests/unit/db/schema.test.ts`), and its routes get an integration test proving another user gets 404/empty, never data.
- `vitest.config.ts` has two main projects: `fast` (`unit` + `evals`, no PGlite) and `db` (`integration` + `e2e`). A test needing the DB goes in `integration`/`e2e`. Timeouts are 5s (`fast`) / 15s (`db`), so a hang fails loudly. Both use `vmThreads`; a file that needs a real Node realm goes in `REAL_REALM_TESTS` (`db-forks`).
- No real waits: fake `setTimeout` (`vi.useFakeTimers({ toFake: ["setTimeout"] })` + `runAllTimersAsync`) for backoff and delays. Tests use `beforeAll(startTestDb)`, which closes PGlite after the file.
- Schema and domain-rule tests belong in `packages/tests`.
- `tests/evals` spend real tokens and never run in `pnpm test` or CI. While iterating, run only affected scenarios. Run the full relevant suite once after the final prompt or tool change.

## Deploy

- Pushing to `main` deploys. CI runs afterwards.
- So `pnpm --filter @cadence/backend check` and `wrangler deploy --dry-run` must pass locally first.
