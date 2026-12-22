// Repo rules that no linter sees: schema, route order, desktop parity, CSS order and the shrink-only lists.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// shortcut: both lists only ever shrink; nothing but review enforces that for these two.
const UCURD_LEGACY = [
    "ai/ai.route.ts",
    "ai/memory/memory.route.ts",
    "decisions/decisions.route.ts",
    "push/push.route.ts",
    "subtasks/subtasks.route.ts",
    "tags/tags.route.ts",
    "tasks/tasks.route.ts",
];
const UUID_KEY_LEGACY = { "core.ts": 1 };

const VERB_RANK = { post: 1, patch: 2, put: 2, get: 3, delete: 4 };
export function ucurdProblem(text) {
    let rank = 0;
    for (const [, verb] of text.matchAll(/^\s*\.(post|patch|put|get|delete)\(/gm)) {
        if (VERB_RANK[verb] < rank) return `.${verb}() is out of UCURD order (POST, PATCH/PUT, GET, DELETE)`;
        rank = VERB_RANK[verb];
    }
}

export const unstoredColumns = (sql) =>
    sql.split("\n").filter((line) => /GENERATED ALWAYS AS \(/.test(line) && !/\b(STORED|VIRTUAL)\b/.test(line));

export const rawUuidKeys = (text) => text.match(/uuid\("id"\)[^,]*?\.primaryKey\(\)/g)?.length ?? 0;

export const backdropOutOfOrder = (css) => /(?<!-webkit-)backdrop-filter:[^;]*;\s*-webkit-backdrop-filter:/.test(css);

const DESKTOP_ONLY = /(^|\.)neonauth\..*neon\.tech$|^accounts\.mistwood\.link$/;
const WEB_ONLY = /(^|\.)cloudflareinsights\.com$|^fonts\.(googleapis|gstatic)\.com$|^dashboard\.cadenceapp\.cloud$/;
const hosts = (csp) =>
    new Set(
        [...csp.matchAll(/(?:https?|wss?):\/\/([a-z0-9.-]+)/gi)]
            .map(([, host]) => host)
            .filter((host) => !/(^|\.)localhost$|^127\./.test(host)),
    );
export function cspDrift(desktopCsp, webCsp) {
    const [desktop, web] = [hosts(desktopCsp), hosts(webCsp)];
    return [
        ...[...desktop]
            .filter((h) => !web.has(h) && !DESKTOP_ONLY.test(h))
            .map((h) => `${h} is only in the desktop CSP`),
        ...[...web].filter((h) => !desktop.has(h) && !WEB_ONLY.test(h)).map((h) => `${h} is only in the web CSP`),
    ];
}

const RUST_ONLY_PLUGINS = new Set(["single-instance", "log", "dialog"]);
export function unpermittedPlugins(cargoToml, capabilities) {
    return [...cargoToml.matchAll(/^tauri-plugin-([a-z-]+)\s*=/gm)]
        .map(([, name]) => name)
        .filter((name) => !RUST_ONLY_PLUGINS.has(name) && !capabilities.includes(`"${name}:`));
}

const offLists = (config) => {
    const lists = {};
    for (const { files = ["*"], rules = {} } of [config, ...(config.overrides ?? [])])
        for (const [rule, level] of Object.entries(rules))
            if (["off", "allow", 0].includes([level].flat()[0]))
                lists[rule] = new Set([...(lists[rule] ?? []), ...files]);
    return lists;
};
const ruleNames = (config) =>
    new Set([config, ...(config.overrides ?? [])].flatMap((block) => Object.keys(block.rules ?? {})));
// A cadence/* rule new since `base` may arrive with its offenders listed; no other rule may gain an exemption.
// shortcut: compares with origin/main, so only pre-push bites (CI sees itself); pass CI a base ref if that is bypassed.
export function ratchetProblems(base, now) {
    const problems = [];
    if (now.jscpd > base.jscpd) problems.push(`.jscpd.json threshold rose from ${base.jscpd} to ${now.jscpd}`);
    const [before, known] = [offLists(base.oxlint), ruleNames(base.oxlint)];
    for (const [rule, files] of Object.entries(offLists(now.oxlint))) {
        if (rule.startsWith("cadence/") && !known.has(rule)) continue;
        for (const file of files)
            if (!before[rule]?.has(file)) problems.push(`.oxlintrc.json turns ${rule} off for ${file}: fix the file`);
    }
    return problems;
}

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const list = (dir, ext) =>
    readdirSync(join(root, dir), { recursive: true })
        .filter((file) => file.endsWith(ext))
        .map((file) => `${dir}/${file.replaceAll("\\", "/")}`);
const git = (...args) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });

function routeProblems() {
    return list("apps/backend/src/domains", ".route.ts")
        .filter((file) => !UCURD_LEGACY.some((legacy) => file.endsWith(`/${legacy}`)))
        .flatMap((file) => {
            const problem = ucurdProblem(read(file));
            return problem ? [`${file}: ${problem}`] : [];
        });
}

function schemaProblems() {
    const unstored = list("apps/backend/drizzle", ".sql")
        .filter((file) => unstoredColumns(read(file)).length)
        .map((file) => `${file}: generated column without STORED or VIRTUAL`);
    const raw = list("apps/backend/src/db/schema", ".ts")
        .filter((file) => !file.endsWith("/columns.ts"))
        .filter((file) => rawUuidKeys(read(file)) > (UUID_KEY_LEGACY[file.split("/").pop()] ?? 0))
        .map((file) => `${file}: primary keys use id() (columns.ts)`);
    return [...unstored, ...raw];
}

const cssProblems = () =>
    ["apps/frontend/app/app.css", "apps/landing/app/app.css"]
        .filter((file) => backdropOutOfOrder(read(file)))
        .map((file) => `${file}: put backdrop-filter after -webkit-backdrop-filter`);

function desktopProblems() {
    const desktop = "apps/desktop/src-tauri";
    const tauri = JSON.parse(read(`${desktop}/tauri.conf.json`));
    const cargo = read(`${desktop}/Cargo.toml`);
    const { version } = JSON.parse(read("package.json"));
    const synced = tauri.version === version && cargo.match(/^version = "([^"]+)"/m)?.[1] === version;
    const webCsp = read("apps/frontend/public/_headers").match(/Content-Security-Policy: (.*)/)[1];
    const capabilities = list(`${desktop}/capabilities`, ".json").map(read).join("");
    return [
        ...(synced ? [] : [`${desktop}: version differs from root package.json (only \`pnpm release\` changes it)`]),
        ...cspDrift(JSON.stringify(tauri.app.security.csp), webCsp),
        ...unpermittedPlugins(cargo, capabilities).map((name) => `${desktop}/capabilities: no ${name}: permission`),
    ];
}

function listProblems() {
    let ref = "HEAD";
    try {
        git("rev-parse", "--verify", "origin/main");
        ref = "origin/main";
    } catch {}
    const config = (show) => ({
        jscpd: JSON.parse(show(".jscpd.json")).threshold,
        oxlint: JSON.parse(show(".oxlintrc.json")),
    });
    return ratchetProblems(
        config((path) => git("show", `${ref}:${path}`)),
        config(read),
    );
}

function main() {
    const checks = [routeProblems, schemaProblems, cssProblems, desktopProblems, listProblems];
    const problems = checks.flatMap((check) => check());
    if (problems.length) {
        console.error(`check-repo: ${problems.length} problem(s)\n${problems.join("\n")}`);
        process.exit(1);
    }
    console.log("check-repo: ok");
}

if (realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
