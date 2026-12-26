import { Fragment } from "react";

import { EmberBud, EmberCore, HEART } from "~/components/hero/HeroBoughScene";
import { generateBough, type Bough, type Limb } from "~/lib/branch";
import { cssVars, n1, type Pt } from "~/lib/geometry";

import { CLOCK, FEATURES, FOLIAGE, SEGMENTS, W, type FeatureName, type SegmentName } from "./boughSpecs";
import { Foliage } from "./Foliage";

const BUILT = Object.fromEntries(
    Object.entries(SEGMENTS).map(([name, { h, ...spec }]) => [
        name,
        generateBough({
            ...spec,
            strokeTrunk: name.endsWith("-mobile"),
            viewBox: [W, h],
            start: 0,
            dur: CLOCK,
            focus: [W / 2, h / 2],
            bloom: "tip",
        }),
    ]),
) as Record<SegmentName, Bough>;

const CROSSING_H = 500;
const LANDING: readonly Pt[] = [
    [66, 388],
    [0, 440],
    [0, CROSSING_H],
];
const FROM_PANEL: readonly Pt[] = [[1000, 0], [1000, 60], [946, 148], [776, 220], [544, 266], [296, 316], ...LANDING];
const FROM_EDGE: readonly Pt[] = [[1240, 20], [1040, 50], [812, 104], [626, 144], [420, 194], [232, 268], ...LANDING];
const CROSSINGS = Object.fromEntries(
    FEATURES.map((name, i) => {
        const shift = i % 2 ? 0.07 : 0;
        return [
            name,
            generateBough({
                id: `js-${name}-crossing`,
                seed: SEGMENTS[name].seed,
                viewBox: [W, CROSSING_H],
                keys: i === 0 ? FROM_EDGE : FROM_PANEL,
                w0: 14,
                joint: { kind: "both", wEnd: 3 },
                strokeTrunk: true,
                start: 0,
                dur: CLOCK,
                focus: [W / 2, CROSSING_H / 2],
                forks: [
                    { t: 0.24 + shift, side: -1, angle: 42, len: 0.13, weep: true },
                    { t: 0.44 + shift, side: 1, angle: 38, len: 0.1 },
                    { t: 0.64 + shift, side: -1, angle: 36, len: 0.13, weep: true },
                ],
                bloom: "tip",
                bloomShare: 0.5,
            }),
        ];
    }),
) as Record<FeatureName, Bough>;

const n3 = (v: number) => Math.round(v * 1000) / 1000;
const span = (from: number, to: number) => cssVars({ "--t0": n3(from / CLOCK), "--t1": n3(to / CLOCK) });
const timing = (limb: Limb) => span(limb.start, limb.start + limb.dur);
const cap = (limb: Limb) => (limb.depth === 1 ? "butt" : "round");
const MAIN_HALO = 11;
const WOOD_HEART = "color-mix(in srgb, var(--hero-wood-heart) 75%, var(--hero-wood))";
const STRAND_HEART = "color-mix(in srgb, var(--hero-wood-heart) 75%, var(--hero-wood-lit))";

const CROWN_JOIN = [
    [
        "grain",
        "color-mix(in srgb, var(--hero-branch-lit) 50%, var(--hero-branch-wood))",
        "color-mix(in srgb, var(--hero-wood-lit) 50%, var(--hero-wood))",
    ],
    ["rim", "var(--hero-branch-rim)", "var(--hero-wood-rim)"],
    ["heart", "color-mix(in srgb, var(--hero-branch-heart) 75%, var(--hero-branch-wood))", WOOD_HEART],
] as const;
const CROSSING_JOIN = [
    ["grain", "var(--hero-wood-lit)", "var(--accent-primary)"],
    ["heart", STRAND_HEART, "color-mix(in srgb, var(--accent-primary) 70%, white)"],
    ["halo", "var(--hero-ember)", "transparent"],
] as const;

function segmentParts({
    name,
    id,
    h,
    limbs,
    mobile,
    crown,
}: {
    name: SegmentName;
    id: string;
    h: number;
    limbs: Limb[];
    mobile: boolean;
    crown: boolean;
}) {
    const main = limbs[0];
    const rim = (limb: Limb) =>
        limb.depth === 1 && SEGMENTS[name].keys[0][1] === 0 ? "translate(-1.2 1.2)" : "translate(-1.2 -1.2)";
    const spine = (i: number) => `#${id}-s${i}`;
    const step = (limb: Limb, i: number, k: number) => (limb.steps[k].d === null ? spine(i) : `#${id}-t${i}-${k}`);
    const gutter = (i: number) => mobile && i === 0;
    // WebKit resolves userSpaceOnUse gradients in screen pixels on non-scaling strokes.
    const fixed = (i: number) => crown && gutter(i);
    const gutterClip = (i: number) => (gutter(i) ? `url(#${id}-gutter)` : undefined);
    return { id, h, limbs, main, mobile, crown, rim, spine, step, gutter, fixed, gutterClip };
}

type Seg = ReturnType<typeof segmentParts>;
type Leaf = (typeof FOLIAGE)[SegmentName];

function SegmentDefs({ seg, leaf }: { seg: Seg; leaf: Leaf }) {
    const { id, h, limbs, main, mobile, crown, fixed, spine } = seg;
    return (
        <defs>
            {mobile && (
                <clipPath id={`${id}-gutter`} clipPathUnits="userSpaceOnUse">
                    <rect className="seg-gutter" x={-W} width={W * 3} height={h} style={timing(main)} />
                </clipPath>
            )}
            <linearGradient id={`${id}-halo`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={n1(h * 0.3)}>
                <stop offset="0" stopColor="var(--ember-prev)" />
                <stop offset="1" stopColor="var(--hero-ember)" />
            </linearGradient>
            <linearGradient id={`${id}-grain`} gradientUnits="userSpaceOnUse" x1="400" y1="0" x2="600" y2="0">
                <stop offset="0" stopColor="var(--hero-wood-lit)" />
                <stop offset="1" stopColor="var(--hero-wood)" />
            </linearGradient>
            {mobile &&
                !crown &&
                CROSSING_JOIN.map(([part, from, to]) => (
                    <linearGradient
                        key={part}
                        id={`${id}-join-${part}`}
                        gradientUnits="userSpaceOnUse"
                        x1="0"
                        y1={h * 0.62}
                        x2="0"
                        y2={h}
                    >
                        <stop offset="0" stopColor={from} />
                        <stop offset="1" stopColor={to} />
                    </linearGradient>
                ))}
            {crown &&
                CROWN_JOIN.map(([part, from, to]) => (
                    <linearGradient
                        key={part}
                        id={`${id}-join-${part}`}
                        gradientUnits="userSpaceOnUse"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2={mobile ? 180 : 60}
                    >
                        <stop
                            offset="0"
                            stopColor={
                                mobile && part === "grain"
                                    ? "var(--hero-wood-lit)"
                                    : mobile && part === "heart"
                                      ? STRAND_HEART
                                      : from
                            }
                            stopOpacity={mobile && part === "rim" ? 0 : 1}
                        />
                        <stop offset="1" stopColor={to} />
                    </linearGradient>
                ))}
            <EmberBud id={`${id}-bud`} />
            <Foliage id={`${id}-ume`} kind={leaf} />
            {limbs.map((limb, i) => (
                <Fragment key={i}>
                    <path
                        id={`${id}-s${i}`}
                        d={limb.spine}
                        pathLength={1}
                        vectorEffect={fixed(i) ? "non-scaling-stroke" : undefined}
                    />
                    {limb.steps.map(
                        (s, k) =>
                            s.d && (
                                <path
                                    key={k}
                                    id={`${id}-t${i}-${k}`}
                                    d={s.d}
                                    pathLength={s.len}
                                    vectorEffect={fixed(i) ? "non-scaling-stroke" : undefined}
                                />
                            ),
                    )}
                    {limb.outline && (
                        <>
                            <path id={`${id}-o${i}`} d={limb.outline} />
                            <mask id={`${id}-m${i}`}>
                                <use
                                    href={spine(i)}
                                    className="seg-grow"
                                    fill="none"
                                    stroke="#fff"
                                    strokeWidth={n1(limb.w0 * 1.3)}
                                    strokeLinecap="round"
                                    style={timing(limb)}
                                />
                            </mask>
                        </>
                    )}
                </Fragment>
            ))}
        </defs>
    );
}

function HaloStrokes({ seg }: { seg: Seg }) {
    const { id, limbs, mobile, crown, gutter, fixed, gutterClip, spine } = seg;
    return (
        <>
            <g fill="none" stroke={`url(#${id}-halo)`}>
                {(mobile
                    ? [[2.6, 0.08]]
                    : [
                          [2.6, 0.05],
                          [1.5, 0.09],
                      ]
                ).map(([k, o]) => (
                    <g key={k} opacity={o}>
                        {limbs.map((limb, i) => (
                            <use
                                key={i}
                                href={spine(i)}
                                className={gutter(i) ? undefined : "seg-grow"}
                                clipPath={gutterClip(i)}
                                stroke={gutter(i) ? (crown ? "var(--hero-ember)" : `url(#${id}-join-halo)`) : undefined}
                                strokeWidth={fixed(i) ? 14 : n1((limb.depth === 1 ? MAIN_HALO : limb.w0) * k + 4)}
                                vectorEffect={fixed(i) ? "non-scaling-stroke" : undefined}
                                strokeLinecap={cap(limb)}
                                style={timing(limb)}
                            />
                        ))}
                    </g>
                ))}
            </g>
        </>
    );
}

function strokedLimb(seg: Seg, limb: Seg["limbs"][number], i: number) {
    const { id, main, gutter, fixed, gutterClip, step } = seg;
    return (
        <g
            key={i}
            className={gutter(i) ? undefined : "seg-grows"}
            clipPath={gutterClip(i)}
            style={timing(limb)}
            fill="none"
            stroke={`url(#${id}-${gutter(i) ? "join-grain" : "grain"})`}
            strokeLinecap="round"
        >
            {fixed(i) &&
                limb.steps.map((s, k) => (
                    <use
                        key={`rim-${k}`}
                        href={step(limb, i, k)}
                        stroke={`url(#${id}-join-rim)`}
                        strokeWidth={n1((s.w * 6) / main.w0)}
                        vectorEffect="non-scaling-stroke"
                    />
                ))}
            {limb.steps.map((s, k) => (
                <use
                    key={k}
                    href={step(limb, i, k)}
                    strokeWidth={fixed(i) ? n1((s.w * 5) / main.w0) : s.w}
                    vectorEffect={fixed(i) ? "non-scaling-stroke" : undefined}
                />
            ))}
        </g>
    );
}

function Wood({ seg }: { seg: Seg }) {
    const { id, limbs, crown, gutter, rim } = seg;
    const order = limbs.map((limb, i) => [limb, i] as const).reverse();
    return (
        <>
            {order.map(([limb, i]) =>
                limb.outline && !gutter(i) ? (
                    <g key={i} mask={`url(#${id}-m${i})`}>
                        <use
                            href={`#${id}-o${i}`}
                            fill={crown ? `url(#${id}-join-rim)` : "var(--hero-wood-rim)"}
                            transform={rim(limb)}
                        />
                        <use href={`#${id}-o${i}`} fill={`url(#${id}-${crown && i === 0 ? "join-grain" : "grain"})`} />
                    </g>
                ) : (
                    strokedLimb(seg, limb, i)
                ),
            )}
        </>
    );
}

function Heart({ seg }: { seg: Seg }) {
    const { id, limbs, main, mobile, crown, gutter, fixed, gutterClip, step } = seg;
    return (
        <>
            <g fill="none" stroke={crown || mobile ? `url(#${id}-join-heart)` : WOOD_HEART} strokeLinecap="round">
                {limbs.map((limb, i) => (
                    <g
                        key={i}
                        className={gutter(i) ? undefined : "seg-grows"}
                        clipPath={gutterClip(i)}
                        style={timing(limb)}
                    >
                        {limb.steps.map((s, k) => (
                            <use
                                key={k}
                                href={step(limb, i, k)}
                                strokeWidth={n1(fixed(i) ? (s.w * 2) / main.w0 : s.w * HEART[limb.depth])}
                                vectorEffect={fixed(i) ? "non-scaling-stroke" : undefined}
                            />
                        ))}
                    </g>
                ))}
            </g>
        </>
    );
}

export function SegmentDrawing({ name, crossing = false }: { name: SegmentName; crossing?: boolean }) {
    const { id, viewBox, limbs, buds, flowers } = crossing ? CROSSINGS[name as FeatureName] : BUILT[name];
    const h = crossing ? CROSSING_H : SEGMENTS[name].h;
    const leaf = FOLIAGE[name];
    const mobile = crossing || name.endsWith("-mobile");
    const crown = name === "finale" || name === "finale-mobile";
    const main = limbs[0];
    const seg = segmentParts({ name, id, h, limbs, mobile, crown });

    return (
        <>
            <svg
                className="bough-seg"
                viewBox={viewBox}
                preserveAspectRatio={mobile ? "xMinYMin meet" : "xMidYMin meet"}
                focusable="false"
            >
                <SegmentDefs seg={seg} leaf={leaf} />

                <HaloStrokes seg={seg} />

                <Wood seg={seg} />

                <Heart seg={seg} />

                {buds.map((bud) => (
                    <g key={`${bud.x},${bud.y}`} className="seg-bud" style={span(bud.at, bud.at + 260)}>
                        <use href={`#${id}-bud`} x={bud.x} y={bud.y} />
                    </g>
                ))}

                {flowers.map((f, k) => (
                    <g key={`${f.x},${f.y}`} transform={`translate(${f.x} ${f.y}) rotate(${f.rot})`}>
                        <g className="seg-flower" style={span(f.at, f.at + 300)}>
                            <use
                                href={`#${id}-ume${leaf === "maple" && k % 3 === 1 ? "-b" : ""}`}
                                x={n1(-f.size * 0.8)}
                                y={n1(-f.size * 0.8)}
                                width={n1(f.size * 1.6)}
                                height={n1(f.size * 1.6)}
                            />
                        </g>
                    </g>
                ))}

                {!mobile && (
                    <g
                        className="seg-ember"
                        fill="var(--hero-ember)"
                        style={{ ...timing(main), offsetPath: `path("${main.spine}")` }}
                    >
                        <EmberCore />
                    </g>
                )}
            </svg>
        </>
    );
}
