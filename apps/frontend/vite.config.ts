import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { sharedChunks } from "./build-chunks";
import { pureContracts, trimRrule } from "./build-trims";
import { repoRelease } from "../../tools/release-info";

const release = repoRelease();
const buildId = Date.now().toString(36);

// A vm context cannot redefine `window.location` or register Node module hooks.
const REAL_REALM_TESTS = ["tests/app.test.ts", "tests/routes/auth.test.tsx", "tests/lib/auth/session-prefetch.test.ts"];

export default defineConfig(({ mode }) => ({
    plugins: [
        tailwindcss(),
        pureContracts(),
        trimRrule(),
        sharedChunks(),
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
            optimization: { inlineConst: { mode: "smart", pass: 3 } },
            treeshake: {
                moduleSideEffects: [
                    { test: /[\\/]app[\\/](?!entry)[^?]+\.tsx?$/, sideEffects: false },
                    { test: /[\\/]node_modules[\\/]rrule[\\/]/, sideEffects: false },
                ],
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
        maxWorkers: process.env.CI ? undefined : "50%",
        testTimeout: 15_000,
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
