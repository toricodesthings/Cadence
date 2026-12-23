# developer-docs — docs, plans and releasing

Committed, except the plans in `updates/` and `archive/` and the run logs in `trails/`: git ignores those, so they exist only on the machine that wrote them. Plans, design work and notes live here and nowhere else; the vision is `../MANIFESTO.md`. `README.md` here is for the human; it is not a source of rules.

## Where to go

| If | Open |
| --- | --- |
| a change a user can see, or a breaking change | `../MANIFESTO.md` (binding) |
| writing a plan | `updates/AGENTS.md` |
| a design iteration (wireframes, mascot, logo) | `design/AGENTS.md` |
| what a change hits | `map/AGENTS.md` (if present) |
| what to reshape next, and what was turned down | `architecture.md` (if present) |
| a blank starter | `_templates/` |

## Where things stand

- Version: root `package.json`. Shipped and next: root `CHANGELOG.md`; `[Unreleased]` is the next release.
- In flight: `updates/`. Only `AGENTS.md` and `CLAUDE.md` there means nothing is planned. Shipped: `archive/X.Y.Z/`, frozen.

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

## Checks

- `python3 -I <tori-repo>/scripts/links.py developer-docs --skip archive`: every link inside resolves.
