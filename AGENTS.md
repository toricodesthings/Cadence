# Cadence — repo rules for agents

Personal planning, tasks, routines, calendar, notes, and assistant app (React, Cloudflare Workers, Tauri v2). `MANIFESTO.md` holds the app's core vision; when a request works against it, name the line and stop.

## Where to go

| Task | Read first |
| --- | --- |
| Web app (React Router, UI, hooks) | `apps/frontend/AGENTS.md` |
| API, Postgres, AI, MCP, push | `apps/backend/AGENTS.md` |
| Desktop shell (Tauri v2) | `apps/desktop/AGENTS.md` |
| Marketing site | `apps/landing/AGENTS.md` |
| Shared schemas, pure rules, NLP, search, geometry | `packages/AGENTS.md` |
| Plans, design, changelog, releasing | `developer-docs/AGENTS.md` |

## Terms

- List = `project` (_Avoid_: folder, category, board). User-facing copy says List; code, routes, and tables use `project`.
- Routine = `habit` (_Avoid_: habit in UI copy, recurring task). User-facing copy says Routine; code and tables use `habit`.
- Capture = inbox item (_Avoid_: inbox in UI copy). Code and routes use `inbox`.
- Instant = `instantSchema` / `timestamptz` (_Avoid_: bare `Date`, local ISO). Timed starts/ends, reminders, and audit times.
- LocalDate = `localDateSchema` / `date` (_Avoid_: Instant, UTC midnight timestamp). All-day days, deadlines, multi-day ends, hide-until, and routine days.
- WallTime = `HH:MM` (_Avoid_: bare time without day and zone). Always paired with a day and `users.time_zone` (server-read only via `userZone`).

## Principles

- **Time:** every date/time is one type; name it in the contract and convert only in `@cadence/domain/time` (`todayIn`, `dayOf`, `atLocal`, `expandSeries`, `formatInZone`), never storing or comparing a `LocalDate` as an instant.
- **Identity:** a feature deepens a task, routine or capture and never replaces it, so no shadow models.

## Gotchas

- **Help prompts:** the assistant answers how-to questions from `apps/backend/src/prompts/help/`; edit them with any user-visible change.
- **Videos:** `videos/` (Remotion) is outside pnpm and gates; render via `videos/render.sh <Composition> "<out folder>"` (`videos/src/stage.tsx`). It is git-ignored, so it exists only on this machine.

## Commands and gates

- **Run to test:** start one root command as one background task, then run `pnpm ready` in the foreground. It returns once every server answers, or names the one that didn't within 120 s.
  - `pnpm dev`: web app (8788) and API (8787). `pnpm preview`: the same on a production build.
  - `pnpm dev:desktop`: Tauri window, desktop frontend (8790), web app (8788, for the sign-in hand-off) and API. `pnpm test:desktop`: builds the debug app and runs its WebView smoke suite; no `ready` needed.
- Never start the pieces one by one or call an app's own `dev` script, because nothing then waits for the API. Ports are strict, so a leftover server fails the run: stop the old task by id, because `pkill` misses wrangler's `workerd` children. Give `curl` a `--max-time`; a wedged Worker hangs it.
- Gates: `pnpm format`, `pnpm typecheck`, `pnpm lint`, `pnpm test`; `pre-commit` runs lint, typecheck and test on every commit. On duplication failure, extract to the nearest shared home (`@cadence/geometry` for app/landing scene math).
- **Memory:** `pnpm mem` lists its modes (browser, desktop, windows, sample, diff) and saves to `output/mem/`; compare only runs of one mode on the same data.
- Version lives in root `package.json`; release via `pnpm release`.

## Working rules

- **Autonomy:** decide, act, and report it as `Assumed: …`; needless questions tire people. Ask once, only before deploying, publishing, spending, messaging outsiders, loosening permissions or losing what git can't restore, or when no source settles product direction. One yes covers the job.
- **Smallest change:** reuse the repo, then the platform, then an installed dependency; write new code last, because one person maintains it. Never cut validation, error handling, security or accessibility.
- **Commits:** commit each concern alone; undo with `git revert` or a new commit. `.claude/settings.json` denies force-push and discarding uncommitted work.
- **Proof:** prove each change works: a deterministic test where one gives a clear yes or no (reuse one, or add it in `<area>/tests/`, mirroring the source), else real-surface output. Trivial changes need none; a fresh reviewer judges design work.
- **Outside facts:** check library and platform behavior in the installed version's docs or source before coding on it, because training data is older than the lockfile.
- **Gates:** fix lint, `jscpd` and complexity failures by splitting or extracting code; thresholds only ever go down. `.codacy.yaml` skips static data (debug scenarios, loading art, `branch.ts`) from Lizard: long by nature, not complex.
- **Comments:** let types and contracts explain the code. Comment only an unchangeable external constraint, a legal header, or `shortcut: <limit>, <when to upgrade>`; encode internal rules in types, tests or lint.
- **Report:** end with one or two lines: what you assumed, skipped or couldn't check, and any user risk.

## Agent files and docs

- **Waterfall:** before editing a file, read every `AGENTS.md` from the root down to its folder, because not every agent loads them all.
- **Truth:** `AGENTS.md` describes the code now. Take rules from it, never from `README.md`; never link them. Edit a README only when asked or when your change makes a line wrong.
- **Pointers:** each `AGENTS.md` has a `CLAUDE.md` holding `@AGENTS.md`; below the root, also a `.agents/rules/` file.
- **Edits:** fix any `AGENTS.md` line your change makes wrong, in that change. History and plans go in `CHANGELOG.md` and `developer-docs/`.
- **Docs:** `developer-docs/` is committed except plans and logs (`updates/`, `archive/`, `trails/`): open by path, never link.

## Versions and changelog

- **Version:** lives in the file named under Commands and gates. Change or tag it only with the release command, when asked.
- **Changelog:** one plain bullet (≤ 120 chars) under `## [Unreleased]` in root `CHANGELOG.md` per user-visible change; none for internal work, and security fixes stay vague until shipped.
