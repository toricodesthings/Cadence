import { animateSingleValue, motionValue, useReducedMotionConfig } from "framer-motion";
import { useCallback, useLayoutEffect, useRef, useState, type TouchEvent } from "react";
import { SPRINGS } from "../../lib/constants/motion";
import { useWorkspaceMenuStore } from "../../stores/workspace-menu-store";
import { settleDirection, trackVelocity } from "./use-column-swipe";

export const drawerProgress = motionValue(0);

const SLOP = 8;
const PUSHED = ".compact-navigation-shell, .mobile-floating-action";

const push = (translate: string) => {
    for (const element of document.querySelectorAll<HTMLElement>(PUSHED)) element.style.translate = translate;
};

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
}: {
    open: boolean;
    panel: HTMLElement | null;
    dim: HTMLElement | null;
    onDismiss: () => void;
}) {
    const progress = drawerProgress;
    const held = useWorkspaceMenuStore((state) => state.held);
    const reduced = Boolean(useReducedMotionConfig());
    const [present, setPresent] = useState(open);
    if (open && !present) setPresent(true);
    const gesture = useRef<Drag | null>(null);

    const settle = useCallback(
        (to: 0 | 1) => animateSingleValue(progress, to, reduced ? { duration: 0 } : SPRINGS.GLIDE),
        [progress, reduced],
    );

    useLayoutEffect(() => {
        if (!present) return;
        const root = document.documentElement;
        root.dataset.drawer = "";
        return () => {
            delete root.dataset.drawer;
            push("");
            drawerProgress.jump(0);
        };
    }, [present]);

    useLayoutEffect(() => {
        if (!panel || !dim) return;
        const paint = () => {
            const at = clamp(progress.get());
            const width = panel.offsetWidth;
            panel.style.translate = `${(at - 1) * width}px 0`;
            dim.style.translate = `${at * width}px 0`;
            dim.style.opacity = String(at);
            push(`${at * width}px 0`);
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
    }, [open, held, panel, dim, progress, settle]);

    const onTouchStart = (event: TouchEvent) => {
        const touch = event.touches[0];
        // React bubbles touches from sheets opened over the drawer through it.
        if (!touch || !event.currentTarget.contains(event.target as Node)) return;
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
    const onTouchEnd = () => {
        const g = gesture.current;
        gesture.current = null;
        if (!g || !panel || !open) return;
        const width = panel.offsetWidth;
        if (g.lock === "x" && settleDirection((progress.get() - 1) * width, g.velocity, width) === 1) onDismiss();
        else void settle(1);
    };

    return { present, drag: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel: onTouchEnd } };
}
