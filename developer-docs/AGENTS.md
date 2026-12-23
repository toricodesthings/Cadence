# developer-docs — docs, plans and releasing

Committed, except the plans in `updates/` and `archive/`, which are git-ignored and local. Every doc of the repo lives here, apart from the root `MANIFESTO.md`. `README.md` here is for the human; it is not a source of rules.

## Where to go

| If | Open |
| --- | --- |
| a change a user can see, or a breaking change | `../MANIFESTO.md` (binding) |
| a plan in flight | `updates/` |
| a blank starter | `_templates/update.md` |
| shipped plans (frozen) | `archive/` |

## Where things stand

- Version: root `package.json`. Shipped and next: root `CHANGELOG.md`; `[Unreleased]` is the next release.
- In flight: `updates/`. Every plan goes to `updates/X.Y.Z.md` (copied from `_templates/update.md`), automatically, without being asked. One file per release; audits and follow-ups are dated sections in it.
- Plans are implementation-ready unless the user says otherwise: decisions made, no open questions, each step names files, symbols, the exact change, and its test.
- Shipped: `archive/X.Y.Z/`, frozen.

## Changelog

One plain bullet per user-visible change under `## [Unreleased]`:

| Section | For | Next bump |
| --- | --- | --- |
| Added / Removed | a feature appears or goes away | minor |
| Changed | a feature works differently | minor, or patch if small |
| Fixed | bugs, polish, dependency upgrades | patch |

Major = a breaking change. Internal-only work gets no bullet.

## Releasing (only when the user asks)

1. Put a one-line summary under `## [Unreleased]`; it becomes the in-app release title.
2. The tree must be clean on `main`.
3. `pnpm release` (or `minor` / `patch` / `major`); try `--dry-run` first. It stamps the changelog, bumps and syncs the version, commits, tags and pushes (the tag builds desktop installers as a draft GitHub release).
4. Set the plan's `status: shipped YYYY-MM-DD` and move it to `archive/X.Y.Z/`.
