import { z } from "zod";

export const changelogGlyphSchema = z.enum(["release", "fix", "tune"]);
export type ChangelogGlyph = z.infer<typeof changelogGlyphSchema>;

export const changelogGroupKindSchema = z.enum(["added", "changed", "removed", "fixed"]);
export type ChangelogGroupKind = z.infer<typeof changelogGroupKindSchema>;

export const changelogGroupSchema = z.object({
    kind: changelogGroupKindSchema,
    items: z.array(z.string()),
});
export type ChangelogGroup = z.infer<typeof changelogGroupSchema>;

export const changelogEntrySchema = z.object({
    version: z.string(),
    date: z.string().optional(),
    title: z.string(),
    groups: z.array(changelogGroupSchema),
    glyph: changelogGlyphSchema,
});
export type ChangelogEntry = z.infer<typeof changelogEntrySchema>;
