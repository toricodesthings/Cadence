// Memory of Cadence's whole process tree, in MiB. `total` is PSS on Linux and private working set on
// Windows, so compare a number only with another from the same mode on the same data.
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { PROFILE, ROOT } from "./e2e-profile.mjs";

const USAGE = `pnpm mem <mode> [options]
  browser        the web app in Chrome, signed in (needs: pnpm preview, pnpm e2e:login)
  desktop        launch the Linux desktop binary, sample it idle, close it
  windows        sample the Cadence app already running on the Windows host (from WSL)
  sample <pid>   sample any running Linux process tree
  diff a b       compare two saved results

  --label <name>    result file name in output/mem (default: the mode)
  --runs <n>        browser, desktop: repeat and report the median (default 3)
  --settle <s>      wait before sampling (browser 5, desktop 20)
  --cycles <n>      browser: walk the routes n times; growth between walks is a leak (default 1)
  --headed          browser: real window and GPU instead of headless
  --detail          browser: add Chrome's per-allocator sizes (alloc.*); tracing inflates the totals
  --heap            browser: also save a heap snapshot and list its largest types
  --binary <path>   desktop: default apps/desktop/src-tauri/target/release/cadence-desktop
  --process <name>  windows: default cadence-desktop`;

const APP = process.env.E2E_APP_URL ?? "http://localhost:8788";
const OUT = join(ROOT, "output/mem");
const ROUTES = ["/schedule", "/upcoming", "/routines", "/events", "/browse", "/completed", "/weekly-review", "/today"];
const MIB = 1024 * 1024;
const round = (value) => Math.round(value * 10) / 10;

// Chrome's own toolbar renderer is not the app's.
export const processType = (cmdline) =>
    cmdline.includes("--top-chrome-webui")
        ? "chrome-ui"
        : (/--type=([\w-]+)/.exec(cmdline)?.[1] ?? basename(cmdline.split(/\0| --/)[0]));

export function parseSmaps(text) {
    const kb = (key) => Number(new RegExp(`^${key}:\\s+(\\d+)`, "m").exec(text)?.[1] ?? 0);
    return { pss: kb("Pss"), private: kb("Private_Clean") + kb("Private_Dirty") };
}

export function descendants(processes, rootPid) {
    const found = processes.filter((p) => p.pid === rootPid);
    // for...of also visits what the loop appends, which walks the whole tree.
    for (const parent of found) found.push(...processes.filter((p) => p.ppid === parent.pid && !found.includes(p)));
    return found;
}

// In: kB per process. Out: MiB for the whole tree, then per process type.
export function summarise(processes) {
    const kb = { total: 0, private: 0 };
    for (const p of processes) {
        kb.total += p.pss;
        kb.private += p.private;
        kb[`type.${p.type}`] = (kb[`type.${p.type}`] ?? 0) + p.pss;
    }
    const mib = Object.entries(kb).map(([key, value]) => [key, round(value / 1024)]);
    return { ...Object.fromEntries(mib), processes: processes.length };
}

export function median(runs) {
    const merge = (values) => {
        if (typeof values[0] === "number") {
            const sorted = values.toSorted((a, b) => a - b);
            const half = sorted.length >> 1;
            return round(sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2);
        }
        const keys = new Set(values.flatMap((value) => Object.keys(value)));
        // A process or allocator missing from a run used nothing in it.
        return Object.fromEntries([...keys].map((key) => [key, merge(values.map((value) => value[key] ?? 0))]));
    };
    return merge(runs);
}

export function diff(base, next) {
    const checkpoints = new Set([...Object.keys(base), ...Object.keys(next)]);
    return [...checkpoints].flatMap((checkpoint) => {
        const [a, b] = [base[checkpoint] ?? {}, next[checkpoint] ?? {}];
        return [...new Set([...Object.keys(a), ...Object.keys(b)])].map((metric) => ({
            checkpoint,
            metric,
            base: a[metric] ?? 0,
            next: b[metric] ?? 0,
            delta: round((b[metric] ?? 0) - (a[metric] ?? 0)),
        }));
    });
}

export function heapTop({ snapshot, nodes, strings }, count = 25) {
    const fields = snapshot.meta.node_fields;
    const [types] = snapshot.meta.node_types;
    const [type, name, size] = ["type", "name", "self_size"].map((field) => fields.indexOf(field));
    const totals = new Map();
    for (let at = 0; at < nodes.length; at += fields.length) {
        const kind = types[nodes[at + type]];
        const key = kind === "object" || kind === "native" ? strings[nodes[at + name]] : `(${kind})`;
        const entry = totals.get(key) ?? { name: key.slice(0, 80), count: 0, bytes: 0 };
        entry.count++;
        entry.bytes += nodes[at + size];
        totals.set(key, entry);
    }
    return [...totals.values()]
        .toSorted((a, b) => b.bytes - a.bytes)
        .slice(0, count)
        .map(({ bytes, ...entry }) => ({ ...entry, MiB: round(bytes / MIB) }));
}

function linuxProcesses() {
    return readdirSync("/proc")
        .filter((entry) => /^\d+$/.test(entry))
        .flatMap((entry) => {
            try {
                const stat = readFileSync(`/proc/${entry}/stat`, "utf8");
                const ppid = Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[1]);
                const cmdline = readFileSync(`/proc/${entry}/cmdline`, "utf8");
                return [{ pid: Number(entry), ppid, cmdline }];
            } catch {
                return [];
            }
        });
}

function sampleTree(rootPid, all = linuxProcesses()) {
    const tree = descendants(all, rootPid).flatMap(({ pid, cmdline }) => {
        try {
            const smaps = readFileSync(`/proc/${pid}/smaps_rollup`, "utf8");
            return [{ type: processType(cmdline), ...parseSmaps(smaps) }];
        } catch (error) {
            // Exited between the listing and the read. Anything else would silently under-count.
            if (error.code === "ENOENT" || error.code === "ESRCH") return [];
            throw error;
        }
    });
    if (!tree.length) throw new Error(`No process ${rootPid} to sample.`);
    return summarise(tree);
}

export function byAllocator(events) {
    const names = new Map(events.filter((e) => e.name === "process_name").map((e) => [e.pid, e.args.name]));
    const dumps = events.flatMap(({ pid, args }) =>
        Object.entries(args?.dumps?.allocators ?? {}).map(([name, dump]) => ({ pid, name, size: dump.attrs?.size })),
    );
    const bytes = {};
    // A name with a slash is a part of one already counted.
    for (const { pid, name, size } of dumps.filter((dump) => dump.size && !dump.name.includes("/"))) {
        const key = `alloc.${names.get(pid) ?? "process"}.${name}`;
        bytes[key] = (bytes[key] ?? 0) + Number.parseInt(size.value, 16);
    }
    const large = Object.entries(bytes).filter(([, value]) => value >= MIB);
    return Object.fromEntries(large.map(([key, value]) => [key, round(value / MIB)]));
}

// Chrome's own per-allocator accounting shows which part of a process holds the memory.
async function allocators(context) {
    const session = await context.browser().newBrowserCDPSession();
    const events = [];
    session.on("Tracing.dataCollected", ({ value }) => events.push(...value));
    await session.send("Tracing.start", {
        transferMode: "ReportEvents",
        traceConfig: { includedCategories: ["disabled-by-default-memory-infra"], excludedCategories: ["*"] },
    });
    await session.send("Tracing.requestMemoryDump", { levelOfDetail: "light" });
    const complete = new Promise((resolve) => session.once("Tracing.tracingComplete", resolve));
    await session.send("Tracing.end");
    await complete;
    await session.detach();

    return byAllocator(events);
}

async function saveHeap(cdp, file) {
    const chunks = [];
    const collect = ({ chunk }) => chunks.push(chunk);
    cdp.on("HeapProfiler.addHeapSnapshotChunk", collect);
    await cdp.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false });
    cdp.off("HeapProfiler.addHeapSnapshotChunk", collect);
    const text = chunks.join("");
    writeFileSync(file, text);
    console.table(heapTop(JSON.parse(text)));
    console.log(`Heap snapshot: ${file}`);
}

async function browserRun({ settle, cycles, headed, detail, heapFile }) {
    const { chromium } = await import("playwright");
    const context = await chromium.launchPersistentContext(PROFILE, {
        channel: "chrome",
        headless: !headed,
        viewport: { width: 1440, height: 960 },
    });
    try {
        await context.addInitScript(() => performance.setResourceTimingBufferSize(5000));
        const page = context.pages()[0] ?? (await context.newPage());
        const cdp = await context.newCDPSession(page);
        // The service worker would serve the previous build.
        await cdp.send("Storage.clearDataForOrigin", {
            origin: new URL(APP).origin,
            storageTypes: "service_workers,cache_storage",
        });
        const root = linuxProcesses().find(
            (p) => p.cmdline.includes(`--user-data-dir=${PROFILE}`) && !p.cmdline.includes("--type="),
        );
        if (!root) throw new Error("Cannot find the Chrome process; this mode needs Linux.");

        const checkpoint = async () => {
            await sleep(settle * 1000);
            // One pass leaves objects that only became garbage through it.
            await cdp.send("HeapProfiler.collectGarbage");
            await cdp.send("HeapProfiler.collectGarbage");
            await sleep(1000);
            const heap = await cdp.send("Runtime.getHeapUsage");
            const dom = await cdp.send("Memory.getDOMCounters");
            const scripts = await page.evaluate(() =>
                performance
                    .getEntriesByType("resource")
                    .filter((entry) => new URL(entry.name).pathname.endsWith(".js"))
                    .reduce((bytes, entry) => bytes + entry.decodedBodySize, 0),
            );
            return {
                ...sampleTree(root.pid),
                jsHeap: round(heap.usedSize / MIB),
                jsLoaded: round(scripts / MIB),
                domNodes: dom.nodes,
                listeners: dom.jsEventListeners,
                ...(detail && (await allocators(context))),
            };
        };
        // A client-side navigation, so what earlier routes keep stays in memory.
        const visit = async (route) => {
            await page.evaluate((to) => {
                history.pushState(null, "", to);
                dispatchEvent(new PopStateEvent("popstate"));
            }, route);
            await page.waitForTimeout(1500);
        };

        await page.goto(`${APP}/today`);
        await page.waitForLoadState("networkidle");
        if (new URL(page.url()).pathname.startsWith("/auth"))
            throw new Error("Signed out. Run pnpm e2e:login with pnpm preview running.");

        const result = { today: await checkpoint() };
        for (let cycle = 1; cycle <= cycles; cycle++) {
            for (const route of ROUTES) await visit(route);
            result[`walk${cycle}`] = await checkpoint();
        }
        if (heapFile) await saveHeap(cdp, heapFile);
        return result;
    } finally {
        await context.close();
    }
}

async function desktopRun({ binary, settle }) {
    const app = spawn(binary, [], { stdio: "ignore" });
    try {
        await once(app, "spawn");
        await sleep(settle * 1000);
        if (app.exitCode !== null) throw new Error("The app exited early. Is another Cadence already running?");
        return { idle: sampleTree(app.pid) };
    } finally {
        if (app.exitCode === null && app.kill()) await once(app, "exit");
        // WebKit's processes outlive the app briefly and would take a share of the next run's PSS.
        await sleep(3000);
    }
}

function windowsSample(name) {
    const script = `$ws=@{}; Get-CimInstance Win32_PerfRawData_PerfProc_Process | ForEach-Object { $ws[[int]$_.IDProcess]=$_.WorkingSetPrivate }
Get-CimInstance Win32_Process | ForEach-Object { [pscustomobject]@{pid=[int]$_.ProcessId; ppid=[int]$_.ParentProcessId; name=$_.Name; cmdline=$_.CommandLine; bytes=$ws[[int]$_.ProcessId]} } | ConvertTo-Json -Compress`;
    const all = JSON.parse(
        execFileSync("powershell.exe", ["-NoProfile", "-Command", script], { encoding: "utf8", maxBuffer: 64 * MIB }),
    );
    const exe = `${name}.exe`.toLowerCase();
    const isApp = (p) => p?.name.toLowerCase() === exe;
    const roots = all.filter((p) => isApp(p) && !isApp(all.find((parent) => parent.pid === p.ppid)));
    if (!roots.length) throw new Error(`${exe} is not running on Windows. Open it, then run this again.`);
    const tree = roots.flatMap((root) => descendants(all, root.pid));
    return {
        idle: summarise(
            tree.map((p) => ({
                type: /--type=([\w-]+)/.exec(p.cmdline ?? "")?.[1] ?? p.name,
                pss: p.bytes / 1024,
                private: p.bytes / 1024,
            })),
        ),
    };
}

async function repeat(runs, run) {
    const results = [];
    for (let at = 1; at <= runs; at++) {
        results.push(await run(at));
        console.log(`run ${at}/${runs} done`);
    }
    return results;
}

const MODES = {
    async browser(values, label) {
        const runs = Number(values.runs);
        const { headed, detail } = values;
        const options = { settle: Number(values.settle ?? 5), cycles: Number(values.cycles), headed, detail };
        const heapFile = values.heap ? join(OUT, `${label}.heapsnapshot`) : undefined;
        return { results: await repeat(runs, (at) => browserRun({ ...options, heapFile: at === runs && heapFile })) };
    },
    async desktop(values) {
        const binary = values.binary ?? join(ROOT, "apps/desktop/src-tauri/target/release/cadence-desktop");
        // An old binary embeds an old frontend, so the date is part of the result.
        const build = statSync(binary).mtime.toISOString();
        console.log(`${binary} (built ${build})`);
        const options = { binary, settle: Number(values.settle ?? 20) };
        return { build, results: await repeat(Number(values.runs), () => desktopRun(options)) };
    },
    windows: (values) => ({ results: [windowsSample(values.process)] }),
    sample: (_, __, pid) => pid && { results: [{ idle: sampleTree(Number(pid)) }] },
};

// Metrics as rows: there are too many to read as columns.
function print(checkpoints) {
    const metrics = new Set(Object.values(checkpoints).flatMap((values) => Object.keys(values)));
    const row = (metric) =>
        Object.fromEntries(Object.entries(checkpoints).map(([at, values]) => [at, values[metric] ?? 0]));
    console.table(Object.fromEntries([...metrics].map((metric) => [metric, row(metric)])));
}

function printDiff(files) {
    const [base, next] = files.map((file) => JSON.parse(readFileSync(file, "utf8")));
    if (base.mode !== next.mode) console.warn(`Different modes (${base.mode}, ${next.mode}): not comparable.`);
    console.table(diff(base.checkpoints, next.checkpoints));
}

function save(record) {
    const commit = execFileSync("git", ["describe", "--always", "--dirty"], { cwd: ROOT, encoding: "utf8" }).trim();
    const checkpoints = median(record.results);
    const file = join(OUT, `${record.label}.json`);
    writeFileSync(
        file,
        `${JSON.stringify({ commit, at: new Date().toISOString(), checkpoints, ...record }, null, 2)}\n`,
    );
    print(checkpoints);
    console.log(`Saved ${file}`);
}

async function main() {
    const { values, positionals } = parseArgs({
        allowPositionals: true,
        options: {
            label: { type: "string" },
            runs: { type: "string", default: "3" },
            settle: { type: "string" },
            cycles: { type: "string", default: "1" },
            headed: { type: "boolean", default: false },
            detail: { type: "boolean", default: false },
            heap: { type: "boolean", default: false },
            binary: { type: "string" },
            process: { type: "string", default: "cadence-desktop" },
        },
    });
    const [mode, ...args] = positionals;
    if (mode === "diff" && args.length === 2) return printDiff(args);

    const label = values.label ?? mode;
    mkdirSync(OUT, { recursive: true });
    const measured = await MODES[mode]?.(values, label, ...args);
    if (measured) return save({ mode, label, options: values, ...measured });
    console.log(USAGE);
    process.exitCode = 1;
}

if (import.meta.main) await main();
