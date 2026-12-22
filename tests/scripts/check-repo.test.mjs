import assert from "node:assert/strict";
import { test } from "node:test";
import {
    backdropOutOfOrder,
    cspDrift,
    ratchetProblems,
    rawUuidKeys,
    ucurdProblem,
    unpermittedPlugins,
    unstoredColumns,
} from "../../scripts/check-repo.mjs";

test("route verbs follow UCURD", () => {
    assert.equal(ucurdProblem("\n.post(\n.patch(\n.get(\n.delete("), undefined);
    assert.match(ucurdProblem("\n.get(\n.post("), /UCURD/);
});

test("schema rules", () => {
    assert.equal(unstoredColumns('"a" uuid GENERATED ALWAYS AS (x),').length, 1);
    assert.equal(unstoredColumns('"a" uuid GENERATED ALWAYS AS (x) STORED,').length, 0);
    assert.equal(rawUuidKeys('id: uuid("id").primaryKey(),'), 1);
});

test("backdrop-filter follows its WebKit twin", () => {
    assert.ok(backdropOutOfOrder("backdrop-filter: blur(1px);\n -webkit-backdrop-filter: blur(1px);"));
    assert.ok(!backdropOutOfOrder("-webkit-backdrop-filter: blur(1px);\n backdrop-filter: blur(1px);"));
});

test("desktop parity", () => {
    assert.deepEqual(cspDrift("connect-src https://a.dev http://localhost:1", "connect-src https://a.dev"), []);
    assert.equal(cspDrift("connect-src https://new.dev", "").length, 1);
    assert.deepEqual(unpermittedPlugins('tauri-plugin-shell = "2"\ntauri-plugin-log = "2"', ""), ["shell"]);
});

test("lists only shrink, but a new rule may arrive with its offenders", () => {
    const off = (rule, file) => ({ files: [file], rules: { [rule]: "off" } });
    const base = { jscpd: 0.5, oxlint: { rules: { old: "error" }, overrides: [off("old", "a.ts")] } };
    const grown = { overrides: [off("old", "b.ts"), off("cadence/new", "c.ts")] };
    assert.equal(ratchetProblems(base, { jscpd: 0.6, oxlint: grown }).length, 2);
    assert.equal(ratchetProblems(base, { jscpd: 0.5, oxlint: base.oxlint }).length, 0);
});
