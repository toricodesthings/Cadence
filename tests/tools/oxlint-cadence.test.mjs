import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));

test("every rule in the fixture config reports the bad fixture", () => {
    let out = "";
    try {
        execFileSync(
            process.execPath,
            [
                "node_modules/oxlint/bin/oxlint",
                "-c",
                "tests/fixtures/oxlintrc.json",
                "--disable-nested-config",
                "tests/fixtures/lint-bad.tsx",
            ],
            { cwd: root, encoding: "utf8" },
        );
    } catch (error) {
        out = error.stdout;
    }
    const { rules } = JSON.parse(readFileSync(`${root}/tests/fixtures/oxlintrc.json`, "utf8"));
    for (const rule of Object.keys(rules))
        assert.ok(out.includes(`cadence(${rule.split("/")[1]})`), `${rule} did not report\n${out}`);
});
