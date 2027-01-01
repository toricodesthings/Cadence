# apps/frontend — product UI for web and desktop

React Router SPA (`ssr: false`, on purpose) served as Cloudflare Workers static assets and embedded in the desktop app. Reaches the backend only through the typed Hono RPC client. It owns product UI for web and desktop, never data rules, so both behave alike.


## Where to go

- `app/lib/api/AGENTS.md`: offline and API.
- `app/lib/notes/AGENTS.md`: notes.
- `app/lib/app-links/AGENTS.md`: app links.
- `app/components/primitives/AGENTS.md`: primitives.
- `app/components/calendar/AGENTS.md`: calendar.
- `app/components/habits/AGENTS.md`: habits.
- `app/components/settings/AGENTS.md`: settings.
- `app/components/assistant/AGENTS.md`: assistant.
- `app/components/notifications/AGENTS.md`: notifications.

## Data

- Server data uses TanStack Query and `useApiClient()`. No `useEffect` fetching into local state. Only transports sit below the client (WAL replay, `sw.js`, `chat-transport.ts`).
- `unwrapResponse(res)` infers its type from the route; never pass a generic (a mismatch means the route drifted).
- Query keys and `STALE_TIMES` live in `lib/api/query-keys.ts` (no per-hook cache windows). Read one task with `useTask(id)`.
- Mutations are optimistic via `createOptimisticHelpers`, simple ones through `useCacheMutation`. Only the last write refetches (`lib/api/write-gate.ts`: `xCache.invalidate` / `refetchAfterWrites`, rollback behind `isLastWrite`, show row only if `isOnlyWriteTo(id)`).
- Creates pick their id with `clientIdFor(input)` and send it as both `id` and `Idempotency-Key`. Order with fractional indexes (`lib/utils/order-index.ts`), never renumbering a list.
- Shared access: check list/task roles with `useListAccess` / `useTaskAccess` (never `project.access` inline). Task/capture pickers use `useEditableProjects` (confirming unshared → shared via `MoveToSharedConfirm`); routine pickers use `useOwnProjects`. Shared events never show roles (`SharedEventMark`, `EventPeopleLine`, `ShareEventSheet`).
  - Live presence uses `useListPresence`; live socket pushes go through `reconcileTaskInCaches`.

## Code rules

- Platform differences live in `app/platform/` only (no inline desktop checks in domain components).
- Creation uses `shared/Composer` + a `use…Composer` hook. Typed words go through `useNlpParse` during render; writes carrying `nlp.resolved` store as sent.
- Per-device view state uses `useDeviceValue` / `useDeviceFlag` (never settings). Sorts and focus views also sync to URL via `useUrlState` (priority: URL → device → default).
- Register every shortcut once in `lib/constants/shortcuts.ts`.
- Ask for a permission when its feature is used and say what it reads; a refusal leaves other features working.
- Show failures with `toastError(err, "Couldn't …")`. Never log tokens, OAuth URLs, or callback query strings.
- Sign-in delegates to Mistwood (`/api/v1/session/*` on web, PKCE + `/api/v1/session/desktop` on desktop). Cadence edits only username (`settings.profile.name`) and picture (`settings.profile.picture`, preferred by `useMyPicture`); email, sign-in methods, and deletion live in Mistwood. Leave for MCP origin only via the consent hook's URL (`location.assign`).

## Toasts, Undo, confirm

A toast answers "where did it go?":
- No toast when the result is visible in place. Toast failures (`toastError`), items that left the screen (`toastName`, plus `toastUndo` if reversible), and invisible results (email, clipboard, export, update ready).
- If the server cannot reverse an action, `await undoWindow` in `mutationFn` before sending. Confirm only what cannot be undone.

## Design

- Design contract: `design-contract.md` maps tokens, primitives, and vocabulary (no landing routes). Pass `--contract apps/frontend/design-contract.md` when running the tori-review measure script from the repo root.
- `tools/oxlint-cadence.mjs` enforces the `cadence/*` rules. Legacy files sit in `.oxlintrc.json` `"off"` overrides; clean and remove. A hand-written CSS class goes in the no-unknown-classes `allowlist` there.
- **Hierarchy & agency:** one obvious next step; no eyebrows/kickers repeating titles; empty states use `tasks/EmptyState`; each thing is said once. No forced onboarding or required setup. Every essential action works without hover, drag, gesture, or shortcut. Actions keep their name, icon, and outcome across surfaces; closing returns focus to the trigger.
- **One meaning, one Lucide icon:**

| Meaning | Icon | Meaning | Icon |
|---|---|---|---|
| page options | `EllipsisVertical` | Settings | `Settings` |
| details | `SlidersHorizontal` | edit / add / sort | `Pencil` / `Plus` / `ArrowUpDown` |
| complete / task | `CheckCircle2` / `CheckSquare` | thought / note | `MessageSquare` / `StickyNote` |
| list / section / tag | `FolderOpen` / `Columns3` / `Tag` | routine (`Repeat` = repeating task only) | `Flame` |
| event / reminder / time / takes | `CalendarHeart` / `Bell` / `Clock` / `Hourglass` | waiting / focus view / assistant | `UserCheck` / `Zap` / `Sparkles` |
| Today / Tomorrow / later / next week | `Sun` / `Sunrise` / `Moon` / `ArrowRight` | pick a day / trash | `Calendar` / `Trash2` |
| shared / people | `Users` | take a task / make owner | `Hand` / `Crown` |
| cheer / take turns | `HandHeart` / `Repeat2` | | |

- **Motion:** interruptible, never delays input. Springs from `SPRINGS` in `lib/constants/motion.ts` (bounce ≤ 0.15). Menus/popovers/sheets use CSS eases (`--morph-*`, `--sheet-*`), never JS springs. Expand/collapse uses `shared/Reveal`; press uses `press`. Import `m`, never `motion`: `MotionFeatures` loads the features, layout and drag after the reveal.
- **Tokens & surfaces:** tokens live in `app.css` only (no one-off hex or `white`/`black` utilities; use accent tokens; text on accent fill is `text-[var(--primary-foreground)]`). Tints are `wash` (flips with the theme), dimming is `scrim`, ink over photos is `on-photo`. Every surface must work across all `data-theme`, `data-accent`, `data-theme-preset`, `data-bg-mode`/`data-bg-image`, `data-density`, and `data-motion` combinations.
  - Ladder: ground → `capture-surface` → `surface-shell` → `surface-card` → `surface-item` → `surface-row` → `surface-control` → floating (`surface-dialog`, `surface-floating`, `.glass-surface`).
  - Row states set `--row-tint` / `--row-wash`; tints come from `panel` / `panel-raised`. Corners are concentric squircles from `app.css` (`--corner-shape`); pills stay `rounded-full`.
  - Inside overlays use named radii (`rounded-xl`, `rounded-[var(--radius-dialog)]`) or `rounded-[calc(Npx*var(--squircle-fit,1))]`; a bare `rounded-[Npx]` misses the 0.855× fit.
- **Shell & compact:** drafts and place survive a resize; adapt only via `useShellMode()` (`wide`, `laptop`, `tablet`, `phone`, `isTouch`); no raw breakpoint classes in components; a mouse gets desktop UX at any width.
  - The phone dock is touch-only; a narrow window with a mouse gets the icon rail, which carries the bell (the header drops it), while the orb stays the one add control (the rail drops its +). Touch glass comes from `.glass-button` (or a `.header-glass` wrapper), never from guessing at markup.
  - Compact creation is the bottom-right orb; bottom sheets are touch-only (`isPhone && isTouch`) via `UtilitySheet` over `ResponsiveOverlayPanel` (X left, heading centred, ✓ right, drag via `use-sheet-gesture.ts`). Pickers use `shared/PickerSurface`; headers use `PageHeader` / `PhonePageHeader`.
- **Accessibility:** twilight-muted text ≥ `/90` opacity; visible focus; touch targets ≥ 44×44px (`.hit-area` reaches it without growing the visual); icon-only controls get `aria-label` + `Tip`; tooltips never sole touch explanation; `cursor-pointer` on custom interactive surfaces. Colour, motion or sound never carries meaning alone. Entered text survives failure; distinguish "saved on device" from "synced".

## Startup & Loading

- Startup waits only for `FIRST_SCREEN` data (`use-workspace-startup.ts`). On-demand UI uses `DeferredMount`; visible lazy content uses `StartupSuspense`.
- **First load stays small:** dialogs and menus outside the first screen use `lazyDialog` or `lazyWarm` (`components/shared/lazy-named.ts`), which fetch them when idle after the reveal and take a skeleton. Never statically import zod, a schema module of `@cadence/contracts` (only `constants`, `zone`, `website`, `memory-mode`) or `@cadence/nlp/parse` from code the first screen reaches.
- `build-chunks.ts` groups what every main page shares; a new main page goes in its `PAGES`, which also decides the files `index.html` requests early (`build-route-files.ts`).
- A list a main page opens on wraps its rows in `FirstRows` (`components/shared/`): one screenful until the loading scene has left, then the rest. Counts, selection and drag order use the full list.
- The web build fails if zod reaches the first load or it outgrows the limit in `build-first-load.ts`.
- **Instant page switch + layout skeleton:** every main route and side panel (`EditSidePanel`, `AssistantSidePanel`) opens immediately and loads chunks/data asynchronously. Never block navigation on data (`clientLoader` fetches or `useSuspenseQuery`), and never render blank (`fallback={null}`) or `EmptyState` while loading. Primary `<Link>`s use `prefetch="intent"`.
  - Render matching `Skeleton` layouts (`components/primitives/Skeleton.tsx`) to prevent layout shift.
  - **Every dialog, sheet, menu and popover opens on the click**, never after its chunk and never with "Loading…" text: either its frame is eager and only the contents are lazy (`SettingsDialog`, `FocusViewBar`), or its skeleton is the same dialog and hands focus and opening motion to the real one (`QuickAddSkeleton`, via `StandInContext`). Give the skeleton the size of what replaces it.

## Browser E2E

- Drive the app with Playwright MCP rather than a script of your own, against the dev Neon branch on `localhost:8788`.
- Sign-in redirects to Mistwood, which the owner runs. Then `browser_close`, run `pnpm e2e:login` (it reads the root `e2e_credentials.md`) and navigate again. If either fails, stop and ask; never read the file or type credentials.
- Profile is pinned by `PLAYWRIGHT_MCP_USER_DATA_DIR` in `.claude/settings.local.json`. After a branch reset, sign up via Mistwood (dev branch) and add the user id to `ADMIN_USER_IDS` in `apps/backend/.dev.vars`.
- `browser_run_code_unsafe` runs `filename` only from inside the repo (`.playwright-mcp/`, git-ignored) and has no `require` or `import()`; return a small JSON summary.
- For a phone, run `filename: tools/browser-phone.js` (touch emulation, fresh build, 5 s timeouts) instead of writing that setup; close leftover dialogs between steps.
- Measure motion on `pnpm preview`, because Vite dev reloads mid-run. Restart it to rebuild, then unregister `sw.js`, which serves the old bundle.
