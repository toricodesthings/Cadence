import { useLatest } from "../core/use-latest";
import { animateSingleValue, useMotionValue, useReducedMotionConfig } from "framer-motion";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { SPRINGS } from "../../lib/constants/motion";

const LOCK_SLOP = 8;
const DIRECTION_RATIO = 1.2;
const COMMIT_SHARE = 0.35;
const FLICK_SPEED = 0.4;
const FLICK_MIN = 24;
export const PAGE_GAP = 16;

export function settleDirection(dx: number, velocity: number, width: number): -1 | 0 | 1 {
    const flick =
        Math.abs(velocity) >= FLICK_SPEED && Math.abs(dx) >= FLICK_MIN && Math.sign(velocity) === Math.sign(dx);
    if (!flick && Math.abs(dx) < width * COMMIT_SHARE) return 0;
    return dx < 0 ? 1 : -1;
}

export const rubberBand = (dx: number, width: number) =>
    Math.sign(dx) * (1 - 1 / ((Math.abs(dx) * 0.55) / width + 1)) * width;

export function ownedElsewhere(target: EventTarget | null, root: HTMLElement): boolean {
    if (document.querySelector('[aria-roledescription][aria-pressed="true"]')) return true;
    for (let el = target instanceof Element ? target : null; el && el !== root; el = el.parentElement) {
        if (el.matches("input, textarea, select, [contenteditable=''], [contenteditable='true'], [data-lens-item]"))
            return true;
        if (
            el instanceof HTMLElement &&
            el.scrollWidth > el.clientWidth &&
            /auto|scroll/.test(getComputedStyle(el).overflowX)
        )
            return true;
    }
    return false;
}

function lockFor(dx: number, dy: number, index: number): "x" | "y" {
    const toDrawer = dx > 0 && index === 0 && "swipeOpens" in document.documentElement.dataset;
    return !toDrawer && Math.abs(dx) >= Math.abs(dy) * DIRECTION_RATIO ? "x" : "y";
}

type Gesture = {
    x: number;
    y: number;
    baseX: number;
    lock: "x" | "y" | null;
    width: number;
    lastX: number;
    lastT: number;
    velocity: number;
};

const pastEdge = (dx: number, index: number, count: number) =>
    (dx > 0 && index === 0) || (dx < 0 && index === count - 1);

export function trackVelocity(g: Pick<Gesture, "lastX" | "lastT" | "velocity">, clientX: number, time: number) {
    const dt = time - g.lastT;
    if (dt > 0) g.velocity = (clientX - g.lastX) / dt;
    g.lastX = clientX;
    g.lastT = time;
}

export function useColumnSwipe({
    index,
    count,
    onChange,
}: {
    index: number;
    count: number;
    onChange: (index: number) => void;
}) {
    const x = useMotionValue(0);
    const reduced = Boolean(useReducedMotionConfig());
    const [peek, setPeek] = useState(false);
    const gesture = useRef<Gesture | null>(null);
    const flight = useRef(0);
    const latest = useLatest({ index, count, onChange, reduced });

    useLayoutEffect(() => {
        x.jump(0);
    }, [index, x]);

    const ref = useCallback(
        (root: HTMLElement | null) => {
            if (!root) return;
            const start = (e: TouchEvent) => {
                const t = e.touches[0];
                if (e.touches.length !== 1 || ownedElsewhere(e.target, root)) {
                    gesture.current = null;
                    return;
                }
                const caught = x.isAnimating();
                if (caught) {
                    flight.current += 1;
                    x.stop();
                }
                const baseX = caught ? x.get() : 0;
                gesture.current = {
                    x: t.clientX,
                    y: t.clientY,
                    baseX,
                    lock: caught ? "x" : null,
                    width: root.clientWidth,
                    lastX: t.clientX,
                    lastT: e.timeStamp,
                    velocity: 0,
                };
                if (caught) setPeek(true);
            };
            const move = (e: TouchEvent) => {
                const g = gesture.current;
                const t = e.touches[0];
                if (!g || !t || g.lock === "y") return;
                const dx = t.clientX - g.x;
                const dy = t.clientY - g.y;
                if (!g.lock) {
                    if (Math.hypot(dx, dy) < LOCK_SLOP) return;
                    g.lock = lockFor(dx, dy, latest.current.index);
                    if (g.lock === "y") return;
                    setPeek(true);
                }
                if (ownedElsewhere(null, root)) {
                    cancel();
                    return;
                }
                e.preventDefault();
                trackVelocity(g, t.clientX, e.timeStamp);
                const total = g.baseX + dx;
                const { index: i, count: n } = latest.current;
                x.set(pastEdge(total, i, n) ? rubberBand(total, g.width) : total);
            };
            const settle = (to: number, velocity: number, done: () => void) => {
                const id = ++flight.current;
                const { reduced: still } = latest.current;
                void animateSingleValue(
                    x,
                    to,
                    still ? { duration: 0 } : { ...SPRINGS.GLIDE, velocity: velocity * 1000 },
                ).then(() => {
                    if (flight.current === id) done();
                });
            };
            const cancel = () => {
                const g = gesture.current;
                gesture.current = null;
                if (g?.lock === "x") settle(0, 0, () => setPeek(false));
            };
            const end = () => {
                const g = gesture.current;
                gesture.current = null;
                if (g?.lock !== "x") return;
                const { index: i, count: n, onChange: go } = latest.current;
                const delta = settleDirection(x.get(), g.velocity, g.width);
                const next = i + delta;
                if (!delta || next < 0 || next >= n) {
                    settle(0, g.velocity, () => setPeek(false));
                    return;
                }
                settle(-delta * (g.width + PAGE_GAP), g.velocity, () => {
                    setPeek(false);
                    go(next);
                });
            };
            root.addEventListener("touchstart", start, { passive: true });
            root.addEventListener("touchmove", move, { passive: false });
            root.addEventListener("touchend", end);
            root.addEventListener("touchcancel", cancel);
            return () => {
                root.removeEventListener("touchstart", start);
                root.removeEventListener("touchmove", move);
                root.removeEventListener("touchend", end);
                root.removeEventListener("touchcancel", cancel);
            };
        },
        [latest, x],
    );

    return { ref, x, peek };
}
