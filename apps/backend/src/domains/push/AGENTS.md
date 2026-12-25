# apps/backend/src/domains/push — reminders and live sync

Part of the backend: `apps/backend/AGENTS.md` covers background jobs and why nothing may wake Postgres on a short timer.

- **Reminders (`domains/push`):** `ReminderClock` (`reminder-clock.ts`, one SQLite Durable Object per person, binding `REMINDER_CLOCK`) holds a 7-day plan built by `plan.ts` (one RLS read of settings, devices, tasks, routines + logs, personal events, and `notification_state`).
  - The plan is evaluated via `deriveReminders` + `dueAlert` (`@cadence/domain/reminders`) at each state-change instant. The DO alarm is the next alert.
- **`alarm()`:** makes no Postgres query. Dedupes `(occurrence, device)` in DO storage for 3 days, retries failures each minute (≤ 3 while timely), drops `gone` devices immediately, and merges sent state after re-reading storage (a rebuild may land mid-send). Failures re-arm at 5, 15, 60, then 240 min and mark the plan `stale`.
  - Device outcomes (`lastSuccessAt`, `failureCount`, 404/410 delete, 10 failures drop) flush on the next rebuild.
- **Rebuilds (`replanReminders`, `waitUntil`, never throws):** run after every non-GET `/api/v1` write (`replanAfterWrites`, except `/ai/*` other than `/ai/memory/*`, `/events`, `/search`; a task note write only pings), each MCP write, chat turns whose tools wrote, and plan expiry.
  - Endpoint handovers (`push_release_endpoint`) rebuild old owners' clocks; account deletion (or missing `users` row) calls `forget()`; `PUT /push/devices` replans without a ping.
- **Sending (`web-push.ts`):** never hold a DB transaction open during push calls. Uses VAPID + `aes128gcm` (`@block65/webcrypto-web-push`), 4 KB padding, redirects refused, never logs endpoints/keys. `notifications.browser` is the account master gate; `devices.enabled` is per-device.
- **Live sync (`GET /api/v1/live`):** same DO holds hibernated sockets. Auth is JWT in `Sec-WebSocket-Protocol: cadence.live, <jwt>` or a 7-day reconnect ticket `t.<userId>.<secret>` (newest 20 in DO storage, UUID id, billed to `live:<ip>`). Refusals close with `4401` (bad token), `4429` (rate limit), `1011`, or `4001` (deleted).
  - Every `replan` bumps `liveVersion` and sends content-free `{v}` to all sockets except the writer's (`X-Cadence-Origin` matched against the 3rd subprotocol). Background writes (`suggestPlacement`, `suggestEffortGuess`) call `pingLive`. `ping` → `pong` answers without waking the DO.
- **Metrics:** `platform/metrics.ts` tracks reschedule count, first-scheduled, completed-at, and created-to-done duration (internal only, no public API).

## Routes (`/push`)

- `GET /devices` never returns endpoints or keys. `PUT /devices` validates a known HTTPS push host and key sizes and hands endpoints over via `push_release_endpoint`.
- `POST /test` ignores quiet hours (409 without a subscription). 503 `PUSH_UNAVAILABLE` without VAPID keys; max 15 devices.
- Notifications stay rare, meaningful and deferrable in one tap, because every interruption costs something.
