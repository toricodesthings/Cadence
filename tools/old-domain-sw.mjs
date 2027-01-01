// Worker for the one path on the old dashboard host that must not redirect: /sw.js.
// A service worker update that hits a redirect fails, so installed copies would serve the old app forever.
export const KILL_SWITCH = `
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
    event.waitUntil((async () => {
        for (const key of await caches.keys()) await caches.delete(key);
        await self.clients.claim();
        const windows = await self.clients.matchAll({ type: "window" });
        await self.registration.unregister();
        await Promise.all(windows.map((client) => client.navigate(client.url)));
    })());
});
`;

export default {
    fetch: () =>
        new Response(KILL_SWITCH, {
            headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" },
        }),
};
