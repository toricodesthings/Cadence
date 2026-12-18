# Cadence Landing — Agent Instructions

The introduction site on the root domain (`cadenceapp.cloud`). React Router v8 **framework mode, prerendered** to static files and served by Cloudflare Workers Static Assets (no Worker runs), the opposite of the dashboard SPA (`apps/frontend`) on purpose: the first paint is complete HTML. It links into the app (`dashboard.cadenceapp.cloud`) and never calls the API.

- Area skills (in root `.agents/skills/`): `ai-seo`, `copy-editing`, `copywriting`, `programmatic-seo`, `schema`, `seo-audit`, `site-architecture`.

## 1. Non-Negotiables

- Every route is prerendered at build time (`ssr: false` + `prerender`), so there is no request to read. No browser-only APIs (`window`, `localStorage`, `matchMedia`) at module scope or during render; they belong in effects. Pages must work before hydration: CTAs and cross-domain navigation are plain `<a>` links (`components/ButtonLink.tsx`).
- Colors, fonts, and motion come from `app/app.css`, which mirrors the brand layer of `apps/frontend/app/app.css` (the design source of truth).
- Change a mirrored token there first, then here in the same change.
- Reference `--accent-*`/`accent-*`, never `--color-lantern` directly; never hardcode a one-off hex in a component.
- Scene colours are `--hero-*` tokens derived by `color-mix()` in `app.css`; scene motion uses the `var(--hero-still, …)` gate and `--hero-dur-scale`, with each base rule as the final pose.
- Keep motion composite-only: never write a custom property on `.hero` per frame (it restyles every SVG node). Pointer parallax writes `translate` on promoted `[data-depth]` layers;
- anything that loops forever is its own box animating only `transform`/`opacity` (an `<svg>` may fade but never move: Chrome composites no transform on an `<svg>` element, so wrap it; an animated SVG child repaints every frame), ends its shorthand with `var(--hero-loop, running)` so it rests while the page is away (`lib/away.ts`),
- and never shares a property with a finished `fill: both` animation on the same element (that keeps it off the compositor);
- no blend modes on anything that moves, and a filter only where it is painted once into a layer that then moves by transform alone (the boughs' blurred halo and heart, a sigil ring's glow).
- No `IntersectionObserver`: in Chrome a live one costs every running transform loop a main-thread frame per vsync; offscreen state comes from `lib/viewport.ts`.
- First paint must style only what shows: the journey's sections are skipped until the reader nears them (`content-visibility: auto`, with `overflow-clip-margin` so the bough still overhangs and a `contain-intrinsic-size` where content sets the height), so keep new below-the-fold scenery inside a section.
- Generated SVG geometry must stay deterministic (`lib/geometry.ts` re-exports `@cadence/geometry`: integer PRNG, no `Math.sin`/`pow`) so prerender and hydration match.
- Static scene SVG goes through `components/StaticSvg.tsx`: it is rendered to a string at build time and never hydrated, and its body is passed only under `import.meta.env.SSR` so the generator code stays out of the client bundle (each scene lives in a `*Scene.tsx` module that only the SSR branch imports).
- Anything JS reads or writes (`[data-depth]`, `.jsec`, `.prelude-branch`, `.bough-crossing`) stays a React element outside the static body, or is the `StaticSvg` element itself.
- Same accessibility floor as the app: visible focus on every interactive element (never `outline-none` without a replacement), hit targets ≥44px, `cursor-pointer` on interactive surfaces, no twilight-muted text below `/90`.
- Canonical URLs and site copy constants live in `app/lib/site.ts`; never inline dashboard, legal, or repo URLs.

## 2. Runtime Shape

- No Worker.
- `pnpm build` prerenders `/`, `/terms`, `/privacy`, `/changelog` and `/404` into `build/client` (all but `/` are flattened to HTML files like "terms.html", so `/terms` answers without a redirect).
- `wrangler.jsonc` serves that folder with `not_found_handling: "404-page"`, so unknown paths get the prerendered 404 page and a 404 status without running code.
- Security headers for every response live in `public/_headers` (`/assets/*` is immutable; the root icons, share image, robots and sitemap cache for a week or a day; HTML revalidates by ETag).
- `vite.config.ts`: Tailwind + React Router (prerender runs in Node), and `__CADENCE_CHANGELOG__` from the root CHANGELOG.md through the app's own parser (`apps/frontend/release-info.ts`). `react-router.config.ts`: `ssr: false`, `prerender`. `package.json` `sideEffects: ["**/*.css"]` lets the client build drop scene modules it never calls.
- `app/root.tsx`: HTML shell, stylesheet + Latin font preloads, error boundary (real errors only), and the one inline head script (`lib/intro.ts`: before first paint it holds the hero intro at its first frame until the page has hydrated and gone idle, lifting itself after 3s if the JS never arrives, and flags a return visit so the hero skips its intro without a hydration snap).
- Routes in `app/routes.ts`; each route owns its SEO via `meta` (`/` also carries the JSON-LD); the speculation rules (prefetch between the landing's own pages) sit in `root.tsx`, and `public/` holds `sitemap.xml` and `robots.txt`.
- `routes/not-found.tsx` is the splat route that renders `components/NotFound.tsx` (a 404 is a page, not an error).
- `wrangler.jsonc` (`cadence-landing`): assets only, `workers_dev: false`; `cadenceapp.cloud` and `www` are attached as custom domains in the Cloudflare dashboard.

- Chapter clips (`app/lib/clip.ts`): Static Assets answer `Range` with a full 200 (which Safari will not play), so each clip is fetched whole a screen ahead into a blob (CSP `media-src blob:`), AV1 only where hardware-decoded, played only while seen.

## 3. Commands

```bash
pnpm dev:landing                                    # http://localhost:8791
pnpm --filter @cadence/landing typecheck | build | preview   # preview builds, then serves build/client with wrangler dev
pnpm deploy:landing
```

Typecheck and build after changes.
