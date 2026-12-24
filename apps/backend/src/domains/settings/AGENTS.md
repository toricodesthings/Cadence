# apps/backend/src/domains/settings — user settings

The `users.settings` document and the person's two pictures. `PATCH` never writes server-owned keys, so a stale client can't clobber them.

## Routes

`settings.service.ts` owns `patchSettings(tx, userId, patch)` (row lock, normalize, `sanitizeBackgroundPatch`, zone pin, no write when nothing changes); `PATCH /settings` and the assistant's `update_settings` both call it. `normalizeSettings`, `migrateLegacySettings`, and `sanitizeBackgroundPatch` live in `@cadence/contracts/settings`.

- **settings** (`/settings`, `/settings/background`): GET + PATCH (deep-merge via `deepPartial`); background = one photo per user in R2 (`USER_ASSETS`): POST upload (WebP-only, metadata stripped), GET own image, DELETE
- **picture** (`/settings/avatar`, public `GET /avatars/:userId/:id`): one Cadence-only picture per user in R2; PUT sets `users.image` and server-owned `settings.profile.picture`, which stops the Mistwood picture sync; DELETE restores Mistwood's picture from userinfo

**Settings:**
- the contract's `userSettingsSchema` types the `users.settings` column; reads return `normalizeSettings` → `SettingsView` (stored over defaults).
- `settings.appearance.backgroundImage` is server-owned: `sanitizeBackgroundPatch` (`@cadence/contracts/settings`) lets a PATCH change only accent/blur/brightness, never the photo's identity or existence.
- Notification fields (`browser`, `taskReminders`, `habitReminders`, `dueDateAlerts`) are required.
- `settings.assistant`: `persona` is the one voice setting (it picks `prompts/assistant/voice/<persona>.md`); `tone` and `verbosity` stay for back-compat but never reach the prompt; the rest (names, emoji, proactiveSuggestions, adaptiveTone) render into the prompt's Environment.
- Free-text fields (names, customInstructions) are sanitized and fenced (see `../ai/AGENTS.md`); never trust them raw in a prompt.
