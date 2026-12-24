# apps/backend/src/domains/ai/tools — assistant tools

Part of the AI domain: see `apps/backend/AGENTS.md` and `../AGENTS.md` for approvals, prompts, and history; MCP publishes these tools (`src/domains/mcp/AGENTS.md`).

- **Surfaces:** one file per domain (`tasks`, `projects`, `tags`, `habits`, `inbox`, `calendar`, `events`, `focus-views`, `metrics`, `help`, `settings`), plus `projections` (compact rows dropping default/null keys; timed repeating rows omit `dueDate`) and `drafts` (task write schemas picked from contracts; no `isAllDay`).
- **Shared-item rules:** `habits` reads use `loadHabitsForCaller` (supporters see done days only and cannot log); `events` reads include `shared`/`sharedBy`.
  - `delete_habit` and `delete_event` refuse shared items; no tool shares, cheers, or changes turns.
- **Settings tool:** allowlisted by `assistantSettingsPatchSchema`, writes via `settings.service.ts` `patchSettings`, returns `{ changed, undo }`, and always waits for user confirmation.
- **Writes:** use the same RLS path and `{domain}.service.ts` as routes in one transaction keyed by tool call id (`once`); metrics and `broadcastLive` run after commit.
  - Shared lists enforce roles (`requireEdit`/`requireOwner`), check `updatedAt` (`assertTasksNotStale` → `409 STALE_WRITE`), and guard duplicate open titles across members (`sharedCreateDuplicates` unless `sameTitleOk`).
  - Call ids starting with `DRY_RUN_PREFIX` (`dry:`) execute then roll back via `DryRun` and return `dryRun: true` (post-commit tracking skipped).
  - `create_tasks` preserves batch order via `reorderTasks` per list; batch writes and `delete_tasks` fail on unknown ids (`tasksBefore`) and return undo state (`from`/`was`).
  - In Auto/Full mode, `set_task_state` Done/Trash holds (`sameTitle`) when another open task shares title and day, unless `sameTitleOk`.
- **Reads:** default to open tasks; note bodies truncate past 1,000 chars (whole over MCP via `ctx.rawNotes`), fenced in-app; `get_tasks details` adds `note` and `subtasks` (≤ 10 rows).
  - Pagination returns `more: true` + `nextOffset`.
  - Search verifies and ranks all SQL candidates via `@cadence/search` before paging (all terms match, numeric ids exact; spelling suggestions never authorize writes).
  - Day windows compare `due_on` directly and timed rows between `startOfDay` bounds in user zone.
- **Model-facing schemas:** `buildToolRegistry` strips regex `pattern`s; `slimSchema` drops bounds/defaults/`additionalProperties` and folds nullable/literal unions; `nullableOptionals` is disabled for Claude (`AgentContext.nullableOptionals: false`).
  - In `patch`, `null` and `[]` are no-ops; `withClear`/`applyClear` map `clear: [field]` to `null`.
  - Lenient validation (`validateLenient`) reports `ignored` fields.
  - `safeExecute` retries unexpected failures once and maps errors from `ERROR_CODES`; tool refusals use `refuse()`.
  - Chat omits `get_habit_status_today` (snapshot includes today's routines).
- **History replay:** older reads shrink to `{count, ids}` (`compactOldReads`) behind `recentStart` (advances every 4 turns, keeping the prior turn whole).
  - `historyWindow` keeps ≤ 40 rows, stepping by 16 (`historyWindowStart`), opening on a user message (`startAtUser`).
