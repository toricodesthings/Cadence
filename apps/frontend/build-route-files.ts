import { PAGES } from "./build-chunks";
import { ROUTE_FILES_MARKER } from "./app/lib/route-preload";

type RouteManifest = { routes: Record<string, { path?: string; module: string; imports: string[] } | undefined> };

export function withRouteFiles(html: string, manifestScript: string): string {
    if (!html.includes(ROUTE_FILES_MARKER)) throw new Error("index.html is missing the route files marker");
    const manifest: RouteManifest = JSON.parse(
        manifestScript.slice(manifestScript.indexOf("{"), manifestScript.lastIndexOf("}") + 1),
    );
    const files = PAGES.map((page) => {
        const route = manifest.routes[`routes/${page}`];
        if (!route) throw new Error(`The route manifest has no ${page} page`);
        const needed = [route.module, ...route.imports].filter((file) => !html.includes(file));
        return [route.path?.split("/")[0] ?? "", needed];
    });
    return html.replace(ROUTE_FILES_MARKER, () => JSON.stringify(Object.fromEntries(files)));
}
