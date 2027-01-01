import { runInNewContext } from "node:vm";
import { afterEach, expect, it } from "vitest";
import { ROUTE_PRELOAD_SCRIPT } from "../app/lib/route-preload";
import { withRouteFiles } from "../build-route-files";

const PATHS = { home: undefined, today: "today", schedule: "schedule", upcoming: "upcoming", routines: "routines" };
const route = (name: string, path?: string) => [
    `routes/${name}`,
    { path, module: `/assets/${name}-1.js`, imports: ["/assets/entry-1.js", `/assets/${name}-rows-1.js`] },
];
const routes = Object.fromEntries([
    ...Object.entries(PATHS).map(([name, path]) => route(name, path)),
    route("project", "project/:projectId"),
]);
const manifest = `window.__reactRouterManifest=${JSON.stringify({ routes })};`;
const shell = `<link href="/assets/entry-1.js"><script>${ROUTE_PRELOAD_SCRIPT}</script>`;

const preloadsAt = (path: string) => {
    window.history.replaceState(null, "", path);
    runInNewContext(withRouteFiles(shell, manifest).split(/<\/?script>/)[1], { document, location });
    return [...document.head.querySelectorAll("link[rel=modulepreload]")].map((link) => link.getAttribute("href"));
};

afterEach(() => {
    document.head.innerHTML = "";
    window.history.replaceState(null, "", "/");
});

it.each([
    ["/", "home"],
    ["/today", "today"],
    ["/project/abc", "project"],
])("%s asks early for its own files, minus those the page already names", (path, name) => {
    expect(preloadsAt(path)).toEqual([`/assets/${name}-1.js`, `/assets/${name}-rows-1.js`]);
});

it.each(["/settings", "/constructor"])("%s adds nothing", (path) => {
    expect(preloadsAt(path)).toEqual([]);
});

it("fails the build when the marker or a main page is missing", () => {
    expect(() => withRouteFiles("<html></html>", manifest)).toThrow("marker");
    expect(() => withRouteFiles(shell, '{"routes":{}}')).toThrow("home");
});
