import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// shortcut: only review stops these two lists growing, move them into ratchetProblems if one ever does.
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

export const shippedBuildProblems = ({ libRs, releaseWorkflow, wranglers }) => [
    ...(/tauri::Builder::default\(\)[\s\S]*?\.plugin\((\w+)/.exec(libRs)?.[1] === "tauri_plugin_single_instance"
        ? []
        : ["lib.rs: single-instance must be the first plugin registered"]),
    ...(/\b(dhat|devtools)\b/.test(releaseWorkflow) ? ["the release build must not enable dhat or devtools"] : []),
    // A dev deploy with routes would take over production's custom domains.
    ...Object.entries(wranglers)
        .filter(([, text]) => !/"dev":\s*\{[^[\]]*?"routes":\s*\[\]/.test(text))
        .map(([file]) => `${file}: env.dev needs "routes": []`),
];
const buildProblems = () =>
    shippedBuildProblems({
        libRs: read("apps/desktop/src-tauri/src/lib.rs"),
        releaseWorkflow: read(".github/workflows/cadence-desktop-release.yml"),
        wranglers: Object.fromEntries(
            ["apps/backend/wrangler.jsonc", "apps/frontend/wrangler.jsonc"].map((file) => [file, read(file)]),
        ),
    });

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
const SEVERITY = { off: 0, allow: 0, 0: 0, warn: 1, 1: 1, error: 2, deny: 2, 2: 2 };
// Last block wins, as in oxlint.
const settings = (config) =>
    new Map(
        [config, ...(config.overrides ?? [])].flatMap(({ files = ["*"], rules = {} }) =>
            Object.entries(rules).flatMap(([rule, value]) =>
                files.map((file) => [`${rule} for ${file}`, { rule, value: [value].flat() }]),
            ),
        ),
    );
function loosened(name, base, now) {
    const before = settings(base);
    return [...settings(now)].flatMap(([key, { rule, value }]) => {
        const was = (before.get(key) ?? before.get(`${rule} for *`))?.value;
        const level = SEVERITY[value[0]];
        if (!was || !level) return [];
        const looser = level < SEVERITY[was[0]] || value[1]?.max > was[1]?.max;
        return looser ? [`${name} loosens ${key}: fix the file`] : [];
    });
}
export const missingExemptions = (config, exists) =>
    Object.entries(offLists(config)).flatMap(([rule, files]) =>
        [...files]
            .filter((file) => !file.includes("*") && !exists(file))
            .map((file) => `.oxlintrc.json exempts ${file} from ${rule}, but it does not exist`),
    );
function weakened(name, base, now) {
    const ignored = (now.ignorePatterns ?? [])
        .filter((pattern) => !base.ignorePatterns?.includes(pattern))
        .map((pattern) => `${name} newly ignores ${pattern}: fix the file`);
    const categories = Object.entries(base.categories ?? {})
        .filter(([key, level]) => SEVERITY[now.categories?.[key] ?? "off"] < SEVERITY[level])
        .map(([key]) => `${name} lowers the ${key} category`);
    const dropped = Object.entries(base.rules ?? {})
        .filter(([rule, value]) => SEVERITY[[value].flat()[0]] && !(rule in (now.rules ?? {})))
        .map(([rule]) => `${name} drops ${rule}`);
    return [...ignored, ...categories, ...dropped];
}

const pluginOf = (rule) => rule.slice(0, rule.lastIndexOf("/"));
// A rule arrives when base never ran it: a new cadence rule, a new plugin, or type-aware mode switched on.
function arrives(rule, base, typed) {
    const known = [...ruleNames(base)];
    if (known.includes(rule)) return false;
    if (rule.startsWith("cadence/")) return true;
    if (rule.startsWith("typescript/") && typed) return true;
    return ![...(base.plugins ?? []), ...known.map(pluginOf)].includes(pluginOf(rule));
}

// oxlint takes typeAware only in the root config, so that one speaks for packages too.
const turnsTyped = (base, now) => Boolean(now.oxlint.options?.typeAware && !base.oxlint.options?.typeAware);

function oxlintProblems(name, base, now, typed) {
    const before = offLists(base);
    const added = Object.entries(offLists(now))
        .filter(([rule]) => !arrives(rule, base, typed))
        .flatMap(([rule, files]) =>
            [...files]
                .filter((file) => !before[rule]?.has(file))
                .map((file) => `${name} turns ${rule} off for ${file}: fix the file`),
        );
    return [...added, ...loosened(name, base, now), ...weakened(name, base, now)];
}

// Keyed by the enclosing YAML keys, so a path moved to another engine counts as new.
export function codacyIgnores(yaml) {
    const keys = [];
    return yaml.split("\n").flatMap((line) => {
        const [, indent, key] = /^( *)([\w-]+):/.exec(line) ?? [];
        if (key) keys.splice(indent.length / 4, Infinity, key);
        // An inline list is reported whole, so it always counts as new.
        const [, inline] = /exclude_paths: *(\[.*)$/.exec(line) ?? [];
        const [, double, single, bare] = /^ *- +(?:"([^"]+)"|'([^']+)'|([^\s#]+))(?: +#.*)? *$/.exec(line) ?? [];
        const path = inline ?? double ?? single ?? bare;
        return path ? [`${keys.join(".")}: ${path}`] : [];
    });
}

// shortcut: compares with origin/main, so only pre-push bites (CI sees itself); pass CI a base ref if that is bypassed.
export function ratchetProblems(base, now) {
    const problems = [];
    if (now.jscpd > base.jscpd) problems.push(`.jscpd.json threshold rose from ${base.jscpd} to ${now.jscpd}`);
    for (const [file, patterns] of Object.entries(now.ignores ?? {}))
        for (const pattern of patterns)
            // developer-docs holds drafts that never ship, the one ignore that may arrive.
            if (!base.ignores[file].includes(pattern) && !pattern.endsWith("developer-docs/**"))
                problems.push(`${file} newly ignores ${pattern}: fix the file`);
    const typed = turnsTyped(base, now);
    problems.push(...oxlintProblems(".oxlintrc.json", base.oxlint, now.oxlint, typed));
    if (now.packages)
        problems.push(...oxlintProblems("packages/oxlint.config.mts", base.packages, now.packages, typed));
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

// The config imports nothing, so either version of it loads from a temp folder.
async function moduleDefault(source) {
    const folder = mkdtempSync(join(tmpdir(), "check-repo-"));
    try {
        const file = join(folder, "config.mts");
        writeFileSync(file, source);
        return (await import(pathToFileURL(file))).default;
    } finally {
        rmSync(folder, { recursive: true });
    }
}

async function listProblems() {
    let ref = "HEAD";
    try {
        git("rev-parse", "--verify", "origin/main");
        ref = "origin/main";
    } catch {}
    const config = async (show) => {
        const jscpd = JSON.parse(show(".jscpd.json"));
        return {
            jscpd: jscpd.threshold,
            oxlint: JSON.parse(show(".oxlintrc.json")),
            packages: await moduleDefault(show("packages/oxlint.config.mts")),
            ignores: {
                ".jscpd.json": jscpd.ignore,
                ".oxfmtrc.json": JSON.parse(show(".oxfmtrc.json")).ignorePatterns,
                ".codacy.yaml": codacyIgnores(show(".codacy.yaml")),
            },
        };
    };
    const now = await config(read);
    return [
        ...ratchetProblems(await config((path) => git("show", `${ref}:${path}`)), now),
        ...missingExemptions(now.oxlint, (file) => existsSync(join(root, file))),
    ];
}

async function main() {
    const checks = [routeProblems, schemaProblems, cssProblems, desktopProblems, buildProblems, listProblems];
    const problems = (await Promise.all(checks.map((check) => check()))).flat();
    if (problems.length) {
        console.error(`check-repo: ${problems.length} problem(s)\n${problems.join("\n")}`);
        process.exit(1);
    }
    console.log("check-repo: ok");
}

if (realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
