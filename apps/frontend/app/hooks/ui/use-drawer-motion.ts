import { animateSingleValue, useReducedMotionConfig } from "framer-motion";
import { useCallback, useLayoutEffect, useRef, useState, type TouchEvent } from "react";
import { SHEET_IN, SHEET_OUT, SPRINGS } from "../../lib/constants/motion";
import { useWorkspaceMenuStore } from "../../stores/workspace-menu-store";
import type { DrawerStore } from "../../stores/drawer-store";
import { settleDirection, trackVelocity } from "./use-column-swipe";

const SLOP = 8;

const push = (selector: string, translate: string) => {
    for (const element of document.querySelectorAll<HTMLElement>(selector)) element.style.translate = translate;
};

// Release speed in drawer widths per second, taken by the next settle.
let thrown: number | undefined;

export function releaseSpeed(pxPerMs: number, idleMs: number, width: number) {
    thrown = idleMs > 100 ? 0 : (pxPerMs * 1000) / width;
}

// Where a released finger sends the drawer. A closing one only reopens for a push to the right.
function restsOpen(open: boolean, at: number, velocity: number, width: number) {
    if (open) return settleDirection((at - 1) * width, velocity, width) !== 1;
    return velocity > 0 && settleDirection(at * width, velocity, width) === -1;
}

type Drag = {
    x: number;
    y: number;
    from: number;
    lock: "x" | "y" | null;
    lastX: number;
    lastT: number;
    velocity: number;
};

const clamp = (value: number) => Math.min(1, Math.max(0, value));

export function useDrawerMotion({
    open,
    panel,
    dim,
    onDismiss,
    store = useWorkspaceMenuStore,
}: {
    open: boolean;
    panel: HTMLElement | null;
    dim: HTMLElement | null;
    onDismiss: () => void;
    store?: DrawerStore;
}) {
    const { progress, pushed } = store.getState();
    const held = store((state) => state.held);
    const reduced = Boolean(useReducedMotionConfig());
    const [present, setPresent] = useState(open);
    if (open && !present) setPresent(true);
    const gesture = useRef<Drag | null>(null);

    const settle = useCallback(
        (to: 0 | 1) => {
            const velocity = thrown;
            thrown = undefined;
            const curve = velocity === undefined ? (to ? SHEET_IN : SHEET_OUT) : { ...SPRINGS.GLIDE, velocity };
            return animateSingleValue(progress, to, reduced ? { duration: 0 } : curve);
        },
        [progress, reduced],
    );

    useLayoutEffect(() => {
        if (!present) return;
        const root = document.documentElement;
        root.dataset.drawer = "";
        return () => {
            delete root.dataset.drawer;
            push(pushed, "");
            progress.jump(0);
        };
    }, [present, progress, pushed]);

    useLayoutEffect(() => {
        if (!panel || !dim) return;
        const paint = () => {
            const at = clamp(progress.get());
            const width = panel.offsetWidth;
            panel.style.translate = `${(at - 1) * width}px 0`;
            dim.style.translate = `${at * width}px 0`;
            dim.style.opacity = String(at);
            push(pushed, `${at * width}px 0`);
            // A thrown spring swings on past the edge; waiting it out would leave the unseen panel taking touches.
            if (!open && !held && !gesture.current && progress.get() <= 0) setPresent(false);
        };
        const unsubscribe = progress.on("change", paint);
        paint();
        let stale = false;
        // A finger opening the drawer places it until it lets go.
        if (!held) {
            void settle(open ? 1 : 0).then(() => {
                if (!open && !stale) setPresent(false);
            });
        }
        return () => {
            stale = true;
            unsubscribe();
        };
    }, [open, held, panel, dim, progress, pushed, settle]);

    const onTouchStart = (event: TouchEvent) => {
        const touch = event.touches[0];
        // React bubbles touches from sheets opened over the drawer through it.
        if (!touch || !event.currentTarget.contains(event.target as Node)) return;
        if (gesture.current && event.touches.length > 1) return;
        progress.stop();
        gesture.current = {
            x: touch.clientX,
            y: touch.clientY,
            from: progress.get(),
            lock: null,
            lastX: touch.clientX,
            lastT: event.timeStamp,
            velocity: 0,
        };
    };
    const onTouchMove = (event: TouchEvent) => {
        const touch = event.touches[0];
        const g = gesture.current;
        if (!touch || !g || !panel) return;
        const dx = touch.clientX - g.x;
        const dy = touch.clientY - g.y;
        if (!g.lock && Math.hypot(dx, dy) >= SLOP) g.lock = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
        if (g.lock !== "x") return;
        trackVelocity(g, touch.clientX, event.timeStamp);
        progress.set(clamp(g.from + dx / panel.offsetWidth));
    };
    // Every release lands on a rest state: a caught animation never finishes by itself.
    const onTouchEnd = (event: TouchEvent) => {
        const g = gesture.current;
        if (!g || !panel || event.touches.length > 0) return;
        gesture.current = null;
        const width = panel.offsetWidth;
        const dragged = g.lock === "x";
        const next = dragged ? restsOpen(open, progress.get(), g.velocity, width) : open;
        if (dragged) releaseSpeed(g.velocity, event.timeStamp - g.lastT, width);
        if (next !== open) {
            if (next) store.getState().setOpen(true);
            else onDismiss();
            return;
        }
        void settle(next ? 1 : 0).then(() => {
            if (!next) setPresent(false);
        });
    };

    return { present, drag: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel: onTouchEnd } };
}
