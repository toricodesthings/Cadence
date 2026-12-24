import { useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import { useSettings } from "./use-settings";
import { SETTINGS_DEFAULTS } from "../../types/settings";
import { trackUsageEvent } from "../../lib/api/track-event";

interface ShortcutOptions {
    onCommandPalette?: () => void;
    onQuickAdd?: () => void;
    onFocusSearch?: () => void;
    onToggleView?: () => void;
    onCompleteTask?: () => void;
    onArchiveTask?: () => void;
    onLayoutScaleIncrease?: () => void;
    onLayoutScaleDecrease?: () => void;
    onLayoutScaleReset?: () => void;
    onNextSection?: () => void;
    onPrevSection?: () => void;
    onNextStep?: () => void;
    onPrevStep?: () => void;
    onExitResume?: () => void;
    onShortcutReference?: () => void;
}

function hasPrimaryModifier(e: KeyboardEvent) {
    return (e.metaKey || e.ctrlKey) && !e.altKey;
}

function matchesLayoutScaleShortcut(e: KeyboardEvent, direction: "increase" | "decrease" | "reset") {
    if (!hasPrimaryModifier(e)) {
        return false;
    }

    if (direction === "increase") {
        return e.key === "+" || e.key === "=";
    }

    if (direction === "decrease") {
        return e.key === "-";
    }

    return e.key === "0";
}

function matchesBinding(e: KeyboardEvent, binding: string): boolean {
    const parts = binding.toLowerCase().split("+");
    const key = parts[parts.length - 1];
    const needsMod = parts.includes("mod");
    const needsAlt = parts.includes("alt");
    const needsShift = parts.includes("shift");

    const hasMod = e.metaKey || e.ctrlKey;
    if (needsMod !== hasMod) return false;
    if (needsAlt !== e.altKey) return false;
    if (needsShift !== e.shiftKey) return false;

    return e.key.toLowerCase() === key;
}

function isMetaBinding(binding: string): boolean {
    const parts = binding.toLowerCase().split("+");
    return parts.includes("mod") || parts.includes("ctrl") || parts.includes("alt");
}

type MetaBinding = [string, (() => void) | undefined];

const LAYOUT_SCALE = [
    ["increase", "onLayoutScaleIncrease"],
    ["decrease", "onLayoutScaleDecrease"],
    ["reset", "onLayoutScaleReset"],
] as const;

const GO_ROUTES: Record<string, string> = {
    t: "/today",
    s: "/schedule",
    i: "/",
    h: "/routines",
    u: "/upcoming",
    w: "/weekly-review",
};

const PLAIN_KEYS = new Map<string, keyof ShortcutOptions>([
    ["?", "onShortcutReference"],
    ["ArrowRight", "onNextStep"],
    ["ArrowLeft", "onPrevStep"],
    ["Escape", "onExitResume"],
]);

const PLAIN_LETTERS = new Map<string, keyof ShortcutOptions>([
    ["j", "onNextSection"],
    ["k", "onPrevSection"],
    ["n", "onNextStep"],
    ["b", "onPrevStep"],
]);

function isTypingTarget(target: HTMLElement) {
    return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target.isContentEditable;
}

function runPalette(e: KeyboardEvent, opts: ShortcutOptions, enabled: boolean, binding: string) {
    const target = e.target as HTMLElement;
    if (!enabled || !matchesBinding(e, binding) || target.closest?.("[data-note-editor]")) return false;
    e.preventDefault();
    trackUsageEvent("shortcut.used", { input_method: "keyboard", outcome: "command_palette" });
    opts.onCommandPalette?.();
    return true;
}

function runLayoutScale(e: KeyboardEvent, opts: ShortcutOptions) {
    const match = LAYOUT_SCALE.find(([direction]) => matchesLayoutScaleShortcut(e, direction));
    if (!match) return false;
    e.preventDefault();
    opts[match[1]]?.();
    return true;
}

function runBinding(e: KeyboardEvent, bindings: MetaBinding[], meta: boolean) {
    for (const [binding, handler] of bindings) {
        if (!handler || isMetaBinding(binding) !== meta) continue;
        if (matchesBinding(e, binding)) {
            e.preventDefault();
            handler();
            return true;
        }
    }
    return false;
}

function runGoTo(e: KeyboardEvent, navigate: ReturnType<typeof useNavigate>) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    const key = e.key.toLowerCase();
    if (GO_ROUTES[key]) {
        e.preventDefault();
        trackUsageEvent("shortcut.used", { input_method: "keyboard", outcome: `go_${key}` });
        navigate(GO_ROUTES[key]);
    }
}

function startsGoTo(e: KeyboardEvent) {
    return e.key.toLowerCase() === "g" && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey;
}

function runPlainKey(e: KeyboardEvent, opts: ShortcutOptions) {
    const action = PLAIN_KEYS.get(e.key) ?? PLAIN_LETTERS.get(e.key.toLowerCase());
    if (action && opts[action]) {
        e.preventDefault();
        opts[action]();
    }
}

export function useKeyboardShortcuts(options: ShortcutOptions = {}) {
    const navigate = useNavigate();
    const { data: settings } = useSettings();
    const goPending = useRef(false);
    const goTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

    const optionsRef = useRef(options);
    optionsRef.current = options;

    const shortcutsEnabled = settings?.shortcuts?.enabled ?? true;
    const bindings = settings?.shortcuts?.bindings ?? SETTINGS_DEFAULTS.shortcuts.bindings;

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            const opts = optionsRef.current;
            const inInput = isTypingTarget(e.target as HTMLElement);

            if (e.isComposing) return;
            if (runPalette(e, opts, shortcutsEnabled, bindings.commandPalette)) return;
            if (runLayoutScale(e, opts)) return;
            if (!shortcutsEnabled) return;

            const metaBindings: MetaBinding[] = [
                [bindings.focusSearch, opts.onFocusSearch],
                [bindings.toggleView, opts.onToggleView],
                [bindings.newTask, opts.onQuickAdd],
                [bindings.completeTask, opts.onCompleteTask],
                [bindings.archiveTask, opts.onArchiveTask],
            ];

            if (runBinding(e, metaBindings, true)) return;
            if (inInput) return;

            if (goPending.current) {
                goPending.current = false;
                clearTimeout(goTimeout.current);
                runGoTo(e, navigate);
                return;
            }

            if (startsGoTo(e)) {
                e.preventDefault();
                goPending.current = true;
                goTimeout.current = setTimeout(() => {
                    goPending.current = false;
                }, 800);
                return;
            }

            if (runBinding(e, metaBindings, false)) return;
            runPlainKey(e, opts);
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => {
            window.removeEventListener("keydown", handleKeyDown);
            clearTimeout(goTimeout.current);
        };
    }, [shortcutsEnabled, bindings, navigate]);
}
