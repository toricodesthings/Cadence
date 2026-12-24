# apps/backend/src/domains/mcp — outside assistants

Outside-assistant boundary dispatched in Worker `fetch` before Hono (`isMcpRequest` in `src/index.ts`): no app JWT, CORS, or `{ data }` envelope.

- **OAuth (`oauth.ts`):** `OAuthProvider` (KV `OAUTH_KV`, resource `${MCP_ORIGIN}/mcp`, scopes `cadence:read`, `cadence:capture`, `cadence:write`, DCR + CIMD, 30-day idle refresh, 90-day DCR expiry). Mistwood only signs in.
  - `/authorize` binds the browser (`beginUpstream`) and redirects to `/connect?request=<state>`; approval stores a 5-min token and returns to `/oauth/callback`, which verifies the binding cookie (`finishUpstream`), writes `mcp_connections`, and calls `completeAuthorization` with `{ userId, connectionId }`. `tokenExchangeCallback` refuses refresh if the row is revoked/deleted.
- **Per-call auth (`server.ts` `serveMcp`):** re-checks the active `mcp_connections` row (updating `lastUsedAt`), so Disconnect takes effect immediately. Effective scopes = token ∩ row (`cadence:write` includes capture). Every request spends `RATE_LIMITER_READ` (`mcp:<userId>`, 429 `Retry-After: 60`) before Postgres; tool calls also spend read/write limiters; responses are `no-store`.
- **Catalog (`TOOL_CATALOG` in `@cadence/contracts/ai-tools`):** wraps AI tool factories directly with full zod schemas (never `buildToolRegistry`). Includes `get_today` (default `limit: 5`); omits `ask_user`. `publishedTools` exports entries shared by `buildServer` and Code Mode.
- **Execution (`callPublishedTool`):** budget → full zod validation (`mcpInputSchema`, since SDK `~standard.validate` is a pass-through) → strip `operationKey`/`dryRun`/`confirm` → execute → return result or REST error body (`isError`) → replan reminders unless dry.
  - `delete_*` requires `confirm: true`. `DRY_RUN_TOOLS` accept `dryRun` (prefixes `dry:`, rolls back; `operationKey`/`confirm` only required when not dry).
  - Writes apply immediately and require `operationKey` (dedup key `mcp:<connectionId>:<key>:<input hash>` in `mutation_dedup`, returning `deduped: true` on true retries).
  - Published schemas strip regex `pattern`s; `initialize` sends `<2 KB` `instructions`; `ctx.rawNotes` returns unfenced notes with `source: "user-content"`.
- **Code Mode:** `/mcp` exposes direct tools + `search` + `execute`; `/mcp/code` exposes only `search` + `execute`. Enabled only with `cadence:read`, `env.CODE_MODE`, and `env.LOADER`.
  - `execute` runs model JS against `cadence.*` in a Dynamic Worker (`@cloudflare/codemode` pinned exact, `globalOutbound: null`, 30s), billed to `RATE_LIMITER_CODE` (`codemode:<userId>`, 10/min).
  - `code-tools.ts` maps `PublishedEntry` to SDK methods filling `operationKey` (`cm:<exec>:[r:]<uuid>`, ≤ 100 chars). Only `delete_*` pauses for approval (`approve|reject|undo`); `undo` runs `REVERTS` (creations only).
  - `CodeModeHost` DO (`code-mode.ts`): one per user, one facet per `connectionId`; `forgetCodeMode` runs on revoke/delete/disconnect. Search uses `cadenceRanker` via `patches/@cloudflare__codemode@0.5.10.patch`.
  - shortcut: `codemode:<name>` facet and search patch target `0.5.6`; re-verify or drop on upgrade.
- **Connections routes (`/connections`):** `GET /` active grants, `DELETE /:id` Disconnect, `GET /requests/:request`, `POST …/approve` (syncs browser zone), `POST …/decline`.
