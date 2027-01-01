import type { Config } from "@react-router/dev/config";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { hardenCsp } from "./build-csp";
import { checkFirstLoad, staticClosure } from "./build-first-load";
import { withRouteFiles } from "./build-route-files";

export default {
    ssr: false,
    // React Router loads the mode's .env files before this config, so the desktop build lands beside the web build, not on it.
    buildDirectory: process.env.VITE_RUNTIME_TARGET === "desktop" ? "build-desktop" : "build",
    async buildEnd({ reactRouterConfig, viteConfig }) {
        if (viteConfig.mode === "desktop") return;
        const client = path.join(reactRouterConfig.buildDirectory, "client");
        const assets = (await readdir(path.join(client, "assets"))).filter((name) =>
            /-[\w-]{8,}\.(js|css|woff2|png|ico|svg|webp)$/.test(name),
        );
        const js = new Map<string, string>();
        for (const name of assets.filter((name) => name.endsWith(".js")))
            js.set(name, await readFile(path.join(client, "assets", name), "utf8"));
        const shell = path.join(client, "index.html");
        const built = await readFile(shell, "utf8");
        checkFirstLoad(built, (name) => js.get(name));
        const html = withRouteFiles(built, [...js].find(([name]) => name.startsWith("manifest-"))?.[1] ?? "");
        await writeFile(shell, html);
        const entries = assets.filter((name) => /^(entry\.client|root)-/.test(name));
        const priority = new Set([...entries, ...staticClosure(entries, (name) => js.get(name)).keys()]);
        const ordered = [...priority, ...assets.filter((name) => !priority.has(name))];
        const worker = path.join(client, "sw.js");
        const source = await readFile(worker, "utf8");
        const marker = "/*__PRECACHE__*/ []";
        if (!source.includes(marker)) throw new Error("sw.js is missing the precache marker");
        await writeFile(worker, source.replace(marker, JSON.stringify(ordered.map((name) => `/assets/${name}`))));
        const headersFile = path.join(client, "_headers");
        await writeFile(headersFile, hardenCsp(await readFile(headersFile, "utf8"), html));
    },
} satisfies Config;
