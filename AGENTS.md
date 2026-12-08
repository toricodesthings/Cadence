# Cadence — repo rules for agents

Personal planning, tasks, routines, calendar, notes, and assistant app (React, Cloudflare Workers, Tauri v2, Astro). `developer-docs/MANIFESTO.md` holds the golden rules; read it before any breaking or user-visible change, and stop if a request conflicts with it.

## Where to go

| Task | Read first |
| --- | --- |
| Web app (React Router, UI, hooks) | `apps/frontend/AGENTS.md` |
| API, Postgres, AI, MCP, push | `apps/backend/AGENTS.md` |
| Desktop shell (Tauri v2) | `apps/desktop/AGENTS.md` |
| Marketing site | `apps/landing/AGENTS.md` |
| Shared packages (`domain`, `contracts`, `geometry`) | `packages/AGENTS.md` |
| Plans, design, changelog, releasing | `developer-docs/AGENTS.md` |

## Principles

- **Time:** every date/time is one type; name it in the contract and convert only in `@cadence/domain/time` (`todayIn`, `dayOf`, `atLocal`, `expandSeries`, `formatInZone`):
  - **Instant** (`instantSchema`, `timestamptz`): timed starts/ends, reminders, audit times.
  - **LocalDate** (`localDateSchema`, `date`): all-day days, deadlines, multi-day ends, hide-until, routine days — never stored or compared as an instant.
  - **WallTime** (`HH:MM`): always with day and zone. **Zone**: `users.time_zone`, server-read only via `userZone`.

## Gotchas

- **Skills & graph:** all skills live in root `.agents/skills/` (symlinked from `.claude/skills/`); `tori-design`, `tori-review`, `tori-repo` symlink to `../Toris Design`. Use `graphify query|explain|path` when a graph exists.
- **Videos:** `videos/` (Remotion) is outside pnpm and gates; render via `videos/render.sh <Composition> "<out folder>"` (`videos/src/stage.tsx`).
- **Tests:** in each app's `tests/` and `packages/tests/` (mirroring source), never beside source.

## Commands and gates

- Gates: `pnpm typecheck`, `pnpm lint` (time guard, `oxfmt --check`, `jscpd`), `pnpm test`. Run `pnpm format` first.
- On duplication failure, extract to the nearest shared home (`@cadence/geometry` for app/landing scene math). Lower `.jscpd.json` `threshold` when duplication drops; never raise it.

## Before planning, coding or fixing

- **Think first:** trace the flow and state your assumptions. Ask before writing the plan, not inside it.
- **Simplest thing:** reuse what exists and add nothing speculative. Order: skip it if unneeded (name skipped extras in one line), existing code, platform feature, installed dependency, then minimum new code. Never add a dependency for a few lines. No wrapper, option, config or "for later" code; deletion beats addition; keep the existing layers and conventions.
- **Surgical:** every changed line traces to the request. Tests, the CHANGELOG bullet and stale `AGENTS.md` lines count as part of it. List every place the change must reach (callers, tests, fixtures, config, exports) and finish all of them. Code you move or merge keeps its error handling and validation.
- **Verifiable:** for a bug, grep every caller of the function you touch, write a failing test, then fix the root cause once in the shared code. New non-trivial logic (branch, loop, parser, security) gets one small test. Tests live in the area's `tests/`, mirroring its source tree, never beside source.
- **Never cut:** validation at trust boundaries, error handling that prevents data loss, security, accessibility.
- **Deterministic first:** a convention a script can check becomes a lint rule or a test with a failing fixture, never a new `AGENTS.md` line. Typecheck, lint and tests outrank your own review.
- **Comments:** default is none. Write one only for a non-obvious why the code can't show (hidden constraint, workaround, surprising invariant), one line. Never restate the code, narrate history or put rules in comments. A shortcut with a known limit is the exception: `shortcut: <the limit>, <when to upgrade>`.
- **Report:** end the reply with one or two lines: what you skipped or didn't check, and any risk the user must know.

## Agent files and docs

- `AGENTS.md` is the source of truth and is for agents only. `README.md` is for humans only. Never read a README for context, never link one from the other, and edit a README only when the user asks or your change makes a line in it wrong.
- Every `AGENTS.md` has a `CLAUDE.md` beside it holding `@AGENTS.md`. Content goes in `AGENTS.md`, never the pointer.
- Read every `AGENTS.md` from the root down to the files you touch. Each describes the code as it is now: fix any line your change makes wrong; edit, don't append; no history or plans. One fact, one home: the nearest `AGENTS.md` to the code it describes.
- `developer-docs/` is private (git-ignored) and holds every doc: manifesto, plans, design, map. Start at `developer-docs/AGENTS.md` and read it by explicit path, since search tools skip it. Never commit it, never write docs anywhere else, and name its paths in backticks only, never as links.

## Versions and changelog

- The version lives only in root `package.json`. Never type it elsewhere, and never bump or tag by hand. Run `pnpm release` only when the user asks.
- A user-visible change gets one plain-language bullet (≤120 chars) under `## [Unreleased]` in root `CHANGELOG.md`. Internal-only work gets none. Word security fixes vaguely until they ship.
