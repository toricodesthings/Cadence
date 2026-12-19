import type { ChangelogEntry } from "@cadence/contracts/changelog";

export type { ChangelogEntry, ChangelogGlyph, ChangelogGroup, ChangelogGroupKind } from "@cadence/contracts/changelog";

declare const __CADENCE_CHANGELOG__: ChangelogEntry[];

export const CADENCE_CHANGELOG: ChangelogEntry[] = __CADENCE_CHANGELOG__;
