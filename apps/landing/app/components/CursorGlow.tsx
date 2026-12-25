import { useEffect, useRef } from "react";

import { cssVars } from "~/lib/geometry";

const TRAIL = 14;
const HEAD_EASE = 0.3;
const TRAIL_EASE = 0.55;
const FULL_LAG = 28;

type GlowState = { kind: "hidden" } | { kind: "settled" } | { kind: "animating"; raf: number; last: number };

export function CursorGlow() {
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const root = ref.current;
        if (!root) return;
        const mq = window.matchMedia("(pointer: fine) and (prefers-reduced-motion: no-preference)");
        const [light, ...embers] = Array.from(root.children) as HTMLElement[];

        const attach = () => {
            const pts = Array.from({ length: TRAIL + 1 }, () => ({ x: 0, y: 0 }));
            let tx = 0;
            let ty = 0;
            let state: GlowState = { kind: "hidden" };

            const tick = (now: number) => {
                if (state.kind !== "animating") return;
                const frames = state.last ? Math.min(4, (now - state.last) / 16.667) : 1;
                const headK = 1 - Math.pow(1 - HEAD_EASE, frames);
                const trailK = 1 - Math.pow(1 - TRAIL_EASE, frames);
                const head = pts[0];
                head.x += (tx - head.x) * headK;
                head.y += (ty - head.y) * headK;
                let moving = Math.abs(tx - head.x) + Math.abs(ty - head.y) > 0.2;
                for (let i = 1; i < pts.length; i++) {
                    const p = pts[i];
                    const q = pts[i - 1];
                    p.x += (q.x - p.x) * trailK;
                    p.y += (q.y - p.y) * trailK;
                    if (Math.abs(q.x - p.x) + Math.abs(q.y - p.y) > 0.2) moving = true;
                }
                light.style.transform = `translate3d(${head.x}px, ${head.y}px, 0)`;
                embers.forEach((ember, i) => {
                    const p = pts[i + 1];
                    const lag = Math.hypot(p.x - head.x, p.y - head.y);
                    ember.style.transform = `translate3d(${p.x}px, ${p.y}px, 0)`;
                    ember.style.opacity = moving
                        ? (Math.min(1, lag / FULL_LAG) * (1 - i / embers.length)).toFixed(3)
                        : "0";
                });
                if (moving) {
                    state = { kind: "animating", raf: requestAnimationFrame(tick), last: now };
                } else {
                    state = { kind: "settled" };
                }
            };

            const onMove = (e: PointerEvent) => {
                if (e.pointerType === "touch") return;
                tx = e.clientX;
                ty = e.clientY;
                if (state.kind === "hidden") {
                    for (const p of pts) {
                        p.x = tx;
                        p.y = ty;
                    }
                    root.classList.add("is-on");
                }
                if (state.kind !== "animating") {
                    state = { kind: "animating", raf: requestAnimationFrame(tick), last: 0 };
                }
            };
            const onLeave = () => {
                root.classList.remove("is-on");
                if (state.kind === "animating") cancelAnimationFrame(state.raf);
                state = { kind: "hidden" };
            };

            window.addEventListener("pointermove", onMove, { passive: true });
            document.documentElement.addEventListener("mouseleave", onLeave);
            window.addEventListener("blur", onLeave);
            return () => {
                onLeave();
                window.removeEventListener("pointermove", onMove);
                document.documentElement.removeEventListener("mouseleave", onLeave);
                window.removeEventListener("blur", onLeave);
            };
        };

        let detach: (() => void) | undefined;
        const sync = () => {
            if (mq.matches && !detach) detach = attach();
            else if (!mq.matches && detach) {
                detach();
                detach = undefined;
            }
        };
        sync();
        mq.addEventListener("change", sync);
        return () => {
            mq.removeEventListener("change", sync);
            detach?.();
        };
    }, []);

    return (
        <div ref={ref} className="cursor-glow" aria-hidden="true">
            <span className="cursor-glow-light" />
            {Array.from({ length: TRAIL }, (_, i) => (
                <span key={i} className="cursor-glow-ember" style={cssVars({ "--s": 1 - i / TRAIL })} />
            ))}
        </div>
    );
}
