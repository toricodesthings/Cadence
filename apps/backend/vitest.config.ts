import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export const shared = {
    plugins: [
        {
            name: "md-text",
            transform: (code: string, id: string) =>
                id.endsWith(".md") ? `export default ${JSON.stringify(code)};` : undefined,
        },
    ],
    resolve: {
        alias: {
            "cloudflare:workers": fileURLToPath(new URL("./tests/support/cloudflare-workers.ts", import.meta.url).href),
        },
    },
    test: {
        environment: "node" as const,
        restoreMocks: true,
        server: {
            deps: {
                inline: ["@cloudflare/workers-oauth-provider", "@cloudflare/codemode", "partyserver", "y-partyserver"],
            },
        },
    },
};

// steps.ts needs `instanceof Error` to hold for a DOMException, which is false inside a vm context.
const REAL_REALM_TESTS = ["tests/integration/domains/ai/steps.test.ts"];

const db = {
    ...shared.test,
    globalSetup: ["tests/support/global-setup.ts"],
    testTimeout: 15_000,
    hookTimeout: 30_000,
};

export default defineConfig({
    test: {
        teardownTimeout: 5_000,
        // One worker per physical core: same wall time as one per thread, at about half the memory.
        // CI runners have few cores, so they keep the default.
        maxWorkers: process.env.CI ? undefined : "50%",
        coverage: {
            provider: "v8",
            include: ["src/**/*.ts"],
            exclude: ["src/**/*.d.ts", "src/types/**", "src/db/schema/**", "src/domains/debug/scenarios/**"],
            reporter: ["text-summary", "html", "lcov"],
        },
        projects: [
            {
                ...shared,
                test: {
                    ...shared.test,
                    name: "fast",
                    pool: "vmThreads",
                    include: ["tests/unit/**/*.test.ts", "tests/evals/**/*.test.ts"],
                    testTimeout: 5_000,
                    hookTimeout: 5_000,
                },
            },
            {
                ...shared,
                test: {
                    ...db,
                    name: "db",
                    pool: "vmThreads",
                    include: ["tests/integration/**/*.test.ts", "tests/e2e/**/*.test.ts"],
                    exclude: REAL_REALM_TESTS,
                },
            },
            { ...shared, test: { ...db, name: "db-forks", include: REAL_REALM_TESTS } },
        ],
    },
});
