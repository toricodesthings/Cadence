import type { ReactNode } from "react";

import { cssVars, n1, pt, type Pt } from "~/lib/geometry";

const WIDTH = 400;
const HEIGHT = 460;
const STEPS = 4;

type Curve = readonly [Pt, Pt, Pt, Pt];

interface Leaf {
    at: Pt;
    turn: number;
    size: number;
    flip?: boolean;
}

interface Tendril {
    at: Pt;
    d: string;
}

interface Bloom {
    at: Pt;
    turn: number;
    size: number;
}

interface Plant {
    id: "amber" | "rose";
    lag: number;
    stem: readonly [
        rootTail: Curve,
        lowerTwist: Curve,
        upperTwist: Curve,
        twistToLimb: Curve,
        lowerLimb: Curve,
        upperLimb: Curve,
    ];
    low: { leaves: readonly Leaf[]; tendrils: readonly Tendril[] };
    high: { leaves: readonly Leaf[]; tendrils: readonly Tendril[] };
    bloom: Bloom;
}

const AMBER: Plant = {
    id: "amber",
    lag: 0,
    stem: [
        [
            [124, 438],
            [132, 456],
            [160, 454],
            [178, 434],
        ],
        [
            [178, 434],
            [196, 414],
            [214, 394],
            [214, 368],
        ],
        [
            [214, 368],
            [214, 350],
            [205, 340],
            [196, 328],
        ],
        [
            [196, 328],
            [180, 307],
            [154, 293],
            [128, 279],
        ],
        [
            [128, 279],
            [78, 252],
            [20, 232],
            [20, 172],
        ],
        [
            [20, 172],
            [20, 126],
            [36, 106],
            [64, 84],
        ],
    ],
    low: {
        leaves: [
            { at: [92, 260], turn: 158, size: 46 },
            { at: [58, 239], turn: -12, size: 40, flip: true },
        ],
        tendrils: [{ at: [112, 270], d: "C110,290 94,302 82,296C73,291 79,281 86,285" }],
    },
    high: { leaves: [{ at: [21, 154], turn: -112, size: 34, flip: true }], tendrils: [] },
    bloom: { at: [64, 84], turn: 47, size: 1 },
};

const ROSE: Plant = {
    id: "rose",
    lag: -0.7,
    stem: [
        [
            [286, 432],
            [268, 442],
            [240, 440],
            [222, 428],
        ],
        [
            [222, 428],
            [202, 414],
            [186, 394],
            [186, 368],
        ],
        [
            [186, 368],
            [186, 350],
            [195, 340],
            [205, 328],
        ],
        [
            [205, 328],
            [221, 307],
            [248, 295],
            [274, 280],
        ],
        [
            [274, 280],
            [322, 252],
            [381, 226],
            [381, 162],
        ],
        [
            [381, 162],
            [381, 114],
            [366, 92],
            [338, 70],
        ],
    ],
    low: {
        leaves: [
            { at: [306, 261], turn: 24, size: 44, flip: true },
            { at: [352, 224], turn: -166, size: 38 },
        ],
        tendrils: [],
    },
    high: {
        leaves: [{ at: [380, 146], turn: -66, size: 32 }],
        tendrils: [{ at: [380, 136], d: "C364,130 353,138 355,148C357,156 367,153 364,146" }],
    },
    bloom: { at: [338, 70], turn: -51, size: 0.94 },
};

const mix = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function cut([a, b, c, d]: Curve, t: number): [Curve, Curve] {
    const [ab, bc, cd] = [mix(a, b, t), mix(b, c, t), mix(c, d, t)];
    const [abc, bcd] = [mix(ab, bc, t), mix(bc, cd, t)];
    const mid = mix(abc, bcd, t);
    return [
        [a, ab, abc, mid],
        [mid, bcd, cd, d],
    ];
}

function pieces(curve: Curve): Curve[] {
    const out: Curve[] = [];
    let rest = curve;
    for (let left = STEPS; left > 1; left--) {
        const [head, tail] = cut(rest, 1 / left);
        out.push(head);
        rest = tail;
    }
    return [...out, rest];
}

const gap = (p: Pt, q: Pt) => Math.sqrt((q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2);

const span = ([a, b, c, d]: Curve) => (gap(a, d) + gap(a, b) + gap(b, c) + gap(c, d)) / 2;

const share = (v: number) => Math.round(v * 1000) / 1000;

function grow(stem: Plant["stem"]) {
    const cuts = stem.map(pieces);
    const total = cuts.flat().reduce((sum, c) => sum + span(c), 0);
    let run = 0;
    return cuts.map((curve) =>
        curve.map((c) => {
            const t0 = run / total;
            run += span(c);
            const [a, b, d, e] = c;
            return {
                d: `M${pt(...a)}C${pt(...b)} ${pt(...d)} ${pt(...e)}`,
                from: a,
                width: n1((5.4 - 2.8 * t0) * Math.min(1, 0.3 + t0 * 5)),
                t0: share(t0),
                t1: share(run / total),
            };
        }),
    );
}

type Strand = ReturnType<typeof grow>[number];

const whenStemReaches = (strand: Strand, at: Pt) =>
    strand.reduce((best, piece) => (gap(piece.from, at) < gap(best.from, at) ? piece : best)).t1;

function Stem({ id, strands, shade = false }: { id: Plant["id"]; strands: readonly Strand[]; shade?: boolean }) {
    const line = strands.flat();
    const layer = (kind: string, scale: number, shown = line) => (
        <g className={`ff-${kind}`} stroke={kind === "bark" ? `url(#ff-stem-${id})` : undefined}>
            {shown.map(({ d, width, t0, t1 }) => (
                <path
                    key={t0}
                    className="ff-grow"
                    d={d}
                    pathLength={1}
                    strokeWidth={n1(width * scale)}
                    style={cssVars({ "--t0": t0, "--t1": t1 })}
                />
            ))}
        </g>
    );
    return (
        <>
            {shade && layer("shade", 1.9, line.slice(2, 7))}
            {layer("bark", 1)}
            {layer("lit", 0.26)}
        </>
    );
}

function LeafShape({ at, turn, size: s, flip, t }: Leaf & { t: number }) {
    const tip = pt(s, -s * 0.08);
    return (
        <g transform={`translate(${pt(...at)})rotate(${turn})${flip ? "scale(1 -1)" : ""}`}>
            <g className="ff-leaf" style={cssVars({ "--t0": t })}>
                <path
                    d={`M0,0C${pt(s * 0.16, -s * 0.34)} ${pt(s * 0.62, -s * 0.4)} ${tip}C${pt(s * 0.74, s * 0.14)} ${pt(s * 0.28, s * 0.18)} 0,0Z`}
                    fill="url(#ff-leaf)"
                />
                <path className="ff-vein" d={`M0,0Q${pt(s * 0.42, -s * 0.16)} ${pt(s * 0.86, -s * 0.08)}`} />
            </g>
        </g>
    );
}

function Greens({ id, strand, leaves, tendrils }: { id: Plant["id"]; strand: Strand } & Plant["low"]) {
    return (
        <>
            {tendrils.map(({ at, d }) => (
                <path
                    key={d}
                    className="ff-grow ff-tendril"
                    d={`M${pt(...at)}${d}`}
                    pathLength={1}
                    stroke={`url(#ff-stem-${id})`}
                    style={cssVars({
                        "--t0": whenStemReaches(strand, at),
                        "--t1": share(whenStemReaches(strand, at) + 0.3),
                    })}
                />
            ))}
            {leaves.map((leaf) => (
                <LeafShape key={leaf.turn} {...leaf} t={whenStemReaches(strand, leaf.at)} />
            ))}
        </>
    );
}

function petal(length: number, girth: number, outwardLean: number): string {
    const tip = pt(outwardLean, -length);
    return `M0,0C${pt(-girth, -length * 0.22)} ${pt(-girth * 0.9 + outwardLean * 0.3, -length * 0.74)} ${tip}C${pt(girth * 0.9 + outwardLean * 0.3, -length * 0.7)} ${pt(girth, -length * 0.2)} 0,0Z`;
}

const PETALS: readonly {
    turn: number;
    length: number;
    girth: number;
    outwardLean: number;
    tone: "back" | "front" | "heart";
}[] = [
    { turn: -17, length: 70, girth: 18, outwardLean: -6, tone: "back" },
    { turn: 17, length: 70, girth: 18, outwardLean: 6, tone: "back" },
    { turn: -66, length: 50, girth: 14, outwardLean: -15, tone: "back" },
    { turn: 66, length: 50, girth: 14, outwardLean: 15, tone: "back" },
    { turn: -43, length: 62, girth: 19, outwardLean: -14, tone: "front" },
    { turn: 43, length: 62, girth: 19, outwardLean: 14, tone: "front" },
    { turn: 0, length: 73, girth: 19, outwardLean: 0, tone: "front" },
    { turn: -23, length: 57, girth: 16, outwardLean: -8, tone: "front" },
    { turn: 23, length: 57, girth: 16, outwardLean: 8, tone: "front" },
    { turn: 0, length: 50, girth: 11, outwardLean: 0, tone: "heart" },
];

function Head({ id, bloom: { at, turn, size } }: Pick<Plant, "id" | "bloom">) {
    return (
        <>
            <defs>
                <radialGradient id={`ff-halo-${id}`}>
                    <stop offset="0" stopColor="var(--ff-tone)" stopOpacity=".26" />
                    <stop offset=".5" stopColor="var(--ff-tone)" stopOpacity=".08" />
                    <stop offset="1" stopColor="var(--ff-tone)" stopOpacity="0" />
                </radialGradient>
                {(["back", "front", "heart"] as const).map((tone) => (
                    <linearGradient key={tone} id={`ff-${tone}-${id}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stopColor={`var(--ff-${tone}-tip)`} />
                        <stop offset="1" stopColor={`var(--ff-${tone}-base)`} />
                    </linearGradient>
                ))}
            </defs>
            <g transform={`translate(${pt(...at)})rotate(${turn})scale(${size})`}>
                <circle className="ff-halo" cy="-36" r="74" fill={`url(#ff-halo-${id})`} />
                {PETALS.map(({ turn: a, length, girth, outwardLean, tone }, i) => (
                    <g key={i} className="ff-petal" style={cssVars({ "--a": `${a}deg`, "--i": i })}>
                        <path
                            className={`ff-${tone}`}
                            d={petal(length, girth, outwardLean)}
                            fill={`url(#ff-${tone}-${id})`}
                        />
                        <path
                            className="ff-vein"
                            d={`M0,-8Q0,${n1(-length * 0.5)} ${pt(outwardLean * 0.8, -length * 0.84)}`}
                        />
                    </g>
                ))}
                <g className="ff-calyx">
                    <path
                        d="M0,5C-9,3 -13,-5 -13,-13C-7,-11 -3,-7 0,-1C3,-7 7,-11 13,-13C13,-5 9,3 0,5Z"
                        fill="url(#ff-leaf)"
                    />
                </g>
            </g>
        </>
    );
}

const Sheet = ({ children }: { children: ReactNode }) => (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} focusable="false">
        {children}
    </svg>
);

function Bend({ at: [x, y], sway, lag, children }: { at: Pt; sway: number; lag: number; children: ReactNode }) {
    return (
        <span
            className="ff-bend"
            style={cssVars({
                "--x": `${n1((x / WIDTH) * 100)}%`,
                "--y": `${n1((y / HEIGHT) * 100)}%`,
                "--sway": `${sway}deg`,
                "--lag": `${n1(lag)}s`,
            })}
        >
            {children}
        </span>
    );
}

function Limb({ plant: { id, lag, stem, low, high, bloom }, strands }: { plant: Plant; strands: readonly Strand[] }) {
    return (
        <span className={`ff-plant ff-${id}`}>
            <Bend at={stem[4][0]} sway={0.8} lag={lag}>
                <Sheet>
                    <Greens id={id} strand={strands[4]} {...low} />
                    <Stem id={id} strands={[strands[4]]} />
                </Sheet>
                <Bend at={stem[5][0]} sway={1.5} lag={lag - 6.9}>
                    <Sheet>
                        <Greens id={id} strand={strands[5]} {...high} />
                        <Stem id={id} strands={[strands[5]]} />
                    </Sheet>
                    <Bend at={bloom.at} sway={3.4} lag={lag - 6}>
                        <Sheet>
                            <Head id={id} bloom={bloom} />
                        </Sheet>
                    </Bend>
                </Bend>
            </Bend>
        </span>
    );
}

export function FinaleFlowersScene() {
    const amber = grow(AMBER.stem);
    const rose = grow(ROSE.stem);
    return (
        <>
            <Sheet>
                <defs>
                    {(["amber", "rose"] as const).map((id) => (
                        <linearGradient
                            key={id}
                            id={`ff-stem-${id}`}
                            gradientUnits="userSpaceOnUse"
                            x1="0"
                            y1={HEIGHT}
                            x2="0"
                            y2="60"
                        >
                            <stop offset="0" stopColor={`var(--ff-stem-${id})`} />
                            <stop offset="1" stopColor={`var(--ff-neck-${id})`} />
                        </linearGradient>
                    ))}
                    <linearGradient id="ff-leaf" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0" stopColor="var(--ff-leaf-base)" />
                        <stop offset="1" stopColor="var(--ff-leaf-tip)" />
                    </linearGradient>
                </defs>
                <Stem id="amber" strands={amber.slice(0, 2)} />
                <Stem id="rose" strands={rose.slice(0, 2)} shade />
                <Stem id="rose" strands={rose.slice(2, 4)} />
                <Stem id="amber" strands={amber.slice(2, 4)} shade />
            </Sheet>
            <Limb plant={AMBER} strands={amber} />
            <Limb plant={ROSE} strands={rose} />
        </>
    );
}
