# Cadence — repo rules for agents

Personal planning, tasks, routines, calendar, notes, and assistant app (React, Cloudflare Workers, Tauri v2). `developer-docs/MANIFESTO.md` holds the product's golden rules; when a request would break one, name the rule and stop.

## Where to go

| Task | Read first |
| --- | --- |
| Web app (React Router, UI, hooks) | `apps/frontend/AGENTS.md` |
| API, Postgres, AI, MCP, push | `apps/backend/AGENTS.md` |
| Desktop shell (Tauri v2) | `apps/desktop/AGENTS.md` |
| Marketing site | `apps/landing/AGENTS.md` |
| Shared packages (`domain`, `contracts`, `geometry`) | `packages/AGENTS.md` |
| Plans, design, changelog, releasing | `developer-docs/AGENTS.md` |

## Terms

- List = `project` (_Avoid_: folder, category, board). User-facing copy says List; code, routes, and tables use `project`.
- Routine = `habit` (_Avoid_: habit in UI copy, recurring task). User-facing copy says Routine; code and tables use `habit`.
- Instant = `instantSchema` / `timestamptz` (_Avoid_: bare `Date`, local ISO). Timed starts/ends, reminders, and audit times.
- LocalDate = `localDateSchema` / `date` (_Avoid_: Instant, UTC midnight timestamp). All-day days, deadlines, multi-day ends, hide-until, and routine days.
- WallTime = `HH:MM` (_Avoid_: bare time without day and zone). Always paired with a day and `users.time_zone` (server-read only via `userZone`).

## Principles

- **Time:** every date/time is one type; name it in the contract and convert only in `@cadence/domain/time` (`todayIn`, `dayOf`, `atLocal`, `expandSeries`, `formatInZone`), never storing or comparing a `LocalDate` as an instant.

## Gotchas

- **Skills & graph:** repo skills live in root `.agents/skills/` (symlinked from `.claude/skills/`). Use `graphify query|explain|path` when a graph exists.
- **Videos:** `videos/` (Remotion) is outside pnpm and gates; render via `videos/render.sh <Composition> "<out folder>"` (`videos/src/stage.tsx`).

## Commands and gates

- **Run to test:** start one root command as one background task, then run `pnpm ready` in the foreground. It returns once every server answers, or names the one that didn't within 120 s. Turbo starts each piece after the one it needs is ready and stops them together.
  - `pnpm dev`: web app (8788) and API (8787). `pnpm preview`: the same on a production build, cached by turbo.
  - `pnpm dev:desktop`: Tauri window, desktop frontend (8790), web app (8788, for the sign-in hand-off) and API. `pnpm test:desktop`: builds the debug app and runs its WebView smoke suite; no `ready` needed.
- Never start the pieces one by one or call an app's own `dev` script, because nothing then waits for the API. Ports are strict, so a leftover server fails the run: stop the old task by id, because `pkill` misses wrangler's `workerd` children. Give `curl` a `--max-time`; a wedged Worker hangs it.
- Gates: `pnpm format`, `pnpm typecheck`, `pnpm lint` (time guard, `oxfmt --check`, `jscpd`), `pnpm test`. On duplication failure, extract to the nearest shared home (`@cadence/geometry` for app/landing scene math). Lower `.jscpd.json` `threshold` when duplication drops; never raise it.
- Version lives in root `package.json`; release via `pnpm release`.

## Working rules

- **Autonomy:** decide, act, and report it as `Assumed: …`; needless questions tire people. Ask once, only before deploying, publishing, spending, messaging outsiders, loosening permissions or losing what git can't restore, or when no source settles product direction. One yes covers the job.
- **Smallest change:** reuse what the repo has, then the platform, then an installed dependency, and write new code last, because every added dependency or wrapper is maintained alone. Keep validation, error handling, security and accessibility while cutting.
- **Commits:** commit each concern on its own as you go, and undo with `git revert` or a new commit, so history stays a true record. `.claude/settings.json` denies force-push and discarding uncommitted work.
- **Proof:** prove each change works before calling it done: a deterministic test where one gives a clear yes or no (reuse or add one in `<area>/tests/`, mirroring the source), else real-surface output. Trivial changes need none; a fresh reviewer judges design work.
- **Outside facts:** check library and platform behavior in the installed version's docs or source before coding on it, because training data is older than the lockfile.
- **Gates:** fix a lint, `jscpd` or complexity failure by splitting or extracting code; thresholds only ever go down.
- **Comments:** the best comment is the code's contract and types; comment only an unchangeable external constraint, legal header, or `shortcut: <limit>, <when to upgrade>`, and encode internal rules in types, tests, or lint.
- **Report:** end with one or two lines on what you skipped or couldn't check, and any risk to the user.

## Agent files and docs

- **Waterfall:** before editing a file, read every `AGENTS.md` from the root down to its folder. Claude Code loads them itself; other agents only load the ones above where they started.
- **Truth:** `AGENTS.md` describes the code as it is now; `README.md` is for people and may lag, so take rules from `AGENTS.md` and never link the two. Edit a README only when asked or when your change makes a line wrong.
- **Pointers:** each `AGENTS.md` has a `CLAUDE.md` beside it holding `@AGENTS.md`, so every agent reads the same file.
- **Edits:** when a change makes an `AGENTS.md` line wrong, fix that line in the same change. History and plans go in `CHANGELOG.md` and `developer-docs/`.
- **Private docs:** `developer-docs/` is git-ignored, so search skips it. Open `developer-docs/AGENTS.md` by path, and cite its files in backticks, never as links, because those links break for everyone else.

## Versions and changelog

- **Version:** lives in the one file named under Commands and gates. Change it or tag only through the release command, and only when the user asks.
- **Changelog:** one plain bullet (≤ 120 chars) under `## [Unreleased]` in root `CHANGELOG.md` per user-visible change. Internal work gets none, and security fixes stay vague until shipped.
