# Account — Agent Instructions

Part of the backend: `apps/backend/AGENTS.md` §6 applies.

## Routes

- **account** (`/account`): `POST /export` emails the person a JSON copy of their data (202; one an hour, else 429) and `GET /export` returns the latest request or null.
- **erase** (`/api/v1/mistwood/erase`, mounted before `authMiddleware`): `POST /` takes `Authorization: Bearer <MISTWOOD_ERASE_SECRET>` (constant-time compare) and `{ "sub": "<uuid>" }`, runs `eraseUser(env, sub)` (R2 assets, MCP grants, `users` cascade, `markAccountDeleted`, Durable Object evictions, reminders, Code Mode), and answers 204 idempotently (401 on bad secret, 400 on non-UUID, 503 if unconfigured).
- **revoke** (`/api/v1/mistwood/revoke`, same secret): `{ sub, reason }` marks the session revoked, ends live sockets and closes the user's shared-list presence and note sockets (`closeUserSockets`); `disconnected` also revokes MCP grants and Code Mode. 204, or an error if the revocation couldn't be stored, so Mistwood retries.

- **Data export** (`domains/account/data-export.service.ts`): `POST /account/export` fetches the caller's email from Mistwood `/oauth2/userinfo`, inserts a `data_exports` row (the record: email sent to, status `pending`/`sent`/`failed`, bytes, times; erased with the account), answers 202, and builds + sends in `waitUntil`.
- `buildExport` walks every table in `schema.ts` scoped to the user (`mutation_dedup` and embedding vectors skipped; `task_tags` through its task), so a new table is exported without edits.
- The file goes out as a JSON attachment through the `EMAIL` (`send_email`) binding from `noreply@mail.cadenceapp.cloud`, to the userinfo email; over 20 MB it fails (25 MiB email cap).
- Without `EMAIL` the route answers 503 `DATA_EXPORT_UNAVAILABLE`.
- Photos in R2 aren't included.
