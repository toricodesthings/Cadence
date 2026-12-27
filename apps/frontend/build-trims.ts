import type { Plugin } from "vite";

const CONTRACTS = /[\\/]packages[\\/]contracts[\\/]src[\\/][\w-]+\.ts$/;
const INERT = new Set(["Literal", "ArrowFunctionExpression", "FunctionExpression"]);

// Bundlers keep every top-level call they can't prove pure, so an unused zod schema would ship with all of zod.
export function pureContracts(): Plugin {
    return {
        name: "cadence-pure-contracts",
        apply: "build",
        enforce: "pre",
        transform: {
            filter: { id: CONTRACTS },
            handler(code) {
                const values = this.parse(code, { lang: "ts" }).body.flatMap((node) => {
                    const statement = node.type === "ExportNamedDeclaration" ? node.declaration : node;
                    if (statement?.type !== "VariableDeclaration") return [];
                    return statement.declarations.flatMap(({ init }) => (init && !INERT.has(init.type) ? [init] : []));
                });
                const wrapped = values.reduceRight(
                    (out, { start, end }) =>
                        `${out.slice(0, start)}/* @__PURE__ */ (() => (${out.slice(start, end)}))()${out.slice(end)}`,
                    code,
                );
                return { code: wrapped, map: null };
            },
        },
    };
}

// rrule's text parser is imported by its core and never used here.
export function trimRrule(): Plugin {
    return {
        name: "cadence-trim-rrule",
        apply: "build",
        transform: {
            filter: { id: /[\\/]rrule[\\/]dist[\\/]esm[\\/]nlp[\\/]index\.js$/ },
            handler() {
                const unused = ["fromText", "parseText", "toText", "isFullyConvertible"];
                const stubs = unused.map(
                    (name) => `export const ${name} = () => { throw new Error("rrule text is not bundled"); };`,
                );
                return { code: stubs.join("\n"), map: null };
            },
        },
    };
}
