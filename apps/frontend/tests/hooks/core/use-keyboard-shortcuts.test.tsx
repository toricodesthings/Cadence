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
    mocks.calls.push(`${JSON.stringify(init)} ${event.defaultPrevented}`);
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
          {"key":"+","ctrlKey":true} true
          {"key":"+","metaKey":true,"altKey":true} false
          {"key":"+"} false
          onLayoutScaleIncrease
          {"key":"=","ctrlKey":true} true
          {"key":"=","metaKey":true,"altKey":true} false
          {"key":"="} false
          onLayoutScaleDecrease
          {"key":"-","ctrlKey":true} true
          {"key":"-","metaKey":true,"altKey":true} false
          {"key":"-"} false
          onLayoutScaleReset
          {"key":"0","ctrlKey":true} true
          {"key":"0","metaKey":true,"altKey":true} false
          {"key":"0"} false
          onShortcutReference
          {"key":"?"} true
          onNextSection
          {"key":"j"} true
          onNextSection
          {"key":"J"} true
          onPrevSection
          {"key":"k"} true
          onNextStep
          {"key":"n"} true
          onNextStep
          {"key":"N"} true
          onPrevStep
          {"key":"b"} true
          onNextStep
          {"key":"ArrowRight"} true
          onPrevStep
          {"key":"ArrowLeft"} true
          onExitResume
          {"key":"Escape"} true
          {"key":"x"} false
          {"key":"g","shiftKey":true} false
          {"key":"j","isComposing":true} false
          {"key":"g"} true
          track go_t
          navigate /today
          {"key":"t"} true
          {"key":"g"} true
          track go_s
          navigate /schedule
          {"key":"s"} true
          {"key":"g"} true
          track go_i
          navigate /
          {"key":"i"} true
          {"key":"g"} true
          track go_h
          navigate /routines
          {"key":"h"} true
          {"key":"g"} true
          track go_u
          navigate /upcoming
          {"key":"u"} true
          {"key":"g"} true
          track go_w
          navigate /weekly-review
          {"key":"w"} true
          {"key":"g"} true
          {"key":"z"} false
          {"key":"g"} true
          {"key":"t","ctrlKey":true} false
          onQuickAdd
          {"key":"t"} true
          track command_palette
          onCommandPalette
          {"key":"k","ctrlKey":true,"altKey":false,"shiftKey":false} true
          onQuickAdd
          {"key":"t","ctrlKey":false,"altKey":false,"shiftKey":false} true
          onFocusSearch
          {"key":"/","ctrlKey":false,"altKey":false,"shiftKey":false} true
          onToggleView
          {"key":"v","ctrlKey":false,"altKey":false,"shiftKey":false} true
          onCompleteTask
          {"key":"c","ctrlKey":false,"altKey":false,"shiftKey":false} true
          onArchiveTask
          {"key":"e","ctrlKey":false,"altKey":false,"shiftKey":false} true
          onLayoutScaleIncrease
          {"key":"+","ctrlKey":true} true
          {"key":"+","metaKey":true,"altKey":true} false
          {"key":"+"} false
          onLayoutScaleIncrease
          {"key":"=","ctrlKey":true} true
          {"key":"=","metaKey":true,"altKey":true} false
          {"key":"="} false
          onLayoutScaleDecrease
          {"key":"-","ctrlKey":true} true
          {"key":"-","metaKey":true,"altKey":true} false
          {"key":"-"} false
          onLayoutScaleReset
          {"key":"0","ctrlKey":true} true
          {"key":"0","metaKey":true,"altKey":true} false
          {"key":"0"} false
          {"key":"?"} false
          {"key":"j"} false
          {"key":"J"} false
          {"key":"k"} false
          {"key":"n"} false
          {"key":"N"} false
          {"key":"b"} false
          {"key":"ArrowRight"} false
          {"key":"ArrowLeft"} false
          {"key":"Escape"} false
          {"key":"x"} false
          {"key":"g","shiftKey":true} false
          {"key":"j","isComposing":true} false
          {"key":"g"} false
          {"key":"t"} false
          {"key":"g"} false
          {"key":"s"} false
          {"key":"g"} false
          {"key":"i"} false
          {"key":"g"} false
          {"key":"h"} false
          {"key":"g"} false
          {"key":"u"} false
          {"key":"g"} false
          {"key":"w"} false
          {"key":"g"} false
          {"key":"z"} false
          {"key":"g"} false
          {"key":"t","ctrlKey":true} false
          {"key":"t"} false
          track command_palette
          onCommandPalette
          {"key":"k","ctrlKey":true,"altKey":false,"shiftKey":false} true
          {"key":"t","ctrlKey":false,"altKey":false,"shiftKey":false} false
          {"key":"/","ctrlKey":false,"altKey":false,"shiftKey":false} false
          {"key":"v","ctrlKey":false,"altKey":false,"shiftKey":false} false
          {"key":"c","ctrlKey":false,"altKey":false,"shiftKey":false} false
          {"key":"e","ctrlKey":false,"altKey":false,"shiftKey":false} false"
        `);
    });

    it("leaves unhandled keys alone without handlers", () => {
        expect(run({})).toMatchInlineSnapshot(`
          "{"key":"+","ctrlKey":true} true
          {"key":"+","metaKey":true,"altKey":true} false
          {"key":"+"} false
          {"key":"=","ctrlKey":true} true
          {"key":"=","metaKey":true,"altKey":true} false
          {"key":"="} false
          {"key":"-","ctrlKey":true} true
          {"key":"-","metaKey":true,"altKey":true} false
          {"key":"-"} false
          {"key":"0","ctrlKey":true} true
          {"key":"0","metaKey":true,"altKey":true} false
          {"key":"0"} false
          {"key":"?"} false
          {"key":"j"} false
          {"key":"J"} false
          {"key":"k"} false
          {"key":"n"} false
          {"key":"N"} false
          {"key":"b"} false
          {"key":"ArrowRight"} false
          {"key":"ArrowLeft"} false
          {"key":"Escape"} false
          {"key":"x"} false
          {"key":"g","shiftKey":true} false
          {"key":"j","isComposing":true} false
          {"key":"g"} true
          track go_t
          navigate /today
          {"key":"t"} true
          {"key":"g"} true
          track go_s
          navigate /schedule
          {"key":"s"} true
          {"key":"g"} true
          track go_i
          navigate /
          {"key":"i"} true
          {"key":"g"} true
          track go_h
          navigate /routines
          {"key":"h"} true
          {"key":"g"} true
          track go_u
          navigate /upcoming
          {"key":"u"} true
          {"key":"g"} true
          track go_w
          navigate /weekly-review
          {"key":"w"} true
          {"key":"g"} true
          {"key":"z"} false
          {"key":"g"} true
          {"key":"t","ctrlKey":true} false
          {"key":"t"} false
          track command_palette
          {"key":"k","ctrlKey":true,"altKey":false,"shiftKey":false} true
          {"key":"t","ctrlKey":false,"altKey":false,"shiftKey":false} false
          {"key":"/","ctrlKey":false,"altKey":false,"shiftKey":false} false
          {"key":"v","ctrlKey":false,"altKey":false,"shiftKey":false} false
          {"key":"c","ctrlKey":false,"altKey":false,"shiftKey":false} false
          {"key":"e","ctrlKey":false,"altKey":false,"shiftKey":false} false
          {"key":"+","ctrlKey":true} true
          {"key":"+","metaKey":true,"altKey":true} false
          {"key":"+"} false
          {"key":"=","ctrlKey":true} true
          {"key":"=","metaKey":true,"altKey":true} false
          {"key":"="} false
          {"key":"-","ctrlKey":true} true
          {"key":"-","metaKey":true,"altKey":true} false
          {"key":"-"} false
          {"key":"0","ctrlKey":true} true
          {"key":"0","metaKey":true,"altKey":true} false
          {"key":"0"} false
          {"key":"?"} false
          {"key":"j"} false
          {"key":"J"} false
          {"key":"k"} false
          {"key":"n"} false
          {"key":"N"} false
          {"key":"b"} false
          {"key":"ArrowRight"} false
          {"key":"ArrowLeft"} false
          {"key":"Escape"} false
          {"key":"x"} false
          {"key":"g","shiftKey":true} false
          {"key":"j","isComposing":true} false
          {"key":"g"} false
          {"key":"t"} false
          {"key":"g"} false
          {"key":"s"} false
          {"key":"g"} false
          {"key":"i"} false
          {"key":"g"} false
          {"key":"h"} false
          {"key":"g"} false
          {"key":"u"} false
          {"key":"g"} false
          {"key":"w"} false
          {"key":"g"} false
          {"key":"z"} false
          {"key":"g"} false
          {"key":"t","ctrlKey":true} false
          {"key":"t"} false
          track command_palette
          {"key":"k","ctrlKey":true,"altKey":false,"shiftKey":false} true
          {"key":"t","ctrlKey":false,"altKey":false,"shiftKey":false} false
          {"key":"/","ctrlKey":false,"altKey":false,"shiftKey":false} false
          {"key":"v","ctrlKey":false,"altKey":false,"shiftKey":false} false
          {"key":"c","ctrlKey":false,"altKey":false,"shiftKey":false} false
          {"key":"e","ctrlKey":false,"altKey":false,"shiftKey":false} false"
        `);
    });

    it("keeps only layout scaling when shortcuts are off", () => {
        mocks.settings = { shortcuts: { enabled: false } };
        expect(run(handlers)).toMatchInlineSnapshot(`
          "onLayoutScaleIncrease
          {"key":"+","ctrlKey":true} true
          {"key":"+","metaKey":true,"altKey":true} false
          {"key":"+"} false
          onLayoutScaleIncrease
          {"key":"=","ctrlKey":true} true
          {"key":"=","metaKey":true,"altKey":true} false
          {"key":"="} false
          onLayoutScaleDecrease
          {"key":"-","ctrlKey":true} true
          {"key":"-","metaKey":true,"altKey":true} false
          {"key":"-"} false
          onLayoutScaleReset
          {"key":"0","ctrlKey":true} true
          {"key":"0","metaKey":true,"altKey":true} false
          {"key":"0"} false
          {"key":"?"} false
          {"key":"j"} false
          {"key":"J"} false
          {"key":"k"} false
          {"key":"n"} false
          {"key":"N"} false
          {"key":"b"} false
          {"key":"ArrowRight"} false
          {"key":"ArrowLeft"} false
          {"key":"Escape"} false
          {"key":"x"} false
          {"key":"g","shiftKey":true} false
          {"key":"j","isComposing":true} false
          {"key":"g"} false
          {"key":"t"} false
          {"key":"g"} false
          {"key":"s"} false
          {"key":"g"} false
          {"key":"i"} false
          {"key":"g"} false
          {"key":"h"} false
          {"key":"g"} false
          {"key":"u"} false
          {"key":"g"} false
          {"key":"w"} false
          {"key":"g"} false
          {"key":"z"} false
          {"key":"g"} false
          {"key":"t","ctrlKey":true} false
          {"key":"t"} false
          {"key":"k","ctrlKey":true,"altKey":false,"shiftKey":false} false
          {"key":"t","ctrlKey":false,"altKey":false,"shiftKey":false} false
          {"key":"/","ctrlKey":false,"altKey":false,"shiftKey":false} false
          {"key":"v","ctrlKey":false,"altKey":false,"shiftKey":false} false
          {"key":"c","ctrlKey":false,"altKey":false,"shiftKey":false} false
          {"key":"e","ctrlKey":false,"altKey":false,"shiftKey":false} false
          onLayoutScaleIncrease
          {"key":"+","ctrlKey":true} true
          {"key":"+","metaKey":true,"altKey":true} false
          {"key":"+"} false
          onLayoutScaleIncrease
          {"key":"=","ctrlKey":true} true
          {"key":"=","metaKey":true,"altKey":true} false
          {"key":"="} false
          onLayoutScaleDecrease
          {"key":"-","ctrlKey":true} true
          {"key":"-","metaKey":true,"altKey":true} false
          {"key":"-"} false
          onLayoutScaleReset
          {"key":"0","ctrlKey":true} true
          {"key":"0","metaKey":true,"altKey":true} false
          {"key":"0"} false
          {"key":"?"} false
          {"key":"j"} false
          {"key":"J"} false
          {"key":"k"} false
          {"key":"n"} false
          {"key":"N"} false
          {"key":"b"} false
          {"key":"ArrowRight"} false
          {"key":"ArrowLeft"} false
          {"key":"Escape"} false
          {"key":"x"} false
          {"key":"g","shiftKey":true} false
          {"key":"j","isComposing":true} false
          {"key":"g"} false
          {"key":"t"} false
          {"key":"g"} false
          {"key":"s"} false
          {"key":"g"} false
          {"key":"i"} false
          {"key":"g"} false
          {"key":"h"} false
          {"key":"g"} false
          {"key":"u"} false
          {"key":"g"} false
          {"key":"w"} false
          {"key":"g"} false
          {"key":"z"} false
          {"key":"g"} false
          {"key":"t","ctrlKey":true} false
          {"key":"t"} false
          {"key":"k","ctrlKey":true,"altKey":false,"shiftKey":false} false
          {"key":"t","ctrlKey":false,"altKey":false,"shiftKey":false} false
          {"key":"/","ctrlKey":false,"altKey":false,"shiftKey":false} false
          {"key":"v","ctrlKey":false,"altKey":false,"shiftKey":false} false
          {"key":"c","ctrlKey":false,"altKey":false,"shiftKey":false} false
          {"key":"e","ctrlKey":false,"altKey":false,"shiftKey":false} false"
        `);
    });
});
