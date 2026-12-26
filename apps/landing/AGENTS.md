# apps/landing — the introduction site

The introduction site on the root domain (`cadenceapp.cloud`). React Router v8 **framework mode, prerendered** to static files and served by Cloudflare Workers Static Assets (no Worker runs), the opposite of the dashboard SPA (`apps/frontend`) on purpose: the first paint is complete HTML. It links into the app (`dashboard.cadenceapp.cloud`) and never calls the API.


## 1. Non-Negotiables

- Every route is prerendered at build time (`ssr: false` + `prerender`), so there is no request to read. No browser-only APIs (`window`, `localStorage`, `matchMedia`) at module scope or during render; they belong in effects. Pages must work before hydration: CTAs and cross-domain navigation are plain `<a>` links (`components/ButtonLink.tsx`).
- Design contract: `design-contract.md` maps tokens and marks `/` and the landing page's own files under `landing` (leaving `/terms`, `/privacy`, and `/changelog` on app rules). Pass `--contract apps/landing/design-contract.md` when running the tori-review measure script from the repo root.
- Colors, fonts, and motion come from `app/app.css`, which mirrors the brand layer of `apps/frontend/app/app.css` (the design source of truth).
  - Change a mirrored token there first, then here in the same change.
- Reference `--accent-*`/`accent-*`, never `--color-lantern` directly; never hardcode a one-off hex in a component.
- Scene colours are `--hero-*` tokens derived by `color-mix()` in `app.css`; scene motion uses the `var(--hero-still, …)` gate and `--hero-dur-scale`, with each base rule as the final pose.
- Keep motion composite-only: never write a custom property on `.hero` per frame (it restyles every SVG node). Pointer parallax writes `translate` on promoted `[data-depth]` layers;
  - anything that loops forever is its own box animating only `transform`/`opacity` (an `<svg>` may fade but never move: Chrome composites no transform on an `<svg>` element, so wrap it; an animated SVG child repaints every frame), ends its shorthand with `var(--hero-loop, running)` so it rests while the page is away (`lib/away.ts`),
  - and never shares a property with a finished `fill: both` animation on the same element (that keeps it off the compositor);
  - no blend modes on anything that moves, and a filter only where it is painted once into a layer that then moves by transform alone (the boughs' blurred halo and heart, a sigil ring's glow).
- The opening has two clocks (`lib/intro.ts`): the logo draw and the boughs run from first paint, and everything else waits paused under `data-hero-hold`, with delays counted from its release.
  - `hero/logo.css` mirrors the app's `loading-scene.css` stroke timing; keep its `.lg-part` and `[id$=]` selectors unscoped, because the strokes are `<use>` copies that ancestor selectors cannot reach.
  - `hero/light.css` lights the scene and never fades objects in: all scenery is in the first frame under `.hero-night` and `.land-night`, still layers that clear nearest the moon first, and lamps strike above them. Every light is its own small layer animating only opacity or transform; repainting a gradient or a shared `<svg>` per frame more than halved the frame rate.
- Offscreen state comes from `lib/viewport.ts`, never `IntersectionObserver` (in Chrome a live one costs every transform loop a main-thread frame per vsync).
- First paint must style only what shows: the journey's sections are skipped until the reader nears them (`content-visibility: auto`, with `overflow-clip-margin` so the bough still overhangs and a `contain-intrinsic-size` where content sets the height), so keep new below-the-fold scenery inside a section.
- Generated SVG geometry must stay deterministic (`lib/geometry.ts` re-exports `@cadence/geometry`: integer PRNG) so prerender and hydration match.
- Static scene SVG goes through `components/StaticSvg.tsx`: it is rendered to a string at build time and never hydrated, and its body is passed only under `import.meta.env.SSR` so the generator code stays out of the client bundle (each scene lives in a `*Scene.tsx` module that only the SSR branch imports).
- Anything JS reads or writes (`[data-depth]`, `.jsec`, `.bough-crossing`) stays a React element outside the static body, or is the `StaticSvg` element itself.
- Same accessibility floor as the app: visible focus on every interactive element (never `outline-none` without a replacement), hit targets ≥44px, `cursor-pointer` on interactive surfaces, no twilight-muted text below `/90`.
- Canonical URLs and site copy constants live in `app/lib/site.ts`; never inline dashboard, legal, or repo URLs.

## 2. Runtime Shape

- No Worker: `pnpm build` prerenders into `build/client`, and unknown paths get the prerendered 404 page.
- Security headers for every response live in `public/_headers`.
- Chapter clips (`app/lib/clip.ts`): Static Assets answer `Range` with a full 200 (which Safari will not play), so each clip is fetched whole a screen ahead into a blob (CSP `media-src blob:`), AV1 only where hardware-decoded, played only while seen.

## 3. Commands

Dev server: `pnpm dev:landing` (8791).
