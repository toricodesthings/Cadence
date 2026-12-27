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
