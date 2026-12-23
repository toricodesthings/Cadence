---
version: X.Y.Z
status: planned # planned | in progress | shipped YYYY-MM-DD
type: patch # patch | minor | major — the user's, else derived (updates/AGENTS.md)
---

# Update X.Y.Z — <short name>

**Release title:** "<one calm sentence a user will read in the changelog>"

## Goal

Why this update exists, in 2–3 sentences.

## Scope

- In:
- Out:

## Decisions

Every choice already made, with its reason. No open questions left for the implementer.

- Ambiguity: `Assumed: <choice>`; the user overturns it at approval.
- Rejected: <option>: <one line why>.
- We accept <X> in exchange for <Y>.

## Plan

Steps run in order; each leaves the gates passing. Commit per concern as you go (root `AGENTS.md`). Each step names:

- [ ] Files and symbols to change, and the exact change
- [ ] The test that proves it (its mirrored path under the area's `tests/`)
- [ ] Any `AGENTS.md` line it makes wrong

## Check

Commands to run and what a pass looks like. The root `AGENTS.md` gates always.

## Notes

Audits, findings and follow-ups as dated sections. Don't create new files. Name the two reviews `### YYYY-MM-DD — Plan review` and `### YYYY-MM-DD — Build review`.

## Ship checklist

- [ ] Build review has no open finding
- [ ] Release title + user-facing bullets under `## [Unreleased]` in root `CHANGELOG.md` (security fixes worded vaguely)
- [ ] Affected `AGENTS.md` lines edited, not appended
- [ ] If `map/` exists: `python3 -I <tori-repo>/scripts/stale.py`, then re-verify and `--stamp` the stale cards this update touched
- [ ] The release command (only when the user asks)
- [ ] Pushed
- [ ] `status: shipped YYYY-MM-DD`, then this file moved to `developer-docs/archive/X.Y.Z/`
