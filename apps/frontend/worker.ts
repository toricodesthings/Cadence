const API_PREFIX = "/api/v1/";

export default {
    async fetch(request: Request, env: Env): Promise<Response> {
        const url = new URL(request.url);
        if (url.pathname.startsWith("/assets/")) {
            return new Response("Asset not found", { status: 404, headers: { "Cache-Control": "no-store" } });
        }

        if (url.pathname.startsWith(API_PREFIX)) return env.BACKEND.fetch(request);

        return env.ASSETS.fetch(request);
    },
} satisfies ExportedHandler<Env>;
