import { animateSingleValue, useMotionValue, useReducedMotionConfig, useTransform } from "framer-motion";
import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
    type PointerEvent as ReactPointerEvent,
} from "react";
import { SPRINGS } from "../../lib/constants/motion";

const SCRUB_SLOP = 6;
const HELD_SCALE = 1.12;

export type Span = { left: number; width: number };

const lastRest = new Map<string, Span>();

export function nearestIndex(x: number, items: Span[], exclude: Span[] = []): number | null {
    if (!items.length || exclude.some((s) => x >= s.left && x <= s.left + s.width)) return null;
    let best = 0;
    for (let i = 1; i < items.length; i++) {
        const centre = (s: Span) => s.left + s.width / 2;
        if (Math.abs(centre(items[i]) - x) < Math.abs(centre(items[best]) - x)) best = i;
    }
    return best;
}

export function clampLens(x: number, items: Span[], width: number): number {
    if (!items.length) return 0;
    const min = items[0].left;
    const max = items[items.length - 1].left + items[items.length - 1].width - width;
    return Math.min(Math.max(x - width / 2, min), Math.max(min, max));
}

export function useLensScrub({
    activeIndex,
    onCommit,
    rememberAs,
}: {
    activeIndex: number;
    onCommit: (index: number) => void;
    rememberAs?: string;
}) {
    const trackRef = useRef<HTMLDivElement | null>(null);
    const x = useMotionValue(0);
    const widthScale = useMotionValue(1);
    const heldScale = useMotionValue(1);
    const scaleX = useTransform([widthScale, heldScale], ([w, h]: number[]) => w * h);
    const [baseWidth, setBaseWidth] = useState(0);
    const baseWidthRef = useRef(0);
    const [hoverIndex, setHoverIndex] = useState<number | null>(null);
    const [held, setHeld] = useState(false);
    const reduced = Boolean(useReducedMotionConfig());
    const spans = useRef<{ items: Span[]; exclude: Span[] }>({ items: [], exclude: [] });
    const press = useRef<{ id: number; startX: number; scrubbing: boolean; hover: number | null } | null>(null);
    const placed = useRef(false);

    const measure = useCallback(() => {
        const track = trackRef.current;
        if (!track) return spans.current;
        const origin = track.getBoundingClientRect().left;
        const span = (el: Element): Span => {
            const r = el.getBoundingClientRect();
            return { left: r.left - origin, width: r.width };
        };
        spans.current = {
            items: Array.from(track.querySelectorAll("[data-lens-item]"), span),
            exclude: Array.from(track.querySelectorAll("[data-lens-exclude]"), span),
        };
        const nextBase = spans.current.items[0]?.width ?? 0;
        if (nextBase > 0 && nextBase !== baseWidthRef.current) {
            baseWidthRef.current = nextBase;
            setBaseWidth(nextBase);
        }
        return spans.current;
    }, []);

    const glideTo = useCallback(
        (index: number, instant = false) => {
            const target = spans.current.items[index];
            const base = baseWidthRef.current;
            if (!target || base <= 0) return;
            const transition = instant || reduced ? { duration: 0 } : SPRINGS.GLIDE;
            void animateSingleValue(x, target.left + (target.width - base) / 2, transition);
            void animateSingleValue(widthScale, target.width / base, transition);
            if (rememberAs) lastRest.set(rememberAs, target);
        },
        [reduced, rememberAs, widthScale, x],
    );

    useLayoutEffect(() => {
        measure();
        if (press.current?.scrubbing) return;
        const base = baseWidthRef.current;
        const from = !placed.current && rememberAs ? lastRest.get(rememberAs) : undefined;
        if (from && base > 0) {
            x.jump(from.left + (from.width - base) / 2);
            widthScale.jump(from.width / base);
        }
        glideTo(activeIndex, !placed.current && !from);
        placed.current = spans.current.items.length > 0;
    }, [activeIndex, glideTo, measure, rememberAs, widthScale, x]);

    const [overflowing, setOverflowing] = useState(false);
    useEffect(() => {
        const track = trackRef.current;
        if (!track) return;
        const scroller = track.parentElement;
        const observer = new ResizeObserver(() => {
            const before = spans.current.items[activeIndex];
            const after = measure().items[activeIndex];
            // It reports once on observe too: snapping then would cut the glide off.
            const moved = before?.left !== after?.left || before?.width !== after?.width;
            if (moved && !press.current) glideTo(activeIndex, true);
            setOverflowing(
                Boolean(
                    scroller &&
                    scroller.scrollWidth > scroller.clientWidth &&
                    /auto|scroll/.test(getComputedStyle(scroller).overflowX),
                ),
            );
        });
        observer.observe(track);
        if (scroller) observer.observe(scroller);
        return () => observer.disconnect();
    }, [activeIndex, glideTo, measure]);

    const release = useCallback(
        (commit: boolean) => {
            const current = press.current;
            press.current = null;
            setHeld(false);
            setHoverIndex(null);
            void animateSingleValue(heldScale, 1, reduced ? { duration: 0 } : SPRINGS.SNAP);
            if (!current?.scrubbing) return;
            const index = commit ? current.hover : null;
            glideTo(index ?? activeIndex);
            if (index === null || index === activeIndex) return;
            const track = trackRef.current;
            const swallow = (event: Event) => {
                event.preventDefault();
                event.stopPropagation();
            };
            track?.addEventListener("click", swallow, { capture: true, once: true });
            setTimeout(() => track?.removeEventListener("click", swallow, { capture: true }), 400);
            onCommit(index);
        },
        [activeIndex, glideTo, heldScale, onCommit, reduced],
    );

    const handlers = {
        onPointerDown: (event: ReactPointerEvent) => {
            if (event.pointerType === "mouse" || !event.isPrimary) return;
            measure();
            press.current = { id: event.pointerId, startX: event.clientX, scrubbing: false, hover: null };
            setHeld(true);
            void animateSingleValue(heldScale, HELD_SCALE, reduced ? { duration: 0 } : SPRINGS.SNAP);
        },
        onPointerMove: (event: ReactPointerEvent) => {
            const current = press.current;
            const track = trackRef.current;
            if (!current || !track || event.pointerId !== current.id) return;
            if (!current.scrubbing && Math.abs(event.clientX - current.startX) <= SCRUB_SLOP) return;
            current.scrubbing = true;
            const finger = event.clientX - track.getBoundingClientRect().left;
            const { items, exclude } = spans.current;
            const base = baseWidthRef.current;
            const visualWidth = base * widthScale.get();
            const clampedLeft = clampLens(finger, items, visualWidth);
            x.set(clampedLeft + (visualWidth - base) / 2);
            current.hover = nearestIndex(finger, items, exclude);
            setHoverIndex(current.hover);
        },
        onPointerUp: (event: ReactPointerEvent) => {
            if (event.pointerId === press.current?.id) release(true);
        },
        onPointerCancel: (event: ReactPointerEvent) => {
            if (event.pointerId === press.current?.id) release(false);
        },
    };

    return {
        trackRef,
        lens: { x, width: baseWidth, scaleX, scaleY: heldScale },
        handlers,
        hoverIndex,
        held,
        overflowing,
    };
}
