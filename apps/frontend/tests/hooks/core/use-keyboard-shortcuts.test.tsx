import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useKeyboardShortcuts } from "../../../app/hooks/core/use-keyboard-shortcuts";
import { SETTINGS_DEFAULTS } from "../../../app/types/settings";

const mocks = vi.hoisted(() => ({ calls: [] as string[], settings: {} as Record<string, unknown> }));

vi.mock("react-router", () => ({ useNavigate: () => (to: string) => mocks.calls.push(`navigate ${to}`) }));
vi.mock("../../../app/hooks/core/use-settings", () => ({ useSettings: () => ({ data: mocks.settings }) }));
vi.mock("../../../app/lib/api/track-event", () => ({
    trackUsageEvent: (_: string, meta: { outcome: string }) => mocks.calls.push(`track ${meta.outcome}`),
}));

const NAMES = [
    "onCommandPalette",
    "onQuickAdd",
    "onFocusSearch",
    "onToggleView",
    "onCompleteTask",
    "onArchiveTask",
    "onLayoutScaleIncrease",
    "onLayoutScaleDecrease",
    "onLayoutScaleReset",
    "onNextSection",
    "onPrevSection",
    "onNextStep",
    "onPrevStep",
    "onExitResume",
    "onShortcutReference",
] as const;

const handlers = Object.fromEntries(NAMES.map((name) => [name, () => mocks.calls.push(name)]));

function press(init: KeyboardEventInit, target: Element = document.body) {
    const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    if (event.defaultPrevented) mocks.calls.push(`${JSON.stringify(init)} handled`);
}

const KEYS: KeyboardEventInit[] = [
    ...["+", "=", "-", "0"].flatMap((key) => [{ key, ctrlKey: true }, { key, metaKey: true, altKey: true }, { key }]),
    ...["?", "j", "J", "k", "n", "N", "b", "ArrowRight", "ArrowLeft", "Escape", "x"].map((key) => ({ key })),
    { key: "g", shiftKey: true },
    { key: "j", isComposing: true },
    ...["t", "s", "i", "h", "u", "w", "z"].flatMap((key) => [{ key: "g" }, { key }]),
    { key: "g" },
    { key: "t", ctrlKey: true },
    { key: "t" },
    ...Object.values(SETTINGS_DEFAULTS.shortcuts.bindings).map((binding) => {
        const parts = binding.split("+");
        return {
            key: parts.at(-1),
            ctrlKey: parts.includes("mod"),
            altKey: parts.includes("alt"),
            shiftKey: parts.includes("shift"),
        };
    }),
];

function run(options: Parameters<typeof useKeyboardShortcuts>[0]) {
    mocks.calls.length = 0;
    const { unmount } = renderHook(() => useKeyboardShortcuts(options));
    KEYS.forEach((init) => press(init));
    const input = document.body.appendChild(document.createElement("input"));
    KEYS.forEach((init) => press(init, input));
    input.remove();
    unmount();
    return mocks.calls.join("\n");
}

describe("useKeyboardShortcuts", () => {
    beforeEach(() => {
        mocks.settings = {};
    });

    it("routes every key to the same action", () => {
        expect(run(handlers)).toMatchInlineSnapshot(`
          "onLayoutScaleIncrease
          {"key":"+","ctrlKey":true} handled
          onLayoutScaleIncrease
          {"key":"=","ctrlKey":true} handled
          onLayoutScaleDecrease
          {"key":"-","ctrlKey":true} handled
          onLayoutScaleReset
          {"key":"0","ctrlKey":true} handled
          onShortcutReference
          {"key":"?"} handled
          onNextSection
          {"key":"j"} handled
          onNextSection
          {"key":"J"} handled
          onPrevSection
          {"key":"k"} handled
          onNextStep
          {"key":"n"} handled
          onNextStep
          {"key":"N"} handled
          onPrevStep
          {"key":"b"} handled
          onNextStep
          {"key":"ArrowRight"} handled
          onPrevStep
          {"key":"ArrowLeft"} handled
          onExitResume
          {"key":"Escape"} handled
          {"key":"g"} handled
          track go_t
          navigate /today
          {"key":"t"} handled
          {"key":"g"} handled
          track go_s
          navigate /schedule
          {"key":"s"} handled
          {"key":"g"} handled
          track go_i
          navigate /
          {"key":"i"} handled
          {"key":"g"} handled
          track go_h
          navigate /routines
          {"key":"h"} handled
          {"key":"g"} handled
          track go_u
          navigate /upcoming
          {"key":"u"} handled
          {"key":"g"} handled
          track go_w
          navigate /weekly-review
          {"key":"w"} handled
          {"key":"g"} handled
          {"key":"g"} handled
          onQuickAdd
          {"key":"t"} handled
          track command_palette
          onCommandPalette
          {"key":"k","ctrlKey":true,"altKey":false,"shiftKey":false} handled
          onQuickAdd
          {"key":"t","ctrlKey":false,"altKey":false,"shiftKey":false} handled
          onFocusSearch
          {"key":"/","ctrlKey":false,"altKey":false,"shiftKey":false} handled
          onToggleView
          {"key":"v","ctrlKey":false,"altKey":false,"shiftKey":false} handled
          onCompleteTask
          {"key":"c","ctrlKey":false,"altKey":false,"shiftKey":false} handled
          onArchiveTask
          {"key":"e","ctrlKey":false,"altKey":false,"shiftKey":false} handled
          onLayoutScaleIncrease
          {"key":"+","ctrlKey":true} handled
          onLayoutScaleIncrease
          {"key":"=","ctrlKey":true} handled
          onLayoutScaleDecrease
          {"key":"-","ctrlKey":true} handled
          onLayoutScaleReset
          {"key":"0","ctrlKey":true} handled
          track command_palette
          onCommandPalette
          {"key":"k","ctrlKey":true,"altKey":false,"shiftKey":false} handled"
        `);
    });

    it("leaves unhandled keys alone without handlers", () => {
        expect(run({})).toMatchInlineSnapshot(`
          "{"key":"+","ctrlKey":true} handled
          {"key":"=","ctrlKey":true} handled
          {"key":"-","ctrlKey":true} handled
          {"key":"0","ctrlKey":true} handled
          {"key":"g"} handled
          track go_t
          navigate /today
          {"key":"t"} handled
          {"key":"g"} handled
          track go_s
          navigate /schedule
          {"key":"s"} handled
          {"key":"g"} handled
          track go_i
          navigate /
          {"key":"i"} handled
          {"key":"g"} handled
          track go_h
          navigate /routines
          {"key":"h"} handled
          {"key":"g"} handled
          track go_u
          navigate /upcoming
          {"key":"u"} handled
          {"key":"g"} handled
          track go_w
          navigate /weekly-review
          {"key":"w"} handled
          {"key":"g"} handled
          {"key":"g"} handled
          track command_palette
          {"key":"k","ctrlKey":true,"altKey":false,"shiftKey":false} handled
          {"key":"+","ctrlKey":true} handled
          {"key":"=","ctrlKey":true} handled
          {"key":"-","ctrlKey":true} handled
          {"key":"0","ctrlKey":true} handled
          track command_palette
          {"key":"k","ctrlKey":true,"altKey":false,"shiftKey":false} handled"
        `);
    });

    it("keeps only layout scaling when shortcuts are off", () => {
        mocks.settings = { shortcuts: { enabled: false } };
        expect(run(handlers)).toMatchInlineSnapshot(`
          "onLayoutScaleIncrease
          {"key":"+","ctrlKey":true} handled
          onLayoutScaleIncrease
          {"key":"=","ctrlKey":true} handled
          onLayoutScaleDecrease
          {"key":"-","ctrlKey":true} handled
          onLayoutScaleReset
          {"key":"0","ctrlKey":true} handled
          onLayoutScaleIncrease
          {"key":"+","ctrlKey":true} handled
          onLayoutScaleIncrease
          {"key":"=","ctrlKey":true} handled
          onLayoutScaleDecrease
          {"key":"-","ctrlKey":true} handled
          onLayoutScaleReset
          {"key":"0","ctrlKey":true} handled"
        `);
    });
});
