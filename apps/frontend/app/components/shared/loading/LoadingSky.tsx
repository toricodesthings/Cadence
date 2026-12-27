import { cloud, cssVars, foliage, rng, starPath, twinkleBox, type Pt } from "./loading-geometry";

interface Star {
    x: number;
    y: number;
    r: number;
    warm: boolean;
}

const MOON: Pt = [560, 300];

const STARS: Star[] = (() => {
    const rand = rng(11);
    const out: Star[] = [];
    for (let guard = 0; out.length < 26 && guard < 4000; guard++) {
        const x = 30 + rand() * 1860;
        const y = 30 + rand() * 540;
        const mx = x - MOON[0];
        const my = y - MOON[1];
        const tier = rand();
        const warm = rand() < 0.3;
        if (Math.sqrt(mx * mx + my * my) < 250) continue;
        if (out.some((s) => Math.abs(s.x - x) < 70 && Math.abs(s.y - y) < 50)) continue;
        out.push({ x, y, r: tier < 0.55 ? 0.6 : tier < 0.88 ? 1.1 : 1.8, warm });
    }
    return out;
})();

const STAR_SETS: readonly (readonly [number, number, string | undefined])[] = [
    [0, 6, undefined],
    [6, 8, "ls-stars-8"],
    [8, 18, "ls-stars-18"],
    [18, 26, "ls-stars-26"],
];

const MARIA = [1, 0.8, 0.56].map((k, i) =>
    foliage(
        [
            [541, 285, 14 * k, 10 * k, 11],
            [554, 279, 9 * k, 7 * k, 9],
            [535, 301, 9 * k, 11 * k, 10],
            [545, 313, 9 * k, 6 * k, 8],
            [570, 288, 9 * k, 6 * k, 9],
            [578, 298, 7 * k, 7 * k, 8],
            [586, 288, 4 * k, 5 * k, 7],
        ],
        91 + i,
    ),
);
const CRATERS =
    "M563,328a2.4,2.4 0 1,0 4.8,0a2.4,2.4 0 1,0-4.8,0M549,303a1.8,1.8 0 1,0 3.6,0a1.8,1.8 0 1,0-3.6,0M584,313a1.5,1.5 0 1,0 3,0a1.5,1.5 0 1,0-3,0M560,268a1.2,1.2 0 1,0 2.4,0a1.2,1.2 0 1,0-2.4,0M533,287a1.3,1.3 0 1,0 2.6,0a1.3,1.3 0 1,0-2.6,0";

const TWINKLE_PAIRS: readonly { a: Pt; b: Pt; dur: number; delay: number }[] = [
    { a: [1250, 84], b: [1470, 196], dur: 4.3, delay: -1.2 },
    { a: [150, 372], b: [296, 236], dur: 5.9, delay: -3.1 },
    { a: [1668, 118], b: [1836, 318], dur: 7.1, delay: -0.4 },
];

function twinkleStyle({ a, b, dur, delay }: (typeof TWINKLE_PAIRS)[number]) {
    return cssVars({
        ...twinkleBox(a, b, "var(--ls-star-cool)", "var(--ls-star-warm)"),
        "--dur": `${dur}s`,
        "--delay": `${delay}s`,
    });
}

const DRIFT_CLOUDS = (
    [
        [640, 372, 300, 58],
        [1250, 236, 420, 72],
        [1730, 336, 260, 50],
        [180, 214, 250, 46],
    ] as const
).map(([cx, base, w, h], i) => cloud(cx, base, w, h, 71 + i));

const SPRING_CLOUDS = (
    [
        [300, 220, 420, 50],
        [800, 175, 520, 60],
        [1400, 270, 380, 44],
        [1700, 205, 460, 54],
        [500, 318, 340, 38],
        [1020, 96, 760, 64],
        [110, 352, 420, 42],
        [1580, 372, 540, 48],
    ] as const
).map(([cx, base, w, h], i) => cloud(cx, base, w, h, 81 + i));

function Cloud({ id, d, glow }: { id: string; d: string; glow: string }) {
    return (
        <>
            <defs>
                <path id={id} d={d} />
            </defs>
            <use href={`#${id}`} fill="url(#ls-cloud-edge)" x="-1.5" y="-2.5" />
            <use href={`#${id}`} fill="url(#ls-cloud-grad)" />
            <use className="ls-key" href={`#${id}`} fill={`url(#${glow})`} />
        </>
    );
}

export function LoadingSky() {
    return (
        <>
            <rect width="1920" height="1080" fill="url(#sky-grad)" />
            <rect width="1920" height="1080" fill="url(#ls-sky-overlay)" />
            <circle cx="960" cy="830" r="600" fill="url(#ls-sky-glow)" />
            <rect y="440" width="1920" height="520" fill="url(#ls-afterglow)" />
            <g className="ls-key ls-key-move">
                <circle cx={MOON[0]} cy={MOON[1]} r="820" fill="url(#ls-aureole)" />
            </g>

            <g className="ls-night" mask="url(#ls-star-mask)">
                {STAR_SETS.flatMap(([from, to, cls]) => {
                    const set = STARS.slice(from, to);
                    return [
                        <path
                            key={`${from}c`}
                            className={cls}
                            d={starPath(set.filter((s) => !s.warm))}
                            fill="var(--ls-star-cool)"
                        />,
                        <path
                            key={`${from}w`}
                            className={cls}
                            d={starPath(set.filter((s) => s.warm))}
                            fill="var(--ls-star-warm)"
                        />,
                    ];
                })}
            </g>

            <g className="ls-key ls-moon">
                <circle cx={MOON[0]} cy={MOON[1]} r="360" fill="url(#ls-key-halo-wide)" />
                <circle cx={MOON[0]} cy={MOON[1]} r="170" fill="url(#ls-key-halo)" />
                <circle cx={MOON[0]} cy={MOON[1]} r="74" fill="url(#ls-key-corona)" opacity=".5" />
                <circle className="ls-summer" cx={MOON[0]} cy={MOON[1]} r="290" fill="url(#ls-key-halo)" opacity=".8" />
                <circle className="ls-summer" cx={MOON[0]} cy={MOON[1]} r="104" fill="url(#ls-key-corona)" />
                <circle cx={MOON[0]} cy={MOON[1]} r="42" fill="url(#ls-key-disk)" />
                <circle className="ls-summer" cx={MOON[0]} cy={MOON[1]} r="54" fill="url(#ls-key-disk)" />
                <g className="ls-night">
                    <g fill="var(--loading-sky-zenith)" opacity=".1">
                        {MARIA.map((d) => (
                            <path key={d} d={d} />
                        ))}
                    </g>
                    <path d={CRATERS} fill="var(--loading-key)" opacity=".6" />
                    <circle cx={MOON[0]} cy={MOON[1]} r="42" fill="url(#ls-moon-limb)" />
                </g>
            </g>

            <g className="ls-spring ls-spring-clouds">
                <rect width="1920" height="470" fill="url(#ls-overcast)" />
                <g filter="url(#ls-blur-far)">
                    {SPRING_CLOUDS.map((d, i) => (
                        <Cloud key={d} id={`ls-rain-cloud-${i}`} d={d} glow="ls-rain-sss" />
                    ))}
                </g>
            </g>
        </>
    );
}

export function LoadingSkyMotion() {
    return (
        <>
            {TWINKLE_PAIRS.map((pair) => (
                <div key={pair.dur} className="ls-twinkle ls-night" style={twinkleStyle(pair)} />
            ))}
            <div className="ls-cloud">
                <div className="ls-band" style={cssVars({ "--dur": "480s", "--delay": "-170s" })}>
                    <svg viewBox="0 120 3840 300" preserveAspectRatio="none">
                        <g id="ls-cloud-tile" opacity=".54" filter="url(#ls-blur-cloud)">
                            {DRIFT_CLOUDS.map((d, i) => (
                                <g key={d} className={i % 2 ? "ls-cloud-opt" : undefined}>
                                    <Cloud id={`ls-cloud-${i}`} d={d} glow="ls-cloud-sss" />
                                </g>
                            ))}
                        </g>
                        <use href="#ls-cloud-tile" x="1920" />
                    </svg>
                </div>
            </div>
        </>
    );
}

export function StarField({ className = "" }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 1920 620" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <path d={starPath(STARS.filter((s) => !s.warm))} fill="#dfe8ff" opacity=".85" />
            <path d={starPath(STARS.filter((s) => s.warm))} fill="#ffe9c4" opacity=".85" />
            <defs>
                <radialGradient id="star-field-glow">
                    <stop offset="0" stopColor="#fff" stopOpacity=".45" />
                    <stop offset="1" stopColor="#fff" stopOpacity="0" />
                </radialGradient>
            </defs>
            {TWINKLE_PAIRS.map(({ a, b, dur }) => (
                <g key={dur}>
                    <circle cx={a[0]} cy={a[1]} r="7" fill="url(#star-field-glow)" />
                    <circle cx={b[0]} cy={b[1]} r="6" fill="url(#star-field-glow)" />
                    <circle cx={a[0]} cy={a[1]} r="1.4" fill="#dfe8ff" />
                    <circle cx={b[0]} cy={b[1]} r="1.2" fill="#ffe9c4" />
                </g>
            ))}
        </svg>
    );
}
