# Design contract

## Files
tokens: app/app.css, app/components/shared/loading/loading-tokens.css, app/lib/themes/accent-palettes.ts, app/lib/themes/theme-presets.ts, app/lib/themes/gradient-presets.ts, app/lib/constants/colors.ts, app/lib/utils/color-resolver.ts
primitives: app/components/primitives
icons: lucide
theme-attribute: data-theme=daylight|twilight

## Tokens
ground.void: --color-twilight-void
ground.deep: --color-twilight-deep
ground.base: --color-twilight-base
ink.primary: --color-twilight-text
ink.soft: --color-twilight-text-soft
ink.muted: --color-twilight-text-muted
accent.primary: --accent-primary
accent.ink: --accent-primary
accent.soft: --accent-primary-soft
accent.on: --primary-foreground
feedback.error: --color-feedback-error
feedback.ok: --color-feedback-success
glass.fill: --glass-surface-tint
glass.rim: --color-twilight-border

## Colours
accent: --accent-primary
supporting.secondary: --accent-secondary | moonlit cool accent for secondary highlights and nav balance
supporting.tertiary: --accent-tertiary | warm dusk horizon tint
supporting.caution: --color-caution | warning state indicator
supporting.personal: --color-personal | personal event and tag accent
supporting.priority-low: --color-priority-low | low task priority indicator
supporting.priority-medium: --color-priority-medium | medium task priority indicator
supporting.priority-high: --color-priority-high | high task priority indicator
supporting.priority-urgent: --color-priority-urgent | urgent task priority indicator
world: --sky-warm, --sky-calm, --sky, --sky-glow-core, --sky-glow-mid, --loading-sky-zenith, --loading-sky-deep, --loading-sky-mid, --loading-sky-horizon, --loading-sky-glow, --loading-sky-plum, --loading-haze-far, --loading-mist, --loading-mist-warm, --loading-rim, --loading-key, --loading-mountain-far, --loading-mountain-mid, --loading-mountain-near, --loading-water-top, --loading-water-mid, --loading-water-deep, --loading-foliage-lit, --loading-foliage-shade, --loading-flame-core, --loading-flame-mid, --loading-flame-edge, --loading-flame-deep

## Type
fonts: --font-display, --font-sans

## Shape
radius: --radius-dialog, --radius, --radius-xs, --radius-sm, --radius-md, --radius-lg, --radius-xl, --radius-2xl, --radius-3xl, --radius-4xl
corner: --corner-shape

## Motion
durations: --duration-fast, --duration-normal, --duration-smooth, --duration-expressive
easings: --ease-out-expo, --ease-out-quart, --ease-in-out-quart, --ease-sheet
springs: --spring-snap, --spring-glide

## Primitives
ActivityBadge: app/components/primitives/ActivityBadge.tsx
AlertDialog: app/components/primitives/AlertDialog.tsx
Button: app/components/primitives/Button.tsx
ContextMenu: app/components/primitives/ContextMenu.tsx
Dialog: app/components/primitives/Dialog.tsx
Drawer: app/components/primitives/Drawer.tsx
DropdownMenu: app/components/primitives/DropdownMenu.tsx
FullPanel: app/components/primitives/FullPanel.tsx
Input: app/components/primitives/Input.tsx
Popover: app/components/primitives/Popover.tsx
ScrollArea: app/components/primitives/ScrollArea.tsx
SearchField: app/components/primitives/SearchField.tsx
SearchSelect: app/components/primitives/SearchSelect.tsx
SegmentedControl: app/components/primitives/SegmentedControl.tsx
Select: app/components/primitives/Select.tsx
Skeleton: app/components/primitives/Skeleton.tsx
Switch: app/components/primitives/Switch.tsx
TimePicker: app/components/primitives/TimePicker.tsx
Tip: app/components/primitives/Tooltip.tsx
Tooltip: app/components/primitives/Tooltip.tsx

## Vocabulary
folder: List
category: List
board: List
habit: Routine
inbox: Capture
login: sign in

## Deviations
