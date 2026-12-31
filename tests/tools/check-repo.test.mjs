import assert from "node:assert/strict";
import { test } from "node:test";
import {
    backdropOutOfOrder,
    codacyIgnores,
    cspDrift,
    missingExemptions,
    ratchetProblems,
    rawUuidKeys,
    shippedBuildProblems,
    ucurdProblem,
    unpermittedPlugins,
    unstoredColumns,
} from "../../tools/check-repo.mjs";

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
    const grown = { rules: base.oxlint.rules, overrides: [off("old", "b.ts"), off("cadence/new", "c.ts")] };
    assert.equal(ratchetProblems(base, { jscpd: 0.6, oxlint: grown }).length, 2);
    assert.equal(ratchetProblems(base, { jscpd: 0.5, oxlint: base.oxlint }).length, 0);
});

test("only a plugin or type-aware mode the base lacks brings its own exemptions", () => {
    const base = { plugins: ["typescript"], rules: { "tw/a": "error" } };
    const run = (rule, from = base, options) =>
        ratchetProblems(
            { jscpd: 0, oxlint: from },
            { jscpd: 0, oxlint: { ...from, options, overrides: [{ files: ["a.ts"], rules: { [rule]: "off" } }] } },
        ).length;
    assert.equal(run("new-plugin/x"), 0);
    assert.equal(run("tw/b"), 1);
    assert.equal(run("typescript/x"), 1);
    assert.equal(run("typescript/x", base, { typeAware: true }), 0);
    assert.equal(run("typescript/x", { ...base, options: { typeAware: true } }, { typeAware: true }), 1);
});

test("ignore lists and the packages config only shrink", () => {
    const yaml = 'engines:\n    lizard:\n        exclude_paths:\n            # why\n            - "a/**"\n';
    assert.deepEqual(codacyIgnores(yaml), ["engines.lizard.exclude_paths: a/**"]);
    assert.equal(codacyIgnores('exclude_paths:\n    - "b/**" # why\n').length, 1);
    assert.equal(codacyIgnores('exclude_paths: ["c/**"]\n').length, 1);
    const strict = { rules: { r: "error" }, categories: { correctness: "warn" } };
    const lax = { ignorePatterns: ["apps/**"], categories: { correctness: "off" } };
    assert.equal(ratchetProblems({ jscpd: 0, oxlint: strict }, { jscpd: 0, oxlint: lax }).length, 3);
    const off = { rules: { old: "error" }, overrides: [{ files: ["a.ts"], rules: { old: "off" } }] };
    const base = { jscpd: 0, oxlint: {}, packages: { rules: { old: "error" } }, ignores: { f: ["a"] } };
    assert.equal(ratchetProblems(base, base).length, 0);
    assert.equal(ratchetProblems(base, { ...base, packages: off, ignores: { f: ["a", "b"] } }).length, 2);
});

test("lint limits only tighten and exemptions name real files", () => {
    const config = (max, level) => ({
        rules: { complexity: ["error", { max }] },
        overrides: [{ files: ["a.ts"], rules: { complexity: level } }],
    });
    const run = (now) => ratchetProblems({ jscpd: 0, oxlint: config(10, "error") }, { jscpd: 0, oxlint: now });
    assert.equal(run(config(10, "error")).length, 0);
    assert.equal(run(config(99, "error")).length, 1);
    assert.equal(run(config(10, "warn")).length, 1);
    assert.equal(missingExemptions(config(10, "off"), () => false).length, 1);
});

test("shipped builds stay safe", () => {
    const good = {
        libRs: ".plugin(runtime) tauri::Builder::default(); .plugin(tauri_plugin_single_instance::init(x)).plugin(other)",
        releaseWorkflow: "tauri build",
        wranglers: { w: '"dev": { "name": "d", "routes": [] }' },
    };
    assert.equal(shippedBuildProblems(good).length, 0);
    const bad = {
        libRs: "tauri::Builder::default().plugin(other)",
        releaseWorkflow: "--features dhat",
        wranglers: { w: '"dev": {}' },
    };
    assert.equal(shippedBuildProblems(bad).length, 3);
});
