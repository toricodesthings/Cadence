// Startup benchmark for web: cold and warm, phone (Chromium, WebKit) and desktop. Needs `pnpm preview`,
// and a signed-in e2e profile (`pnpm e2e:login`). Network delay comes from a local proxy, so both engines get the same.
//   node tools/startup-bench.mjs [--runs 10] [--only phone-webkit] [--scenario warm] [--path /today] [--label base]
// Frame numbers need real graphics: run it with Windows Node and --channel chrome --headed (see --help output in code).
import { createServer, request as httpRequest } from "node:http";
import { connect } from "node:net";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const { values: args } = parseArgs({
    options: {
        runs: { type: "string", default: "10" },
        only: { type: "string" },
        scenario: { type: "string" },
        path: { type: "string", default: "/today" },
        label: { type: "string", default: "run" },
        headed: { type: "boolean", default: false },
        channel: { type: "string" },
        playwright: { type: "string", default: "playwright" },
        state: { type: "string" },
        session: { type: "string" },
        css: { type: "string" },
        out: { type: "string" },
        trace: { type: "boolean", default: false },
        video: { type: "boolean", default: false },
        "no-proxy": { type: "boolean", default: false },
    },
});

const playwright = await import(args.playwright);
const { chromium, webkit, devices } = playwright.default ?? playwright;

const UPSTREAM = 8788;
const PHONE_PORT = 8799;
const DESKTOP_PORT = 8798;
// WebKit drops Secure cookies on plain-HTTP localhost, so the proxy renames them on the way out and back.
const COOKIE = "bench_cadence_";
// Fixed throttling: 100 ms added to every request, 9 Mbit/s down, and (Chromium only) a 4x slower CPU.
const PHONE_NET = { latencyMs: 100, bytesPerSecond: 9_000_000 / 8 };
const CPU_RATE = 4;
const ON_TIME_MS = 20;
const OUT = args.out ?? fileURLToPath(new URL("../output/startup", import.meta.url));
const STATE = args.state ?? join(OUT, "session.json");
mkdirSync(OUT, { recursive: true });

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function proxy(port, latencyMs, bytesPerSecond) {
    const server = createServer((req, res) => {
        setTimeout(() => {
            const headers = { ...req.headers, host: `localhost:${UPSTREAM}` };
            if (headers.cookie) headers.cookie = headers.cookie.replaceAll(COOKIE, "__Host-cadence_");
            if (headers.origin) headers.origin = `http://localhost:${UPSTREAM}`;
            const up = httpRequest(
                { host: "localhost", port: UPSTREAM, path: req.url, method: req.method, headers },
                async (from) => {
                    const out = { ...from.headers };
                    if (out["set-cookie"])
                        out["set-cookie"] = out["set-cookie"].map((value) =>
                            value.replace("__Host-cadence_", COOKIE).replace(/; Secure/i, ""),
                        );
                    // Plain HTTP only: WebKit would upgrade localhost subresources to HTTPS.
                    delete out["strict-transport-security"];
                    if (out["content-security-policy"])
                        out["content-security-policy"] = out["content-security-policy"].replace(
                            "; upgrade-insecure-requests",
                            "",
                        );
                    res.writeHead(from.statusCode, out);
                    try {
                        for await (const chunk of from) {
                            res.write(chunk);
                            if (bytesPerSecond) await wait((chunk.length / bytesPerSecond) * 1000);
                        }
                    } finally {
                        res.end();
                    }
                },
            );
            up.on("error", () => res.destroy());
            req.pipe(up);
        }, latencyMs);
    });
    server.on("upgrade", (req, socket, head) => {
        const up = connect(UPSTREAM, "localhost", () => {
            const headers = { ...req.headers, host: `localhost:${UPSTREAM}`, origin: `http://localhost:${UPSTREAM}` };
            if (headers.cookie) headers.cookie = headers.cookie.replaceAll(COOKIE, "__Host-cadence_");
            const lines = Object.entries(headers).map(([key, value]) => `${key}: ${value}`);
            up.write(`${req.method} ${req.url} HTTP/1.1\r\n${lines.join("\r\n")}\r\n\r\n`);
            up.write(head);
            socket.pipe(up).pipe(socket);
        });
        up.on("error", () => socket.destroy());
        socket.on("error", () => up.destroy());
    });
    return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}

const chromeOptions = args.channel ? { channel: args.channel } : {};
const PROFILES = {
    "phone-chromium": {
        engine: chromium,
        port: PHONE_PORT,
        launch: chromeOptions,
        cpu: CPU_RATE,
        context: {
            viewport: { width: 390, height: 844 },
            deviceScaleFactor: 3,
            isMobile: true,
            hasTouch: true,
            userAgent: devices["Pixel 7"].userAgent,
        },
    },
    "phone-webkit": { engine: webkit, port: PHONE_PORT, launch: {}, context: { ...devices["iPhone 14"] } },
    "desktop-web": {
        engine: chromium,
        port: DESKTOP_PORT,
        launch: chromeOptions,
        context: { viewport: { width: 1440, height: 900 } },
    },
};

const SCENARIOS = {
    cold: null,
    "warm-valid-today": { expired: false, age: 0 },
    "warm-expired-today": { expired: true, age: 0 },
    "warm-valid-yesterday": { expired: false, age: 1 },
    "warm-expired-yesterday": { expired: true, age: 1 },
};

// Runs in the page before anything else.
function probe() {
    const seen = { frames: [], longTasks: [], shifts: [], sceneGone: null, usable: null, started: false };
    window.__bench = seen;
    const observe = (type, list, pick) => {
        try {
            new PerformanceObserver((entries) => list.push(...entries.getEntries().map(pick))).observe({
                type,
                buffered: true,
            });
        } catch {}
    };
    observe("longtask", seen.longTasks, (e) => [Math.round(e.startTime), Math.round(e.duration)]);
    observe("layout-shift", seen.shifts, (e) => [Math.round(e.startTime), e.value]);
    let tail = 0;
    const tick = () => {
        const now = performance.now();
        const scene = document.querySelector(".loading-screen");
        if (scene) seen.started = true;
        if (seen.started && !scene && seen.sceneGone === null) seen.sceneGone = now;
        if (seen.sceneGone !== null && seen.usable === null && !document.querySelector("[data-startup-hidden]"))
            seen.usable = now;
        seen.frames.push(Math.round(now * 10) / 10);
        if (seen.usable === null || tail++ < 30) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
}

function saveState(cookies) {
    // Session cookies: owner-only, and removed once the session is handed back.
    writeFileSync(STATE, JSON.stringify(cookies), { mode: 0o600 });
    chmodSync(STATE, 0o600);
}

const toBench = (list) =>
    list
        .filter((c) => c.name.startsWith("__Host-cadence_"))
        .map((c) => ({ ...c, name: c.name.replace("__Host-cadence_", COOKIE), secure: false }));
const toApp = (list) => list.map((c) => ({ ...c, name: c.name.replace(COOKIE, "__Host-cadence_"), secure: true }));

async function withProfile(run) {
    const { PROFILE } = await import("./e2e-profile.mjs");
    const context = await chromium.launchPersistentContext(PROFILE, { channel: "chrome" });
    try {
        return await run(context);
    } finally {
        await context.close();
    }
}

// Borrows the e2e profile's session; refresh tokens rotate, so it is handed back at the end.
async function seedSession() {
    if (args.state) return;
    await withProfile(async (context) => {
        const origin = `http://localhost:${UPSTREAM}`;
        const answer = await context.request.post(`${origin}/api/v1/session/token`, { headers: { origin } });
        if (!answer.ok()) throw new Error("The e2e profile is signed out: run pnpm e2e:login, then retry.");
        saveState(toBench(await context.cookies()));
    });
}
const returnSession = () => (args.state ? null : withProfile((context) => context.addCookies(toApp(cookies()))));
const cookies = () => JSON.parse(readFileSync(STATE, "utf8"));

async function open(profile, dir, video) {
    const options = {
        ...profile.launch,
        ...profile.context,
        headless: !args.headed,
        ...(video ? { recordVideo: { dir: join(OUT, "video", video), size: profile.context.viewport } } : {}),
    };
    const context = await profile.engine.launchPersistentContext(dir, options);
    await context.clearCookies();
    await context.addCookies(cookies());
    return context;
}

async function close(context) {
    const next = (await context.cookies()).filter((c) => c.name.startsWith(COOKIE));
    if (next.some((c) => c.name === `${COOKIE}rt`)) saveState(next);
    await context.close();
}

async function throttle(profile, page) {
    if (!profile.cpu) return null;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: profile.cpu });
    return cdp;
}

const IDB = `((mode, run) => new Promise((resolve, reject) => {
    const open = indexedDB.open("keyval-store");
    open.onupgradeneeded = () => open.result.createObjectStore("keyval");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
        const tx = open.result.transaction("keyval", mode);
        const request = run(tx.objectStore("keyval"));
        tx.oncomplete = () => { open.result.close(); resolve(request.result); };
        tx.onerror = () => reject(tx.error);
    };
}))`;

// Same data every run; "yesterday" moves every saved day and timestamp back.
function aged(saved, days) {
    if (!days) return saved;
    const shift = days * 86_400_000;
    const day = (value) =>
        typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
            ? new Date(Date.parse(value) - shift).toISOString().slice(0, 10)
            : value;
    const deep = (value) =>
        Array.isArray(value)
            ? value.map(deep)
            : value && typeof value === "object"
              ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, deep(v)]))
              : day(value);
    return {
        ...saved,
        timestamp: saved.timestamp - shift,
        clientState: {
            ...saved.clientState,
            queries: saved.clientState.queries.map((q) => {
                const queryKey = deep(q.queryKey);
                return {
                    ...q,
                    queryKey,
                    queryHash: JSON.stringify(queryKey, (_, v) =>
                        v && typeof v === "object" && !Array.isArray(v)
                            ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
                            : v,
                    ),
                    state: { ...q.state, dataUpdatedAt: q.state.dataUpdatedAt - shift },
                };
            }),
        },
    };
}

async function prime(profile, dir, origin) {
    rmSync(dir, { recursive: true, force: true });
    const context = await open(profile, dir);
    const page = await context.newPage();
    await page.goto(origin + args.path);
    await page.waitForFunction(() => !document.querySelector(".loading-screen"), null, { timeout: 60_000 });
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload();
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 60_000 });
    await page.waitForTimeout(6000);
    const saved = await page.evaluate(`${IDB}("readonly", (s) => s.get("cadence-query-cache"))`);
    const identity = await page.evaluate(() => localStorage.getItem("cadence-offline-identity"));
    if (!saved || !identity) throw new Error("No saved workspace after priming; this run could not be warm.");
    await close(context);
    return saved;
}

// Writes the template while no app code is running: the service worker never intercepts /api.
async function reseed(context, origin, saved) {
    const page = await context.newPage();
    await page.goto(`${origin}/api/v1/bench-blank`);
    await page.evaluate(`${IDB}("readwrite", (s) => s.put(${JSON.stringify(saved)}, "cadence-query-cache"))`);
    await page.close();
}

async function trace(cdp, run) {
    await cdp.send("Tracing.start", {
        transferMode: "ReturnAsStream",
        traceConfig: {
            includedCategories: [
                "devtools.timeline",
                "disabled-by-default-devtools.timeline",
                "disabled-by-default-devtools.timeline.frame",
                "blink.user_timing",
                "loading",
                "toplevel",
            ],
        },
    });
    await run();
    const done = new Promise((resolve) => cdp.once("Tracing.tracingComplete", resolve));
    await cdp.send("Tracing.end");
    const { stream } = await done;
    let text = "";
    for (;;) {
        const part = await cdp.send("IO.read", { handle: stream });
        text += part.data;
        if (part.eof) return text;
    }
}

async function measure(profile, context, origin, name, index) {
    const page = await context.newPage();
    await page.addInitScript(probe);
    // One-variable A/B without a rebuild.
    if (args.css)
        await page.addInitScript((css) => {
            const add = () =>
                document.documentElement.append(Object.assign(document.createElement("style"), { textContent: css }));
            if (document.documentElement) add();
            else
                new MutationObserver((_, o) => document.documentElement && (o.disconnect(), add())).observe(document, {
                    childList: true,
                });
        }, args.css);
    const cdp = await throttle(profile, page);
    const go = async () => {
        await page.goto(origin + args.path, { waitUntil: "commit" });
        await page
            .waitForFunction(() => typeof window.__bench?.usable === "number", null, { timeout: 60_000 })
            .catch(async (error) => {
                await page.screenshot({ path: join(OUT, `${args.label}-${name}-stuck.png`) });
                const state = await page.evaluate(() => JSON.stringify(window.__bench).slice(0, 300));
                throw new Error(`Stuck at ${page.url()} ${state}`, { cause: error });
            });
        await page.waitForTimeout(700);
    };
    if (args.trace && index === 0 && profile.engine === chromium) {
        const session = cdp ?? (await context.newCDPSession(page));
        writeFileSync(join(OUT, `${args.label}-${name}.trace.json`), await trace(session, go));
    } else await go();

    const result = await page.evaluate(() => {
        const marks = Object.fromEntries(
            performance
                .getEntriesByType("mark")
                .filter((m) => m.name.startsWith("cadence.startup."))
                .map((m) => [m.name.slice(16), Math.round(m.startTime)]),
        );
        const reads = performance
            .getEntriesByType("resource")
            .filter((r) => r.name.includes("/api/v1/"))
            .map((r) => [new URL(r.name).pathname.slice(8), Math.round(r.startTime), Math.round(r.responseEnd)]);
        const nav = performance.getEntriesByType("navigation")[0];
        const gl = document.createElement("canvas").getContext("webgl");
        const info = gl?.getExtension("WEBGL_debug_renderer_info");
        return {
            ...window.__bench,
            marks,
            reads,
            worker: Boolean(navigator.serviceWorker.controller),
            workerStart: nav.workerStart,
            htmlEnd: Math.round(nav.responseEnd),
            path: location.pathname,
            paint: Math.round(performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0),
            gpu: gl ? gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : "none",
        };
    });
    await page.close();

    const gaps = result.frames.slice(1).map((t, i) => [result.frames[i], t - result.frames[i]]);
    // Frames count from first paint: before it there is no scene to stutter.
    const during = gaps.filter(([at]) => at >= result.paint && at <= result.sceneGone).map(([, gap]) => gap);
    return {
        paint: result.paint,
        gpu: result.gpu,
        usable: Math.round(result.usable),
        sceneGone: Math.round(result.sceneGone),
        onTime: during.length ? during.filter((g) => g <= ON_TIME_MS).length / during.length : 0,
        maxGap: Math.round(Math.max(0, ...during)),
        over50: during.filter((g) => g > 50).length,
        longTasks: result.longTasks,
        shift: Math.round(result.shifts.reduce((n, [, v]) => n + v, 0) * 1000) / 1000,
        marks: result.marks,
        reads: result.reads,
        htmlEnd: result.htmlEnd,
        fromWorker: result.worker && result.workerStart > 0,
        path: result.path,
    };
}

const quantile = (values, q) => {
    const sorted = values.toSorted((a, b) => a - b);
    const at = (sorted.length - 1) * q;
    const low = Math.floor(at);
    return sorted[low] + (sorted[Math.ceil(at)] - sorted[low]) * (at - low);
};

function summarise(runs) {
    const of = (pick) => runs.map(pick).filter((v) => v !== undefined);
    const mid = (pick) => (of(pick).length ? Math.round(quantile(of(pick), 0.5)) : null);
    return {
        n: runs.length,
        median: mid((r) => r.usable),
        p95: Math.round(
            quantile(
                of((r) => r.usable),
                0.95,
            ),
        ),
        onTime:
            Math.round(
                quantile(
                    of((r) => r.onTime),
                    0.5,
                ) * 1000,
            ) / 10,
        maxGap: mid((r) => r.maxGap),
        longMs: mid((r) => r.longTasks.reduce((n, [, d]) => n + d, 0)),
        shift: Math.max(...of((r) => r.shift)),
        htmlEnd: mid((r) => r.htmlEnd),
        paint: mid((r) => r.paint),
        gpu: runs[0]?.gpu,
        session: mid((r) => r.marks["session.ready"]),
        restore: mid((r) => r.marks["restore.ready"]),
        data: mid((r) => r.marks["required_data.ready"]),
        reveal: mid((r) => r.marks["reveal.ready"]),
    };
}

// For a run on another machine: `--session export`, copy the file, pass it as --state, copy it back, `--session return`.
if (args.session) {
    if (args.session === "export") await seedSession();
    else {
        await returnSession();
        rmSync(STATE, { force: true });
    }
    process.exit(0);
}
const servers = args["no-proxy"]
    ? []
    : await Promise.all([proxy(PHONE_PORT, PHONE_NET.latencyMs, PHONE_NET.bytesPerSecond), proxy(DESKTOP_PORT, 0, 0)]);
await seedSession();
const selected = (list, name) => !list || list.split(",").some((s) => name.startsWith(s));

async function oneRun(name, profile, origin, dir, scenario, saved, index) {
    const warm = SCENARIOS[scenario];
    const coldDir = `${dir}-cold`;
    if (!warm) rmSync(coldDir, { recursive: true, force: true });
    const video = args.video && index === 0 ? `${args.label}-${name}-${scenario}` : null;
    const context = await open(profile, warm ? dir : coldDir, video);
    try {
        if (warm) {
            await reseed(context, origin, aged(saved, warm.age));
            if (warm.expired) await context.clearCookies({ name: `${COOKIE}at` });
        }
        const run = await measure(profile, context, origin, `${name}-${scenario}`, index);
        if (run.path !== args.path) throw new Error(`Landed on ${run.path}, not ${args.path}`);
        if (warm && !run.fromWorker) throw new Error("The service worker did not serve a warm run");
        return run;
    } finally {
        await close(context);
    }
}

async function benchProfile(name, profile, results) {
    const origin = `http://localhost:${profile.port}`;
    const dir = join(WORK, name);
    let saved;
    for (const scenario of Object.keys(SCENARIOS).filter((s) => selected(args.scenario, s))) {
        if (SCENARIOS[scenario]) saved ??= await prime(profile, dir, origin);
        const runs = [];
        for (let index = 0; index < Number(args.runs); index++)
            runs.push(await oneRun(name, profile, origin, dir, scenario, saved, index));
        const key = `${name} ${scenario}`;
        results[key] = { summary: summarise(runs), runs };
        console.log(key.padEnd(40), JSON.stringify(results[key].summary));
    }
}

// The browser profiles hold session cookies: a private directory, removed on the way out.
const WORK = mkdtempSync(join(tmpdir(), "cadence-startup-bench-"));
const results = {};
try {
    for (const [name, profile] of Object.entries(PROFILES))
        if (selected(args.only, name)) await benchProfile(name, profile, results);
} finally {
    writeFileSync(join(OUT, `${args.label}.json`), JSON.stringify(results));
    for (const server of servers) server.close();
    try {
        await returnSession();
        if (!args.state) rmSync(STATE, { force: true });
    } finally {
        rmSync(WORK, { recursive: true, force: true });
    }
}
