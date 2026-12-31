import { useLatest } from "../core/use-latest";
import { animateSingleValue, useMotionValue, useReducedMotionConfig, useTransform } from "framer-motion";
import { useEffect, useRef } from "react";
import { SPRINGS } from "../../lib/constants/motion";

const BLOCKED =
    'input, textarea, select, [contenteditable="true"], [role="slider"], [data-sheet-no-drag], [data-dnd-draggable], [aria-roledescription="sortable"], [aria-roledescription="draggable"]';
const SLOP = 8;

type Sample = { t: number; y: number };

export type SheetDecision = "sheet" | "native";

export function decide({
    dx,
    dy,
    blocked,
    scroller,
}: {
    dx: number;
    dy: number;
    blocked: boolean;
    scroller: { scrollTop: number } | null;
}): SheetDecision {
    if (blocked || Math.abs(dx) > Math.abs(dy)) return "native";
    if (dy > 0 && (!scroller || scroller.scrollTop <= 0)) return "sheet";
    if (dy < 0 && !scroller) return "sheet";
    return "native";
}

export const rubber = (d: number, h: number) => -(0.55 * Math.abs(d) * h) / (h + 0.55 * Math.abs(d));

export const shouldDismiss = (offset: number, velocity: number, height: number) =>
    offset > 0 && velocity >= -200 && (offset > Math.min(120, 0.25 * height) || velocity > 600);

export const shouldExpand = (pull: number, velocity: number) => pull < 0 && (pull < -80 || velocity < -600);

function velocityOf(first: Sample | undefined, last: Sample | undefined) {
    return first && last && last.t > first.t ? ((last.y - first.y) / (last.t - first.t)) * 1000 : 0;
}

function scrollerOf(target: Element, sheet: Element): Element | null {
    for (let el: Element | null = target; el; el = el.parentElement) {
        const { overflowY } = getComputedStyle(el);
        if ((overflowY === "auto" || overflowY === "scroll") && el.scrollHeight > el.clientHeight + 1) return el;
        if (el === sheet) break;
    }
    return null;
}

export function useSheetGesture({
    element,
    enabled,
    onDismiss,
    onExpand,
}: {
    element: HTMLElement | null;
    enabled: boolean;
    onDismiss: (velocity: number) => void;
    onExpand?: () => void;
}) {
    const y = useMotionValue(0);
    const height = useRef(800);
    const backdropOpacity = useTransform(y, (v) => 1 - 0.65 * Math.min(1, Math.max(0, v / height.current)));
    const reduced = Boolean(useReducedMotionConfig());
    const latest = useLatest({ onDismiss, onExpand, reduced });

    useEffect(() => {
        if (!enabled || !element) return;
        y.jump(0);
        let start: { x: number; y: number } | null = null;
        let blocked = false;
        let scroller: Element | null = null;
        let base = 0;
        let mode: SheetDecision | null = null;
        let samples: Sample[] = [];
        const settle = () => animateSingleValue(y, 0, latest.current.reduced ? { duration: 0 } : SPRINGS.GLIDE);

        // A moving sheet is held at once, without waiting for SLOP.
        const grab = (target: Element) => {
            blocked = Boolean(target.closest?.(BLOCKED));
            base = 0;
            if (blocked) return;
            y.stop();
            base = y.get();
            if (base !== 0) mode = "sheet";
        };

        const onStart = (event: TouchEvent) => {
            const touch = event.touches[0];
            if (event.touches.length !== 1 || !touch) {
                start = null;
                return;
            }
            const target = event.target as Element;
            start = { x: touch.clientX, y: touch.clientY };
            mode = null;
            samples = [];
            scroller = scrollerOf(target, element);
            height.current = element.offsetHeight || window.innerHeight;
            grab(target);
        };
        const onMove = (event: TouchEvent) => {
            const touch = event.touches[0];
            if (!start || !touch) return;
            const dx = touch.clientX - start.x;
            const dy = touch.clientY - start.y;
            if (!mode) {
                if (Math.hypot(dx, dy) < SLOP) return;
                mode = decide({ dx, dy, blocked, scroller });
            }
            if (mode !== "sheet") return;
            event.preventDefault();
            const next = base + dy;
            y.set(next > 0 ? next : rubber(next, height.current));
            const now = event.timeStamp;
            samples.push({ t: now, y: dy });
            samples = samples.filter((s) => now - s.t <= 100);
        };
        const onEnd = () => {
            if (mode === "sheet") {
                const first = samples[0];
                const last = samples[samples.length - 1];
                const velocity = velocityOf(first, last);
                const { onDismiss, onExpand } = latest.current;
                // A grab that never moved only paused the settle, so it resumes.
                if (first && shouldDismiss(y.get(), velocity, height.current)) {
                    // iOS keeps the keyboard up for a field that leaves with the sheet.
                    const focused = document.activeElement;
                    if (focused instanceof HTMLElement && element.contains(focused)) focused.blur();
                    onDismiss(velocity);
                } else {
                    settle();
                    if (onExpand && shouldExpand(last?.y ?? 0, velocity)) onExpand();
                }
            }
            start = null;
            mode = null;
        };
        const onCancel = () => {
            if (mode === "sheet") settle();
            start = null;
            mode = null;
        };

        element.addEventListener("touchstart", onStart, { passive: true });
        element.addEventListener("touchmove", onMove, { passive: false });
        element.addEventListener("touchend", onEnd);
        element.addEventListener("touchcancel", onCancel);
        return () => {
            element.removeEventListener("touchstart", onStart);
            element.removeEventListener("touchmove", onMove);
            element.removeEventListener("touchend", onEnd);
            element.removeEventListener("touchcancel", onCancel);
        };
    }, [enabled, element, latest, y]);

    return { y, backdropOpacity, height };
}
