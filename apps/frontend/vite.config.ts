import { readFileSync } from "node:fs";
import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { parseReleaseInfo } from "@cadence/domain/changelog";

const repoRoot = new URL("../../", import.meta.url);
const release = parseReleaseInfo(
    readFileSync(new URL("package.json", repoRoot), "utf8"),
    readFileSync(new URL("CHANGELOG.md", repoRoot), "utf8"),
);
const buildId = Date.now().toString(36);

// A vm context cannot redefine `window.location` or register Node module hooks.
const REAL_REALM_TESTS = ["tests/app.test.ts", "tests/routes/auth.test.tsx", "tests/lib/auth/session-prefetch.test.ts"];

const vendor = (names: string) =>
    new RegExp(String.raw`node_modules[\\/](?:\.pnpm[\\/][^\\/]+[\\/]node_modules[\\/])?(?:${names})[\\/]`);

export default defineConfig(({ mode }) => ({
    plugins: [
        tailwindcss(),
        ...(mode === "test" ? [] : [reactRouter()]),
        {
            name: "cadence-build-id",
            apply: "build",
            generateBundle() {
                this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ buildId }) });
            },
        },
    ],
    define: {
        __CADENCE_PUBLIC_VERSION__: JSON.stringify(release.version),
        __CADENCE_VERSION__: JSON.stringify(release.semver),
        __CADENCE_CHANGELOG__: JSON.stringify(release.changelog),
        __CADENCE_BUILD_ID__: JSON.stringify(buildId),
    },
    resolve: {
        tsconfigPaths: true,
    },
    ssr: { noExternal: ["rrule"] },
    optimizeDeps: {
        include: [
            "emoji-mart",
            "@emoji-mart/react",
            "ai",
            "@ai-sdk/react",
            "framer-motion",
            "react-markdown",
            "remark-gfm",
            "lucide-react",
            "sonner",
            "zustand",
        ],
    },
    build: {
        rolldownOptions: {
            output: {
                codeSplitting: {
                    groups: [
                        {
                            name: "vendor-react",
                            test: vendor("react|react-dom|react-router|scheduler|cookie|set-cookie-parser"),
                        },
                        { name: "vendor-query", test: vendor("@tanstack") },
                        { name: "vendor-motion", test: vendor("framer-motion|motion-dom|motion-utils") },
                    ],
                },
            },
        },
    },
    server: {
        warmup: {
            clientFiles: ["./app/entry.client.tsx", "./app/root.tsx", "./app/routes/**/*.tsx"],
        },
    },
    test: {
        environment: "jsdom",
        globals: false,
        setupFiles: ["./tests/setup.ts"],
        // CI runners have few cores, so they keep the default.
        maxWorkers: process.env.CI ? undefined : "50%",
        testTimeout: 15_000,
        // vmThreads builds jsdom once per worker and still gives each file its own window.
        projects: [
            {
                extends: true,
                test: {
                    name: "vm",
                    pool: "vmThreads",
                    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
                    exclude: REAL_REALM_TESTS,
                },
            },
            { extends: true, test: { name: "forks", include: REAL_REALM_TESTS } },
        ],
    },
}));
