import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("the CI matrix runs UTC and every zone that test:tz runs", () => {
    const local = read("tools/test-tz.mjs")
        .match(/const ZONES = \[([^\]]+)\]/)[1]
        .match(/\w+\/\w+/g);
    const ci = read(".github/workflows/ci.yml")
        .match(/zone: \[([^\]]+)\]/)[1]
        .split(", ");
    assert.deepEqual(ci, ["UTC", ...local]);
});
