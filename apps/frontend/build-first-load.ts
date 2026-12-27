import { gzipSync } from "node:zlib";

const LIMIT_BYTES = 295_000;
const ZOD = /ZodError|\$ZodAsyncError/;
const STATIC_IMPORT = /(?:from\s*|import\s*)["']\.\/([^"']+\.js)["']/g;

// The files the roots cannot run without: themselves and everything they import statically.
export function staticClosure(roots: string[], read: (name: string) => string | undefined): Map<string, string> {
    const found = new Map<string, string>();
    const queue = [...roots];
    for (let name = queue.pop(); name; name = queue.pop()) {
        const source = found.has(name) ? undefined : read(name);
        if (source === undefined) continue;
        found.set(name, source);
        for (const [, next] of source.matchAll(STATIC_IMPORT)) queue.push(next);
    }
    return found;
}

export function checkFirstLoad(html: string, read: (name: string) => string | undefined, limit = LIMIT_BYTES): number {
    const roots = [...html.matchAll(/\/assets\/([\w.~-]+\.js)/g)].map(([, name]) => name);
    const files = staticClosure(roots, read);
    if (!files.size) throw new Error("index.html names no scripts, so the first load was not checked");
    let total = 0;
    for (const [name, source] of files) {
        if (ZOD.test(source)) throw new Error(`zod is back in the first load, through ${name}`);
        total += gzipSync(source).length;
    }
    if (total > limit) throw new Error(`The first load is ${total} gzipped bytes, over its limit of ${limit}`);
    return total;
}
