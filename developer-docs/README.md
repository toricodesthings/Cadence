# Developer docs

Planning docs. The plans themselves stay on your machine.

- **[MANIFESTO.md](../MANIFESTO.md)**: why Cadence exists and what it will never become. Binding.
- **updates/**: one plan per release, `X.Y.Z.md`, copied from `_templates/update.md`. Agents write every plan here, ready to implement.
- **archive/**: shipped plans, frozen.

## Where things stand

- Version: root `package.json`.
- Shipped and next: root `CHANGELOG.md`. `[Unreleased]` is the next release.
- In flight: `updates/`. Only `AGENTS.md` and `CLAUDE.md` there means nothing is planned.

## Changelog

When something users would notice lands, add one plain bullet under `## [Unreleased]`:

| Section | For | Next bump |
|---|---|---|
| Added / Removed | a feature appears or goes away | minor |
| Changed | a feature works differently | minor, or patch if small |
| Fixed | bugs, polish, dependency upgrades | patch |

Major = a breaking change. Internal-only work gets no bullet.

## Releasing

1. Put a one-line summary under `## [Unreleased]`. It becomes the in-app release title.
2. Commit everything; the tree must be clean on `main`. Do not push first: a push to `main` deploys.
3. Run `pnpm release` (or `minor` / `patch` / `major`). Try it first with `--dry-run`.

It stamps the changelog, bumps and syncs the version, commits, tags and pushes. The tag builds the desktop installers as a draft GitHub release.

When a plan ships, move it to `archive/X.Y.Z/`.
