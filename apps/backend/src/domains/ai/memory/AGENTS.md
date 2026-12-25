# apps/backend/src/domains/ai/memory — assistant memory

Part of the AI domain: see `apps/backend/AGENTS.md` and `../AGENTS.md` for assistant and daily-job rules.

- Full is opt-in, and what is learned is never used to profile the person for others.
- **Server-owned state:** `settings.assistant.memoryMode` (`off|basic|full`; `null` resolves to Basic via `memoryStateOf`), `memoryChoiceAt`, `memoryEpoch`, `memoryLearningNotBefore`, and `memoryBackfill` are written only by `POST /ai/memory/mode` and memory jobs; `PATCH /settings` rejects them (400).
  - Every mode change bumps `memoryEpoch`, fencing background writes.
- **Facts (`ai_memories`):** `halfvec(512)` exact per-user scan (no ANN), generated `search` tsvector, and `content_hash` (unique among active rows; forgotten rows stay as tombstones).
  - Single read predicate `usableBy(userId, mode)` (`memory-store.ts`): Full reads all active facts, Basic reads only `explicit`/`chat` outside `FULL_ONLY_KINDS`.
  - Full facts stay stored, unused, until Full returns.
- **Turn reads:** `loadProfileCoverage` (2,000-char budget; never patterns/durations) and `recallFacts` (hybrid FTS + cosine RRF k=60; skipped when `loadProfileCoverage` shows full coverage or on bare commands; never hold a DB transaction during HTTP).
  - Replayed `recall`/`search_past_chats` results redact disallowed facts (`redactMemoryReads`) without mutating history.
- **Tools (`isMemoryTool`, gated on memory on):** `remember` writes immediately with Undo (≤ 50/day/person, checked before model call; within `FORGOTTEN_DISTANCE` 0.15 of a forgotten same-kind fact returns `kept`), `recall`, and `search_past_chats` (FTS over `ai_messages.search_text`, never embedded).
- **Learning & forget (`learn.ts`, `MEMORY_QUEUE`):** chats idle 10 min read from `metadata.memoryCursor` (≤ 6k tokens, `extract.md` → `candidates.ts` → `consolidate.ts`).
  - Writes check `memoryEpoch` (`fenceMemoryState` `FOR SHARE`) and advance cursor first so overlapping runs write once.
  - Cap: 15 extractions/day/person (`withinDailyCap`).
  - Forget keeps text for `UNDO_WINDOW_MINUTES` (10), then delayed `scrub` reduces it to a topic label + embedding.
  - Deleting a chat or setting `learn = false` calls `dropChatFacts`; nightly calls `dropOrphanedFacts`.
- **Full-mode signals, backfill & nightly:** `ai_memory_signals` writes from routes only (never assistant/MCP/imports; ≤ 150/day, 90-day retention).
  - `learn.ts` hashes changed lines in `ai_memory_notes` (never copies note text).
  - `backfill.ts` runs ≤ 4 batches/night (3 consecutive failures log `memory_backfill_stuck`).
  - `nightly.ts` (06:00 UTC) expires, decays 60-day unreinforced facts, merges, and derives pattern/duration/slot facts keyed by count-free hashes.
- **Duration (`duration.ts`, `@cadence/domain/duration-ask`):** `duration_reports` stores one row per `(task_id, completed_at)` or routine `(habit_id, target_date, wall_time)`.
  - `tasks.completed_at` (ms precision) is maintained by trigger `tasks_completed_at`.
  - `POST /duration/ask` reserves the daily ask under user-row lock; `POST /duration` returns 409 if `completedAt` changed and caps at 200/day.
- **Planning (`planning.service.ts`, Full):** `planning_records` (90-day retention; scrubbed with no tombstone on Forget) writes from routes only via `recordSlot` when another part of the day also had room.
  - Feeds nightly slot patterns, `find_time`, `fit_day`, and `durationHints`.
- **Queue (`handleMemoryBatch`):** retries 3× (5 min apart) then DLQ; handles `nightly`, delayed `learn` (10m30s, deduped via Upstash `SET NX`), and delayed `scrub`.
  - Without `MEMORY_QUEUE`, `runMemoryJob` backstops 10 users/run.
  - Evals: `tests/evals/memory.eval.ts`.
