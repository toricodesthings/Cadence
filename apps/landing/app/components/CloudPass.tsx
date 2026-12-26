import { useEffect, useLayoutEffect, useReducer, useRef } from "react";

import { rng, TAU } from "~/lib/geometry";

const NAVIGATE_MS = 350;
let preconnected = false;
const REDUCED_MS = 0;
const FALLBACK_RESET_MS = 5000;
const RES = 0.35;

type RGB = readonly [number, number, number];
interface Palette {
    ember: RGB;
    lit: RGB;
    cool: RGB;
    body: RGB;
    shade: RGB;
    deep: RGB;
}
type Tones = readonly [top: RGB, mid: RGB, low: RGB];

interface Bank {
    name: "back" | "mid" | "front";
    seed: number;
    density: number;
    ground: boolean;
    tones: (p: Palette) => Tones;
}

const mix = (a: RGB, b: RGB, t: number): RGB => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
];
const rgba = (c: RGB, a = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

const BANKS: readonly Bank[] = [
    { name: "back", seed: 11, density: 1, ground: true, tones: (p) => [p.cool, p.body, p.shade] },
    { name: "mid", seed: 29, density: 0.72, ground: false, tones: (p) => [p.cool, p.body, p.shade] },
    { name: "front", seed: 47, density: 0.45, ground: false, tones: (p) => [p.lit, p.body, p.shade] },
];

const WHITE: RGB = [255, 255, 255];
const RIM_DROP = 0.26;

function readPalette(): Palette {
    const probe = document.createElement("span");
    document.body.appendChild(probe);
    const read = (token: string): RGB => {
        probe.style.color = `var(${token})`;
        const m = getComputedStyle(probe).color.match(/[\d.]+/g);
        return m && m.length >= 3 ? [Number(m[0]), Number(m[1]), Number(m[2])] : WHITE;
    };
    const primary = read("--accent-primary");
    const secondary = read("--accent-secondary");
    const violet = read("--color-violet");
    const surface = read("--color-twilight-surface");
    const base = read("--color-twilight-base");
    probe.remove();
    const lit = mix(WHITE, primary, 0.3);
    const cool = mix(WHITE, secondary, 0.42);
    const body = mix(mix(surface, violet, 0.14), secondary, 0.36);
    const shade = mix(mix(base, violet, 0.2), secondary, 0.09);
    const deep = mix(base, violet, 0.06);
    return { ember: primary, lit, cool, body, shade, deep };
}

interface Puff {
    x: number;
    y: number;
    r: number;
}

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, c: RGB, a: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, rgba(c, a));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, TAU);
    ctx.fill();
    ctx.restore();
}

function puff(ctx: CanvasRenderingContext2D, { x, y, r }: Puff, c: RGB) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(c));
    g.addColorStop(0.55, rgba(c, 0.9));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
}

function cluster(ctx: CanvasRenderingContext2D, r: () => number, x: number, y: number, R: number, tones: Tones) {
    const far = r() * 0.35;
    const mid = mix(tones[1], tones[2], far);
    const low = tones[2];
    glow(ctx, x + R * 0.12, y + R * 0.2, R * 1.4, R * 0.85, low, 0.22);
    const puffs: Puff[] = [];
    for (let i = 0; i < 4; i++) {
        puffs.push({
            x: x + (i - 1.5) * R * 0.55 + (r() - 0.5) * R * 0.2,
            y: y + R * (0.3 + r() * 0.1),
            r: R * (0.42 + r() * 0.14),
        });
    }
    const domes = 8 + Math.floor(r() * 5);
    for (let i = 0; i < domes; i++) {
        const u = r() * 2 - 1;
        const rise = 1 - Math.abs(u);
        puffs.push({
            x: x + u * R * 0.95,
            y: y + R * 0.12 - R * (0.6 * rise * (0.6 + r() * 0.4) + 0.08 * r()),
            r: R * (0.24 + r() * 0.2 + 0.18 * rise),
        });
    }
    puffs.sort((a, b) => b.y - a.y);
    const crest = y - R * 0.85;
    const layers: readonly (readonly [drop: number, tone: (t: number) => RGB])[] = [
        [0, (t) => mix(tones[0], mid, clamp01(t * 0.95))],
        [RIM_DROP, () => mid],
        [RIM_DROP * 2, () => low],
    ];
    for (const [drop, tone] of layers) {
        for (const p of puffs) puff(ctx, { ...p, y: p.y + R * drop }, tone(clamp01((p.y - crest) / (R * 1.5))));
    }
    glow(ctx, x, y - R * 0.55, R * 0.7, R * 0.3, tones[0], 0.3);
    glow(ctx, x, y + R * 0.42, R * 1.15, R * 0.34, low, 0.28);
}

function paintBank(cv: HTMLCanvasElement, bank: Bank, pal: Palette, vw: number, vh: number) {
    const r = rng(bank.seed);
    const s = Math.min(vw, vh);
    const edge = vw * 1.02;
    const w = edge + s * 0.9;
    const h = vh * 1.2;
    cv.width = Math.ceil(w * RES);
    cv.height = Math.ceil(h * RES);
    cv.style.width = `${w}px`;
    cv.style.height = `${h}px`;
    const out = cv.getContext("2d");
    const buf = document.createElement("canvas");
    buf.width = cv.width;
    buf.height = cv.height;
    const ctx = buf.getContext("2d");
    if (!out || !ctx) return;
    ctx.scale(RES, RES);
    const tones = bank.tones(pal);

    if (bank.ground) {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, rgba(tones[1]));
        g.addColorStop(0.6, rgba(tones[2]));
        g.addColorStop(1, rgba(tones[2]));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, edge - s * 0.12, h);
    }

    const row = s * 0.3;
    const col = s * 0.46;
    for (let y = -s * 0.05; y < h + s * 0.2; y += row * (0.8 + r() * 0.4)) {
        for (let x = -s * 0.1; x < edge - s * 0.15; x += col * (0.7 + r() * 0.6)) {
            const R = s * (0.15 + r() * 0.12);
            const jx = (r() - 0.5) * col * 0.4;
            const jy = (r() - 0.5) * row * 0.4;
            if (r() < bank.density) cluster(ctx, r, x + jx, y + jy, R, tones);
        }
        cluster(ctx, r, edge + (r() - 0.3) * s * 0.15, y, s * (0.17 + r() * 0.1), tones);
    }

    for (let i = 0; i < 5; i++) {
        const x = edge + s * (0.25 + r() * 0.3);
        const y = r() * h;
        const rx = s * (0.18 + r() * 0.16);
        glow(ctx, x, y, rx, rx * 0.14, tones[0], 0.32);
    }

    ctx.globalCompositeOperation = "source-atop";
    const hearth = ctx.createLinearGradient(0, h * 0.6, 0, h);
    hearth.addColorStop(0, rgba(pal.ember, 0));
    hearth.addColorStop(1, rgba(pal.ember, 0.2));
    ctx.fillStyle = hearth;
    ctx.fillRect(0, 0, w, h);

    out.filter = `blur(${Math.max(2, Math.round(s * 0.014 * RES))}px)`;
    out.drawImage(buf, 0, 0);
}

interface Sky {
    vw: number;
    vh: number;
    pal: Palette;
}

function CloudBank({ bank, sky }: { bank: Bank; sky: Sky }) {
    const ref = useRef<HTMLCanvasElement>(null);
    useLayoutEffect(() => {
        if (ref.current) paintBank(ref.current, bank, sky.pal, sky.vw, sky.vh);
    }, [bank, sky]);
    return <canvas ref={ref} className={`cloud-bank cloud-bank-${bank.name}`} />;
}

const cloudLink = (target: EventTarget | null) =>
    target instanceof Element ? target.closest<HTMLAnchorElement>("a[data-cloud]") : null;

function preconnect(href: string) {
    if (preconnected) return;
    preconnected = true;
    const hint = document.createElement("link");
    hint.rel = "preconnect";
    hint.href = new URL(href).origin;
    document.head.append(hint);
}

type CloudState = { kind: "idle" } | { kind: "warm"; sky: Sky } | { kind: "passing"; sky: Sky; href: string };

type CloudEvent = { type: "warm"; sky: Sky } | { type: "pass"; sky: Sky; href: string } | { type: "reset" };

function cloudReducer(state: CloudState, event: CloudEvent): CloudState {
    switch (event.type) {
        case "warm":
            if (state.kind === "passing") return state;
            if (state.kind === "warm" && state.sky.vw === event.sky.vw && state.sky.vh === event.sky.vh) return state;
            return { kind: "warm", sky: event.sky };
        case "pass":
            if (state.kind === "passing") return state;
            return { kind: "passing", sky: event.sky, href: event.href };
        case "reset":
            return state.kind === "passing" ? { kind: "warm", sky: state.sky } : state;
        default: {
            const _exhaustive: never = event;
            return _exhaustive;
        }
    }
}

export function CloudPass() {
    const [state, dispatch] = useReducer(cloudReducer, { kind: "idle" });
    const skyRef = useRef<Sky | null>(null);

    useEffect(() => {
        const readSky = (): Sky => {
            const prev = skyRef.current;
            if (prev && prev.vw === window.innerWidth && prev.vh === window.innerHeight) return prev;
            const next = { vw: window.innerWidth, vh: window.innerHeight, pal: readPalette() };
            skyRef.current = next;
            return next;
        };
        const onNear = (e: Event) => {
            if (cloudLink(e.target)) dispatch({ type: "warm", sky: readSky() });
        };
        const onClick = (e: MouseEvent) => {
            if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            const link = cloudLink(e.target);
            if (!link) return;
            e.preventDefault();
            dispatch({ type: "pass", sky: readSky(), href: link.href });
        };
        const onShow = (e: PageTransitionEvent) => {
            if (e.persisted) dispatch({ type: "reset" });
        };
        document.addEventListener("pointerover", onNear, { passive: true });
        document.addEventListener("focusin", onNear);
        document.addEventListener("click", onClick);
        window.addEventListener("pageshow", onShow);
        return () => {
            document.removeEventListener("pointerover", onNear);
            document.removeEventListener("focusin", onNear);
            document.removeEventListener("click", onClick);
            window.removeEventListener("pageshow", onShow);
        };
    }, []);

    const passingHref = state.kind === "passing" ? state.href : null;
    useEffect(() => {
        if (!passingHref) return;
        preconnect(passingHref);
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const delay = reduced ? REDUCED_MS : NAVIGATE_MS;
        const timer = window.setTimeout(() => window.location.assign(passingHref), delay);
        const fallback = window.setTimeout(() => dispatch({ type: "reset" }), delay + FALLBACK_RESET_MS);
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") dispatch({ type: "reset" });
        };
        window.addEventListener("keydown", onKeyDown);
        return () => {
            window.clearTimeout(timer);
            window.clearTimeout(fallback);
            window.removeEventListener("keydown", onKeyDown);
        };
    }, [passingHref]);

    if (state.kind === "idle") return null;
    const { body, shade, deep } = state.sky.pal;
    return (
        <div className={state.kind === "passing" ? "cloud-pass is-on" : "cloud-pass"} aria-hidden="true">
            <div
                className="cloud-veil"
                style={{ background: `linear-gradient(180deg, ${rgba(body)}, ${rgba(shade)} 55%, ${rgba(deep)})` }}
            />
            {BANKS.map((b) => (
                <CloudBank key={b.name} bank={b} sky={state.sky} />
            ))}
        </div>
    );
}
