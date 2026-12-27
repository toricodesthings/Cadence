import { cssVars, n1, rng } from "./loading-geometry";

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const s = (v: number, unit = "") => `${n1(v)}${unit}`;

type Tier = "far" | "mid" | "near";

const LEAF_POSES: Record<Tier, readonly (readonly [number, number, number])[]> = {
    far: [
        [10, 40, 20],
        [26, 55, -30],
        [45, 18, 60],
        [58, 26, -15],
        [70, 48, 35],
        [92, 14, -50],
    ],
    mid: [
        [18, 22, 40],
        [88, 58, -20],
        [30, 78, 60],
    ],
    near: [
        [6, 64, 25],
        [78, 30, -35],
    ],
};

type Range = readonly [number, number];

const TIERS: Record<Tier, { dur: Range; size?: Range; dx?: Range; sway?: Range; swing: number }> = {
    far: { dur: [20, 28], size: [11, 16], dx: [6, 12], sway: [1.5, 3], swing: 5 },
    mid: { dur: [13, 17], size: [16, 24], dx: [8, 14], sway: [2, 4], swing: 4 },
    near: { dur: [7.5, 9], swing: 3 },
};

const spread = (range: Range | undefined, rand: () => number, fixed: number) =>
    range ? lerp(range[0], range[1], rand()) : fixed;

function leafStart(tier: Tier, idx: number, rand: () => number) {
    if (tier === "near") return idx === 0 ? { x: 5, phase: 0.35 } : { x: 71, phase: 0.7 };
    const x = 2 + rand() * 96;
    return { x, phase: rand() };
}

function leafOpacity(tier: Tier, rand: () => number) {
    if (tier === "far") return s(lerp(0.55, 0.75, rand()));
    return tier === "mid" ? "0.9" : "1";
}

function leafClasses(tier: Tier, idx: number, posed: boolean) {
    const hiddenInPortrait = !posed && (tier === "far" || idx < 2);
    return ["ls-leaf", tier === "far" && "is-far", !posed && "ls-rm-hide", hiddenInPortrait && "ls-p-hide"]
        .filter(Boolean)
        .join(" ");
}

const LEAVES = (() => {
    const rand = rng(21);
    const counters: Record<Tier, number> = { far: 0, mid: 0, near: 0 };
    return Array.from({ length: 22 }, (_, i) => {
        const tier: Tier = i < 10 ? "far" : i < 20 ? "mid" : "near";
        const idx = counters[tier]++;
        const pose = LEAF_POSES[tier][idx];
        const spec = TIERS[tier];
        const dur = lerp(spec.dur[0], spec.dur[1], rand());
        const { x, phase } = leafStart(tier, idx, rand);
        const size = spread(spec.size, rand, idx === 0 ? 46 : 60);
        const maple = rand() < 0.7;
        const tone = 1 + Math.floor(rand() * 3);
        const spin = lerp(180, 540, rand()) * (rand() < 0.5 ? -1 : 1);
        const dx = spread(spec.dx, rand, 8);
        const sway = spread(spec.sway, rand, 3);
        const ax = lerp(0.6, 1, rand());
        const ay = lerp(0.1, 0.5, rand());
        const [px, py, pr] = pose ? [pose[0] - x, pose[1], pose[2]] : [0, -20, 0];
        return {
            classes: leafClasses(tier, idx, Boolean(pose)),
            href: `#ls-${maple ? "maple" : "ginkgo"}-art${tier === "near" ? "-blur" : ""}`,
            style: cssVars({
                "--x": s(x, "%"),
                "--size": s(size, "px"),
                "--c": `var(--ls-leaf-${tone})`,
                "--o": leafOpacity(tier, rand),
                "--dur": s(dur, "s"),
                "--swp": s(dur / spec.swing, "s"),
                "--delay": s(-phase * dur, "s"),
                "--dx": s(dx, "vw"),
                "--sway": s(sway, "vw"),
                "--spin": s(spin, "deg"),
                "--ax": s(ax),
                "--ay": s(ay),
                "--px": s(px, "vw"),
                "--py": s(py, "vh"),
                "--pr": s(pr, "deg"),
            }),
        };
    });
})();

const DROPS = (() => {
    const rand = rng(31);
    return Array.from({ length: 60 }, () => {
        const depth = rand();
        const dur = lerp(3.6, 1, depth);
        return cssVars({
            "--x": s(rand() * 100, "%"),
            "--len": s(lerp(22, 70, depth), "px"),
            "--w": s(lerp(1, 2.2, depth), "px"),
            "--o": s(lerp(0.14, 0.42, depth)),
            "--dur": s(dur, "s"),
            "--delay": s(-rand() * dur, "s"),
            "--dx": s(lerp(4, 12, depth) * 4, "px"),
            "--py": s(5 + rand() * 90, "vh"),
        });
    });
})();

const FLAKES = (() => {
    const rand = rng(37);
    return Array.from({ length: 23 }, () => {
        const depth = rand() ** 1.6;
        const dur = lerp(18, 4, depth);
        return cssVars({
            "--x": s(rand() * 100, "%"),
            "--size": s(lerp(2.5, 10, depth), "px"),
            "--core": s(lerp(12, 28, depth), "%"),
            "--o": s(lerp(0.35, 0.65, depth)),
            "--dur": s(dur, "s"),
            "--delay": s(-rand() * dur, "s"),
            "--dx": s(lerp(8, 30, depth), "px"),
            "--sway": s(lerp(10, 35, depth) * (rand() < 0.5 ? -1 : 1), "px"),
            "--py": s(5 + rand() * 90, "vh"),
        });
    });
})();

const PETALS = (() => {
    const rand = rng(47);
    return Array.from({ length: 7 }, () => {
        const depth = rand();
        const dur = lerp(26, 14, depth);
        return cssVars({
            "--x": s(4 + rand() * 92, "%"),
            "--size": s(lerp(6, 12, depth), "px"),
            "--o": s(lerp(0.4, 0.75, depth)),
            "--dur": s(dur, "s"),
            "--delay": s(-rand() * dur, "s"),
            "--dx": s(lerp(6, 12, depth), "vw"),
            "--sway": s(lerp(1.5, 3.5, depth), "vw"),
            "--pr": s(rand() * 360, "deg"),
            "--py": s(8 + rand() * 80, "vh"),
        });
    });
})();

const WISPS = (() => {
    const rand = rng(43);
    return Array.from({ length: 10 }, () => {
        const depth = rand();
        const dur = lerp(22, 8, depth);
        return cssVars({
            "--x": s(rand() * 100, "%"),
            "--size": s(lerp(4, 14, depth), "px"),
            "--o": s(lerp(0.15, 0.6, depth)),
            "--dur": s(dur, "s"),
            "--delay": s(-rand() * dur, "s"),
            "--dx": s(lerp(20, 50, depth), "px"),
            "--py": s(10 + rand() * 80, "vh"),
        });
    });
})();

export function LoadingParticles() {
    return (
        <div className="ls-particles" aria-hidden="true">
            <div className="ls-set ls-autumn">
                {LEAVES.map((leaf, i) => (
                    <span key={i} className={leaf.classes} style={leaf.style}>
                        <span className="ls-leaf-body">
                            <svg viewBox="-14 -14 28 28">
                                <use href={leaf.href} />
                            </svg>
                        </span>
                    </span>
                ))}
            </div>
            {[
                { set: "ls-set", particle: "ls-petal", styles: PETALS },
                { set: "ls-set ls-spring", particle: "ls-drop", styles: DROPS },
                { set: "ls-set ls-summer", particle: "ls-wisp", styles: WISPS },
                { set: "ls-set ls-winter", particle: "ls-flake", styles: FLAKES },
            ].map(({ set, particle, styles }) => (
                <div key={particle} className={set}>
                    {styles.map((style, i) => (
                        <span key={i} className={particle} style={style} />
                    ))}
                </div>
            ))}
        </div>
    );
}
