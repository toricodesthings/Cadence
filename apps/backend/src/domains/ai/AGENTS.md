# apps/backend/src/domains/ai — the assistant

The in-app assistant: chat turns, approvals, prompts, attachments and spend. Its writes go through domain services, so both share one rulebook.

## Where to go

- `memory/AGENTS.md`: memory.
- `tools/AGENTS.md`: assistant tools.
- `../decisions/AGENTS.md`: suggestions.

## Routes

- `POST /steps` (`steps.ts`) stores nothing, shares `admitChatTurn` and times out at 8s (504). `DELETE /conversations/archived` is registered before `/:id`.

## Core invariants

- **Turn lifecycle (`chat-turn.ts`: prepare, stream, finalize; admission stays in `ai.route.ts`):** `approvals` apply to the stored last reply (`applyApprovals`, never a client copy) and continue that reply; replayed history settles open calls as declined (`settleUnanswered`).
- **Logging & spend:** every turn logs one content-free `ai_turn` line with model, tokens, `costUsd`, `servedModel`; every OpenRouter call sends `user` = hashed user id. `costUsd` and `servedModel` save to assistant row metadata (never streamed); continued replies overwrite it (not cumulative billing).
- **Models & caching (`agent.ts`, `model-router.ts`):** fixed `REASONING_EFFORT` (changes bust cache; no temperature override). `pickChatModel` uses `AI_CHAT_MODEL_BASIC` only for short, single-line, attachment-free `BASIC_INTENT` messages while the thread has used nothing else; a thread never drops back and failing basic falls over to standard.
  - `chatModelSettings` pins provider order (`Anthropic` for `anthropic/*`, else `DeepInfra`), never `:nitro`. Claude caches only behind explicit breakpoints (top-level + `chatInstructions`); `DEFAULT_CACHE_VARIANT` is `5m-5m` (`1h` variants are eval-only).
- **Approval & safety:** writes run on the server; `approvalFor` (`safety/approval.ts`) gates Ask (all writes), Auto (`needsTap`: deletes, subtask removal, whole-note rewrites, >5 items), Full (none, except attachments downgrade to Auto). `update_settings` always waits; reads, `capture_to_inbox`, and `ask_user` never wait.
  - Approvals are HMAC-signed (`TOOL_APPROVAL_SECRET`), failing closed.
- **Conduct:** the assistant never creates obligations, deadlines, urgency or priority, moves a schedule unasked, gives unsolicited advice or motivational talk, or says "you usually" without evidence, and is gentler only when the person is visibly overloaded or asks, because touching intent loses trust.
  - OpenRouter training is switched off in the account, not in code.
- **Reasoning, `ask_user`, and `said`:** history runs `dropUnsignedReasoning` then `dropForeignReasoning` (`persistence/message-mapper.ts`). `ask_user` ends the turn (`stopWhen`); `field` questions follow `@cadence/domain/field-ask` backoff in server-owned `settings.assistant.fieldAsk`.
  - Chat drafts' priority/effort require a `said` quote (`tools/said.ts`) or drop into `ignored`; MCP skips this check.
- **Prompts (`src/prompts/`):** git is the only source; no inline prompt text in `.ts`. Unknown `{{placeholder}}` throws. Only raw user values are fenced. `composePrompt` splits stable `instructions` (cached with tools) from per-turn `turnContext` (saved on `metadata.turnContext`, replayed byte-identical after `validateStoredContexts`, stripped by `toClientMessage`).
  - Except for consent/fact invalidation, replayed history must only grow so prefix caching holds. `tests/unit/domains/ai/tools/help.test.ts` checks help links.
- **Images & PDFs (`images/`):** turns carry only `cadence-image:<uuid>` references (≤ `AI_IMAGES_PER_MESSAGE`); `resolveTurnImages` checks ownership and stored `mediaType` before `admit`. PDFs (≤ 5 MB, ≤ 30 pages, unencrypted) are parsed by the provider (`pdf-text`), never the Worker.
  - Objects live under `ai-images/{sha256(userId)}/` with no metadata.
- **Redis (`platform/redis.ts`, Upstash HTTPS, per-request only):** `getRedis` gates stream resumption (returns `null` if unconfigured; every path must no-op on `null`). `getRedis` backs `admitChatTurn` budgets (`onEnd` settles/refunds; Stop snapshots use `onlyIfAbsent`; active streams return 409). Postgres is always source of truth, never Redis.
