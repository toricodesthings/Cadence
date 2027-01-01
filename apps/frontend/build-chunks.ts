import type { Plugin, Rollup } from "vite";

// The pages in the main navigation; what all of them share is fetched as one file.
export const PAGES = ["home", "today", "schedule", "upcoming", "routines", "project"];
// Reached by an import the build drops as unused, so grouping them would put them back in the first load.
const DROPPED =
    /[\\/]node_modules[\\/]zod[\\/]|[\\/]contracts[\\/]src[\\/](?!constants|zone|website|memory-mode)|[\\/]LoadingBackdrop\.tsx/;

type Wanted = ReadonlySet<string> | "all";
type Link = { from: string; names: Wanted; exports: Map<string, string> | "star" };
type Shape = { links: Link[]; barrel: boolean };
type Statement = ReturnType<Rollup.PluginContext["parse"]>["body"][number];
type Import = Extract<Statement, { type: "ImportDeclaration" }>;
type Reexport = Extract<Statement, { type: "ExportNamedDeclaration" }>;
type Name = { type: string; name?: string; value?: unknown };

const nameOf = (node: Name) => node.name ?? String(node.value);

function importedName(specifier: Import["specifiers"][number]) {
    if (specifier.type === "ImportNamespaceSpecifier") return "*";
    return specifier.type === "ImportDefaultSpecifier" ? "default" : nameOf(specifier.imported);
}

function importLink(node: Import, locals: Map<string, { exports: Map<string, string>; name: string }>): Link {
    const exports = new Map<string, string>();
    const names = new Set(node.specifiers.map(importedName));
    for (const specifier of node.specifiers)
        locals.set(specifier.local.name, { exports, name: importedName(specifier) });
    return { from: node.source.value, names: names.has("*") ? "all" : names, exports };
}

function reexportLink(node: Reexport): Link | null {
    if (!node.source) return null;
    const exports = new Map(node.specifiers.map((s) => [nameOf(s.exported), nameOf(s.local)]));
    return { from: node.source.value, names: new Set(exports.values()), exports };
}

// `barrel` says that the module only passes on what it imports, so an importer needs just the names it asked for.
function shapeOf(body: Statement[]): Shape {
    const links: Link[] = [];
    const locals = new Map<string, { exports: Map<string, string>; name: string }>();
    const passesOn = (node: Reexport) =>
        !node.declaration &&
        node.specifiers.every((s) =>
            locals.get(nameOf(s.local))?.exports.set(nameOf(s.exported), locals.get(nameOf(s.local))!.name),
        );
    let barrel = true;
    for (const node of body) {
        if (node.type === "ImportDeclaration") links.push(importLink(node, locals));
        else if (node.type === "ExportAllDeclaration")
            links.push({
                from: node.source.value,
                names: "all",
                exports: node.exported ? new Map([[nameOf(node.exported), "*"]]) : "star",
            });
        else if (node.type === "ExportNamedDeclaration") {
            const link = reexportLink(node);
            if (link) links.push(link);
            else barrel = passesOn(node) && barrel;
        } else barrel = barrel && node.type === "ExpressionStatement" && "directive" in node;
    }
    return { links, barrel };
}

function wantedThrough({ names, exports }: Link, wanted: Wanted): Wanted | null {
    if (wanted === "all") return names;
    if (exports === "star") return wanted;
    const inner = [...wanted].flatMap((name) => exports.get(name) ?? []);
    if (!inner.length) return null;
    return inner.includes("*") ? "all" : new Set(inner);
}

const covers = (seen: Wanted | undefined, wanted: Wanted) =>
    seen === "all" || (seen !== undefined && wanted !== "all" && [...wanted].every((name) => seen.has(name)));
const union = (seen: Wanted | undefined, wanted: Wanted): Wanted =>
    wanted === "all" || seen === "all" ? "all" : new Set([...(seen ?? []), ...wanted]);

function graphReader(context: Rollup.PluginContext) {
    const shapes = new Map<string, Promise<Shape>>();
    async function read(id: string): Promise<Shape> {
        const info = context.getModuleInfo(id);
        if (!info?.code || !/\.[cm]?[jt]sx?$/.test(id)) return { links: [], barrel: false };
        const { links, barrel } = shapeOf(context.parse(info.code, { lang: "tsx" }).body);
        // CommonJS modules have no import statements to read.
        if (!links.length)
            return { links: info.importedIds.map((from) => ({ from, names: "all", exports: "star" })), barrel: false };
        const resolved = await Promise.all(
            links.map(async (link) => ({ ...link, from: (await context.resolve(link.from, id))?.id ?? "" })),
        );
        return { links: resolved.filter(({ from }) => context.getModuleInfo(from)), barrel };
    }
    const shape = (id: string) => {
        if (!shapes.has(id)) shapes.set(id, read(id));
        return shapes.get(id)!;
    };
    return async function reach(roots: string[]): Promise<Iterable<string>> {
        const seen = new Map<string, Wanted>();
        const queue = roots.map((id): [string, Wanted] => [id, "all"]);
        for (let next = queue.pop(); next; next = queue.pop()) {
            const [id, asked] = next;
            if (DROPPED.test(id) || covers(seen.get(id), asked)) continue;
            const { links, barrel } = await shape(id);
            const wanted = barrel ? union(seen.get(id), asked) : "all";
            seen.set(id, wanted);
            for (const link of links) {
                const names = wantedThrough(link, wanted);
                if (names) queue.push([link.from, names]);
            }
        }
        return seen.keys();
    };
}

// Left alone, the bundler cuts a page into over a hundred files, most under 1 kB, which compress badly.
export function sharedChunks(): Plugin {
    let shell = new Set<string>();
    let pages = new Set<string>();
    const inShell = (id: string) => shell.has(id.replace("?transform-only", "?url"));
    const groups = [
        { name: "vendor", test: (id: string) => id.includes("node_modules") && inShell(id), priority: 3 },
        { name: "shell", test: inShell, priority: 2 },
        { name: "pages", test: (id: string) => pages.has(id), priority: 1 },
    ].map((group) => ({ ...group, includeDependenciesRecursively: false }));
    return {
        name: "cadence-shared-chunks",
        apply: "build",
        applyToEnvironment: (environment) => environment.name === "client",
        // The bundler can only group a module without its whole dependency tree when entries may export extra names.
        // That also lets it move shared code into a page, which every other user of that code would then download.
        options: (options) => ({
            ...options,
            preserveEntrySignatures: "allow-extension",
            experimental: { ...options.experimental, chunkOptimization: { mergeCommonChunks: false } },
        }),
        outputOptions: (options) => ({ ...options, codeSplitting: { groups } }),
        async buildEnd(error) {
            if (error) return;
            const reach = graphReader(this);
            const ids = [...this.getModuleIds()];
            const at = (file: string) => ids.filter((id) => id.replaceAll("\\", "/").split("?")[0].endsWith(file));
            shell = new Set(await reach([...at("/app/root.tsx"), ...at("/app/entry.client.tsx")]));
            const [first, ...rest] = await Promise.all(
                PAGES.map(async (page) => new Set(await reach(at(`/app/routes/${page}.tsx`)))),
            );
            pages = new Set([...first].filter((id) => !shell.has(id) && rest.every((page) => page.has(id))));
        },
    };
}
