const forbidden = [
    "drizzle-orm",
    "hono",
    "react",
    "@cloudflare/workers-types",
    "@cadence/backend",
    "@cadence/frontend",
];
const layers: [string, string[]][] = [
    ["domain", []],
    ["geometry", ["@cadence"]],
    ["contracts", ["@cadence/domain"]],
    ["nlp", ["@cadence/contracts", "@cadence/domain"]],
    ["search", ["@cadence/domain", "@cadence/contracts", "@cadence/nlp"]],
];

const pure = "Packages are pure: take it as an argument instead.";
const globals = [
    "fetch",
    "XMLHttpRequest",
    "WebSocket",
    "localStorage",
    "sessionStorage",
    "indexedDB",
    "window",
    "document",
    "navigator",
    "process",
];

export default {
    plugins: ["eslint", "typescript", "unicorn", "oxc"],
    jsPlugins: ["../tools/oxlint-cadence.mjs"],
    categories: { correctness: "warn" },
    // Declared so no-restricted-globals can see (and ban) browser and Node globals.
    env: { browser: true, node: true },
    rules: {
        "eslint/complexity": ["error", { max: 10 }],
        "eslint/max-depth": ["error", { max: 3 }],
        "eslint/max-params": ["error", { max: 7 }],
        "eslint/no-console": "error",
        "cadence/no-doc-comment": "error",
        "cadence/shortcut-format": "error",
        "cadence/no-and-export": "warn",
        "cadence/no-pass-through-export": "warn",
        "typescript/ban-ts-comment": "error",
        "typescript/no-floating-promises": "error",
        "typescript/await-thenable": "error",
        "typescript/require-array-sort-compare": "error",
        "typescript/no-misused-promises": "error",
        "typescript/no-base-to-string": "error",
        "typescript/restrict-template-expressions": "error",
        "typescript/no-deprecated": "error",
        "typescript/no-unnecessary-type-assertion": "error",
        "typescript/no-duplicate-type-constituents": "off",
        "eslint/no-restricted-globals": ["error", ...globals.map((name) => ({ name, message: pure }))],
        "eslint/no-restricted-properties": [
            "error",
            { object: "Date", property: "now", message: pure },
            { object: "Math", property: "random", message: pure },
        ],
    },
    overrides: [
        {
            files: ["contracts/src/ai-tools.ts", "search/src/terms.ts"],
            rules: { "cadence/no-pass-through-export": "off" },
        },
        {
            // Overrides replace the rule, so the root two are repeated.
            files: ["geometry/src/**/*.ts"],
            rules: {
                "eslint/no-restricted-properties": [
                    "error",
                    { object: "Date", property: "now", message: pure },
                    ...["random", "sin", "pow"].map((property) => ({ object: "Math", property, message: pure })),
                ],
            },
        },
        ...layers.map(([name, extra]) => ({
            files: [`${name}/src/**/*.{ts,tsx}`],
            rules: {
                "eslint/no-restricted-imports": [
                    "error",
                    {
                        patterns: [
                            {
                                regex: `^(?:${[...forbidden, ...extra].join("|")})(?:/|$)|apps/|platform/`,
                                message: "Not allowed in this package's layer.",
                            },
                            {
                                regex: "(?:^|/)(?:helpers|utils|misc)$",
                                message: "No catch-all modules; name it by what it does.",
                            },
                            {
                                regex: "^@cadence/(?:contracts|domain)$",
                                message: "Import by sub-path, e.g. @cadence/contracts/task.",
                            },
                        ],
                    },
                ],
            },
        })),
    ],
};
