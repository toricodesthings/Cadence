# Cadence Frontend — Agent Rules

React Router SPA (`ssr: false`, on purpose) served as Cloudflare Workers static assets and embedded in the desktop app. Reaches the backend only through the typed Hono RPC client.

- Shared shapes and rules: `packages/AGENTS.md`.
- Area guides: `app/lib/{api,notes,app-links}/AGENTS.md`, `app/components/{primitives,calendar,habits,settings,assistant,notifications}/AGENTS.md`.
- Area skills (in root `.agents/skills/`): `apple-design`, `vercel-react-best-practices`.

## Data

- Server data uses TanStack Query and `useApiClient()`. No `as any` on the client; no `useEffect` fetching into local state. Only transports sit below the client (WAL replay, `sw.js`, `chat-transport.ts`).
- `unwrapResponse(res)` infers its type from the route; never pass a generic (a mismatch means the route drifted).
- Query keys and `STALE_TIMES` live in `lib/api/query-keys.ts` (no per-hook cache windows). Read one task with `useTask(id)`.
- Mutations are optimistic via `createOptimisticHelpers`. Only the last write in flight refetches (`lib/api/write-gate.ts`: `xCache.invalidate` / `refetchAfterWrites`, rollback behind `isLastWrite`, show row only if `isOnlyWriteTo(id)`).
- Creates pick their id with `clientIdFor(input)` and send it as both `id` and `Idempotency-Key`. Order with fractional indexes (`lib/utils/order-index.ts`), never renumbering a list.
- Shared access: check list/task roles with `useListAccess` / `useTaskAccess` (never `project.access` inline). Task/capture pickers use `useEditableProjects` (confirming unshared → shared via `MoveToSharedConfirm`); routine pickers use `useOwnProjects`. Shared events never show roles (`SharedEventMark`, `EventPeopleLine`, `ShareEventSheet`).
  - Live presence uses `useListPresence`; live socket pushes go through `reconcileTaskInCaches`.

## Code rules

- Platform differences live in `app/platform/` only (no inline desktop checks in domain components).
- Creation uses `shared/Composer` + a `use…Composer` hook. Typed words go through `useNlpParse` during render; writes carrying `nlp.resolved` store as sent.
- Per-device view state uses `useDeviceValue` / `useDeviceFlag` (never settings). Sorts and focus views also sync to URL via `useUrlState` (priority: URL → device → default).
- Register every shortcut once in `lib/constants/shortcuts.ts`.
- UI copy says Routines and Lists (never Habits or Projects); code keeps `habit` / `project`.
- Never show `err.message` (use `toastError(err, "Couldn't …")`). Never log tokens, OAuth URLs, or callback query strings.
- Sign-in delegates to Mistwood (`/api/v1/session/*` on web, PKCE + `/api/v1/session/desktop` on desktop). Cadence edits only username (`settings.profile.name`) and picture (`settings.profile.picture`, preferred by `useMyPicture`); email, sign-in methods, and deletion live in Mistwood. Leave for MCP origin only via the consent hook's URL (`location.assign`).

## Toasts, Undo, confirm

A toast answers "where did it go?":
- No toast when the result is visible in place. Toast failures (`toastError`), items that left the screen (`toastName`, plus `toastUndo` if reversible), and invisible results (email, clipboard, export, update ready).
- If the server cannot reverse an action, `await undoWindow` in `mutationFn` before sending. Confirm only what cannot be undone. Use patched `toast.*` methods, never bare `toast()`.

## Design

- `tools/oxlint-cadence.mjs` enforces `cadence/*` errors: `ui-words`, `no-dom-title` (use `Tip`), `focus-visible` (no bare `outline-none`), `surface-tokens` (no raw white/black/palette/hex classes), `no-z-index` (`.layer-*`). Legacy files sit in `.oxlintrc.json` `"off"` overrides; never add a file there, only clean and remove.
- **Hierarchy & agency:** one obvious next step; no eyebrows/kickers repeating titles; empty states use `tasks/EmptyState`. Every essential action works without hover, drag, gesture, or shortcut. Actions keep their name, icon, and outcome across surfaces; closing returns focus to the trigger.
- **One meaning, one Lucide icon:**

| Meaning | Icon | Meaning | Icon |
|---|---|---|---|
| page options (one per page) | `EllipsisVertical` | Settings | `Settings` |
| details | `SlidersHorizontal` | edit / add / sort | `Pencil` / `Plus` / `ArrowUpDown` |
| complete / task | `CheckCircle2` / `CheckSquare` | thought / note | `MessageSquare` / `StickyNote` |
| list / section / tag | `FolderOpen` / `Columns3` / `Tag` | routine (`Repeat` = repeating task only) | `Flame` |
| event / reminder / time / takes | `CalendarHeart` / `Bell` / `Clock` / `Hourglass` | waiting / focus view / assistant | `UserCheck` / `Zap` / `Sparkles` |
| Today / Tomorrow / later / next week | `Sun` / `Sunrise` / `Moon` / `ArrowRight` | pick a day / trash | `Calendar` / `Trash2` |
| shared / people | `Users` | take a task / make owner | `Hand` / `Crown` |
| cheer / take turns | `HandHeart` / `Repeat2` | | |

- **Motion:** interruptible, never delays input. Springs from `SPRINGS` in `lib/constants/motion.ts` (bounce ≤ 0.15). Menus/popovers/sheets use CSS eases (`--morph-*`, `--sheet-*`), never JS springs. Expand/collapse uses `shared/Reveal`; press uses `press`.
- **Tokens & surfaces:** tokens live in `app.css` only (no one-off hex; use accent tokens, never `--color-lantern`; text on accent fill is `text-[var(--primary-foreground)]`). Every surface must work across all `data-theme`, `data-accent`, `data-theme-preset`, `data-bg-mode`/`data-bg-image`, `data-density`, and `data-motion` combinations.
  - Ladder: ground → `capture-surface` → `surface-shell` → `surface-card` → `surface-item` → `surface-row` → `surface-control` → floating (`surface-dialog`, `surface-floating`, `.glass-surface`).
  - Row states set `--row-tint` / `--row-wash`; tints come from `panel` / `panel-raised`. Corners are concentric squircles from `app.css` (`--corner-shape`); pills stay `rounded-full`.
  - Overlays that pop in (dialogs, sheets, menus, popovers, tooltips, toasts) fake the squircle on purpose: round corners at 0.855× radius, scoped in `app.css`. Never give them a real `corner-shape` back; Chromium rasterizes it as a path and their opening stutters.
  - Inside overlays use named radii (`rounded-xl`, `rounded-[var(--radius-dialog)]`) or `rounded-[calc(Npx*var(--squircle-fit,1))]`; a bare `rounded-[Npx]` misses the 0.855× fit. Z-index via `.layer-*` only. Put standard `backdrop-filter` after its WebKit fallback.
- **Shell & compact:** adapt only via `useShellMode()` (`wide`, `laptop`, `tablet`, `phone`, `isTouch`); no raw breakpoint classes in components; a mouse gets desktop UX at any width.
  - Compact creation is the bottom-right orb; bottom sheets are touch-only (`isPhone && isTouch`) via `UtilitySheet` over `ResponsiveOverlayPanel` (X left, heading centred, ✓ right, drag via `use-sheet-gesture.ts`). Pickers use `shared/PickerSurface`; headers use `PageHeader` / `PhonePageHeader`.
- **Accessibility:** twilight-muted text ≥ `/90` opacity; visible focus; touch targets ≥ 44×44px; icon-only controls get `aria-label` + `Tip` (never `title=""`); tooltips never sole touch explanation; `cursor-pointer` on custom interactive surfaces. Entered text survives failure; distinguish "saved on device" from "synced".

## Startup & Loading

- Startup waits only for `FIRST_SCREEN` data (`use-workspace-startup.ts`). On-demand UI uses `DeferredMount`; visible lazy content uses `StartupSuspense`.
- **Instant page switch + layout skeleton:** every main route and side panel (`EditSidePanel`, `AssistantSidePanel`) opens immediately and loads chunks/data asynchronously. Never block navigation on data (`clientLoader` fetches or `useSuspenseQuery`), and never render blank (`fallback={null}`) or `EmptyState` while loading. Primary `<Link>`s use `prefetch="intent"`.
  - Render matching `Skeleton` layouts (`components/primitives/Skeleton.tsx`) to prevent layout shift.

## Browser E2E

- Drive the browser with Playwright MCP (`mcp__plugin_playwright_playwright__*`), never a CLI or Node script, against the dev Neon branch on `localhost:8788`.
- Start `pnpm dev:backend` and `pnpm dev:frontend` as separate background tasks, because turbo's `pnpm dev` stops both when one exits. Navigate once both logs say ready; 8788 answers before 8787.
- Sign-in redirects to Mistwood, which the owner runs. If redirected: `browser_close`, `pnpm e2e:login` (it reads the root `e2e_credentials.md`), navigate again. If the redirect or script fails, stop and ask the owner; never read the file or type credentials.
- Profile is pinned by `PLAYWRIGHT_MCP_USER_DATA_DIR` in `.claude/settings.local.json`. After a branch reset, sign up via Mistwood (dev branch) and add the user id to `ADMIN_USER_IDS` in `apps/backend/.dev.vars`.
- Stop servers by background task id, because `pkill` misses wrangler's `workerd` children, which keep the port. Give `curl` a `--max-time`; a wedged Worker hangs it.
- `browser_run_code_unsafe` runs `filename` only from inside the repo (`.playwright-mcp/`, git-ignored) and has no `require` or `import()`; return a small JSON summary.
- Pass `{ timeout: 5000 }` to locator actions and close leftover dialogs between steps, or the next click waits 30s.
- Measure motion on `preview:dev` (production build), because Vite dev reloads mid-run. Stop it before a rebuild, which 404s it, then unregister `sw.js`, which serves the old bundle.

## Checklist

- Run `modern-web-guidance` before writing HTML, CSS, or client JS. Verify keyboard/touch access, focus restoration, empty/pending/offline/error states, Undo/recovery, and all theme/density/background modes.
