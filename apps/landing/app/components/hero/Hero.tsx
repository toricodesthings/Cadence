import { useEffect, useRef } from "react";

import { Drift } from "~/components/journey/Drift";
import { cssVars } from "~/lib/geometry";
import { INTRO_KEY, onIntroStart, releaseIntro, startIntro } from "~/lib/intro";
import { watchViewport } from "~/lib/viewport";

import { HeroBough } from "./HeroBough";
import { HeroLandscape } from "./HeroLandscape";
import { HeroLogo } from "./HeroLogo";
import { HeroSky } from "./HeroSky";
import { HeroWordmark } from "./HeroWordmark";

const INTRO_MS = 1600;
const PARALLAX_AT = 1400;

const SPARKS: readonly (readonly [number, number, number, number, number])[] = [
    [16, 64, 6, 40, 11],
    [24, 74, 4, 56, 14],
    [31, 58, 8, 30, 9.5],
    [70, 60, 7, -34, 12],
    [78, 72, 5, -50, 15],
    [86, 54, 9, -26, 10.5],
];

type IntroPhase = { kind: "holding" } | { kind: "playing"; timer: number } | { kind: "settled" };

type ParallaxState =
    | { kind: "pending"; timer: number }
    | { kind: "idle" }
    | { kind: "running"; raf: number; last: number };

export function Hero() {
    const ref = useRef<HTMLElement>(null);

    useEffect(() => {
        const hero = ref.current;
        if (!hero) return;
        let phase: IntroPhase = { kind: "holding" };
        const events = ["scroll", "pointerdown", "keydown", "touchstart"] as const;
        function detach() {
            events.forEach((e) => window.removeEventListener(e, onInput));
            document.removeEventListener("visibilitychange", onVisible);
        }
        const settle = () => {
            if (phase.kind === "settled") return;
            if (phase.kind === "playing") window.clearTimeout(phase.timer);
            phase = { kind: "settled" };
            detach();
            hero.classList.add("is-settled");
            try {
                sessionStorage.setItem(INTRO_KEY, "1");
            } catch {}
        };
        function onInput() {
            settle();
            startIntro();
        }
        function onVisible() {
            if (document.visibilityState === "visible") onInput();
        }
        events.forEach((e) => window.addEventListener(e, onInput, { passive: true }));
        document.addEventListener("visibilitychange", onVisible);
        if (document.documentElement.hasAttribute("data-hero-return")) settle();
        const cancelRelease = releaseIntro();
        const cancelStart = onIntroStart(() => {
            if (phase.kind !== "holding") return;
            phase = { kind: "playing", timer: window.setTimeout(settle, INTRO_MS) };
        });
        return () => {
            cancelRelease();
            cancelStart();
            detach();
            if (phase.kind === "playing") window.clearTimeout(phase.timer);
        };
    }, []);

    useEffect(() => {
        const hero = ref.current;
        if (!hero) return;
        return watchViewport([hero], (el, _share, near) => el.classList.toggle("is-offscreen", !near));
    }, []);

    useEffect(() => {
        const hero = ref.current;
        if (!hero) return;
        const mq = window.matchMedia(
            "(pointer: fine) and (min-width: 1024px) and (prefers-reduced-motion: no-preference)",
        );
        const layers = Array.from(hero.querySelectorAll<HTMLElement>("[data-depth]"), (el) => ({
            el,
            depth: Number(el.dataset.depth),
            xOnly: el.dataset.axis === "x",
        }));

        const attach = () => {
            let x = 0;
            let y = 0;
            let tx = 0;
            let ty = 0;
            let state: ParallaxState = { kind: "pending", timer: 0 };
            const tick = (now: number) => {
                if (state.kind !== "running") return;
                const k = 1 - Math.pow(0.92, state.last ? Math.min(4, (now - state.last) / 16.667) : 1);
                x += (tx - x) * k;
                y += (ty - y) * k;
                for (const { el, depth, xOnly } of layers) {
                    el.style.translate = `${(x * depth).toFixed(2)}px ${xOnly ? 0 : (y * depth).toFixed(2)}px`;
                }
                if (Math.abs(tx - x) + Math.abs(ty - y) > 0.002) {
                    state = {
                        kind: "running",
                        raf: requestAnimationFrame(tick),
                        last: now,
                    };
                } else {
                    state = { kind: "idle" };
                }
            };
            const kick = () => {
                if (state.kind !== "idle") return;
                state = { kind: "running", raf: requestAnimationFrame(tick), last: 0 };
            };
            const onMove = (e: PointerEvent) => {
                if (state.kind === "pending") return;
                tx = (e.clientX / window.innerWidth) * 2 - 1;
                ty = (e.clientY / window.innerHeight) * 2 - 1;
                kick();
            };
            const onLeave = () => {
                if (state.kind === "pending") return;
                tx = 0;
                ty = 0;
                kick();
            };
            const cancelStart = onIntroStart(() => {
                if (state.kind !== "pending") return;
                const delay = hero.classList.contains("is-settled") ? 0 : PARALLAX_AT;
                state = {
                    kind: "pending",
                    timer: window.setTimeout(() => {
                        if (state.kind === "pending") state = { kind: "idle" };
                    }, delay),
                };
            });
            hero.addEventListener("pointermove", onMove);
            hero.addEventListener("pointerleave", onLeave);
            return () => {
                cancelStart();
                if (state.kind === "pending") window.clearTimeout(state.timer);
                else if (state.kind === "running") cancelAnimationFrame(state.raf);
                hero.removeEventListener("pointermove", onMove);
                hero.removeEventListener("pointerleave", onLeave);
                for (const { el } of layers) el.style.translate = "";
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
        <section ref={ref} className="hero" aria-labelledby="hero-title">
            <HeroSky />
            <Drift kind="lantern" count={4} className="hero-lanterns" />
            <HeroLandscape />
            <div className="hero-boughs" aria-hidden="true">
                <HeroBough name="l" className="hero-bough-l" depth={10} />
                <HeroBough name="r" className="hero-bough-r" depth={10} />
                <HeroBough name="s" className="hero-bough-s" depth={7} />
                <HeroBough name="pl" className="hero-bough-pl" />
                <HeroBough name="pr" className="hero-bough-pr" />
            </div>
            <div className="hero-layer hero-sparks hero-rm-hide" aria-hidden="true">
                {SPARKS.map(([x, y, size, dx, dur], i) => (
                    <span
                        key={i}
                        className="hero-spark"
                        style={cssVars({
                            "--x": `${x}%`,
                            "--y": `${y}%`,
                            "--size": `${size}px`,
                            "--dx": `${dx}px`,
                            "--o": 0.35 + (size - 4) * 0.05,
                            "--dur": `${dur}s`,
                            "--delay": `${-(i * 1.9)}s`,
                        })}
                    />
                ))}
            </div>
            <div className="hero-layer hero-vignette" aria-hidden="true" />
            <div className="hero-dim" aria-hidden="true" />
            <HeroLogo />
            <HeroWordmark />
            <span className="hero-cue" aria-hidden="true" />
        </section>
    );
}
