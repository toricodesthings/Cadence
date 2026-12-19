import { describe, expect, it } from "vitest";
import { formatVersionLabel, parseChangelog, parseReleaseInfo } from "@cadence/domain/changelog";
import { changelogEntrySchema } from "@cadence/contracts/changelog";

describe("parseChangelog", () => {
    it("keeps the summary, date and grouped bullets, and skips Unreleased", () => {
        const [entry, ...rest] = parseChangelog(
            [
                "## [Unreleased]",
                "",
                "### Added",
                "",
                "- Soon",
                "",
                "## [0.2.0] - 2026-09-21",
                "",
                "A calmer Today",
                "",
                "### Added",
                "",
                "- One",
                "- Two",
                "",
                "### Fixed",
                "",
                "- Three",
            ].join("\n"),
        );

        expect(rest).toHaveLength(0);
        expect(entry).toEqual({
            version: "v0.2.0 Beta",
            date: "2026-09-21",
            title: "A calmer Today",
            groups: [
                { kind: "added", items: ["One", "Two"] },
                { kind: "fixed", items: ["Three"] },
            ],
            glyph: "release",
        });
        expect(changelogEntrySchema.parse(entry)).toEqual(entry);
    });

    it("rejects bullets longer than one line and ignores CRLF line endings", () => {
        expect(() => parseChangelog(`## [0.1.0]\r\n\r\n### Fixed\r\n\r\n- ${"x".repeat(120)}\r\n`)).not.toThrow();
        expect(() => parseChangelog(`## [0.1.0]\n\n### Fixed\n\n- ${"x".repeat(121)}`)).toThrow(/120 characters/);
    });

    it("assigns glyphs from section kinds and parses release info strings", () => {
        expect(formatVersionLabel("0.5.0")).toBe("v0.5.0 Beta");
        expect(formatVersionLabel("2.9.5")).toBe("v2.9.5");
        const info = parseReleaseInfo(
            JSON.stringify({ version: "2.9.5" }),
            "## [2.9.5]\n\n### Changed\n\n- Tuned\n\n## [2.9.4]\n\n### Fixed\n\n- Fixed\n",
        );
        expect(info.version).toBe("v2.9.5");
        expect(info.semver).toBe("2.9.5");
        expect(info.changelog.map((e) => e.glyph)).toEqual(["tune", "fix"]);
    });
});
