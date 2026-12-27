import type { ReactNode } from "react";

import { cssVars, n1, polyline, pt, type Pt } from "~/lib/geometry";

const WIDTH = 400;
const HEIGHT = 464;
const SAMPLES = 24;
const SEAM = 3;

type Hue = "amber" | "rose";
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

const ROOT_RUNNER: Curve = [
    [18, 444],
    [30, 458],
    [56, 456],
    [70, 442],
];
const ROOT_TAIL: Curve = [
    [70, 442],
    [90, 424],
    [150, 432],
    [180, 404],
];
const LOWER_TWIST: Curve = [
    [180, 404],
    [198, 388],
    [218, 373],
    [218, 350],
];
const UPPER_TWIST: Curve = [
    [218, 350],
    [218, 334],
    [208, 324],
    [196, 314],
];
const TWIST_TO_LIMB: Curve = [
    [196, 314],
    [178, 299],
    [154, 288],
    [128, 277],
];
const LOWER_LIMB: Curve = [
    [128, 277],
    [78, 250],
    [19, 230],
    [19, 168],
];
const UPPER_LIMB: Curve = [
    [19, 168],
    [19, 122],
    [36, 100],
    [64, 78],
];

const LOWER_LEAVES: readonly Leaf[] = [
    { at: [96, 260], turn: 158, size: 52 },
    { at: [62, 240], turn: -14, size: 46, flip: true },
];
const LOWER_TENDRILS: readonly Tendril[] = [{ at: [120, 273], d: "C120,294 104,308 90,303C79,298 83,285 93,289" }];
const UPPER_LEAVES: readonly Leaf[] = [{ at: [20, 150], turn: -134, size: 36, flip: true }];
// Ends under the button's gem: the button is 62% of the drawing, centred at y=170.
const GEM_BRANCH = "M19,158C30,138 50,138 58,154S68,170 78,170";
const GEM_TWIG = "M48,143C52,132 64,132 63,140C62,145 56,143 58,139";
const ROOTLETS = ["M42,454C40,461 33,462 30,458", "M96,433C92,443 84,444 82,439"];
const BLOOM = { at: [64, 78] as Pt, turn: 46 };

const smooth = (v: number) => {
    const x = Math.max(0, Math.min(1, v));
    return x * x * (3 - 2 * x);
};
const share = (v: number) => Math.round(v * 1000) / 1000;
const gap = (p: Pt, q: Pt) => Math.sqrt((q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2);

interface Node {
    at: Pt;
    normal: Pt;
    t: number;
    half: number;
}

function sample([a, b, c, d]: Curve): Pick<Node, "at" | "normal">[] {
    return Array.from({ length: SAMPLES + 1 }, (_, i) => {
        const t = i / SAMPLES;
        const u = 1 - t;
        const on = (k: 0 | 1) => u ** 3 * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t ** 3 * d[k];
        const run = (k: 0 | 1) => u * u * (b[k] - a[k]) + 2 * u * t * (c[k] - b[k]) + t * t * (d[k] - c[k]);
        const [dx, dy] = [run(0), run(1)];
        const length = Math.sqrt(dx * dx + dy * dy);
        return { at: [on(0), on(1)], normal: [-dy / length, dx / length] };
    });
}

function growStem(curves: readonly Curve[]): Node[][] {
    const sampled = curves.map(sample);
    const steps = sampled.map((nodes) => nodes.map(({ at }, i) => (i ? gap(nodes[i - 1].at, at) : 0)));
    const total = steps.flat().reduce((sum, step) => sum + step, 0);
    let run = 0;
    return sampled.map((nodes, k) =>
        nodes.map((node, i) => {
            run += steps[k][i];
            const t = run / total;
            return { ...node, t, half: (0.6 + 4.7 * smooth(t / 0.24)) * (1 - 0.5 * t) };
        }),
    );
}

const [RUNNER, ROOT, TWIST_LOW, TWIST_HIGH, TWIST_OUT, LOWER, UPPER] = growStem([
    ROOT_RUNNER,
    ROOT_TAIL,
    LOWER_TWIST,
    UPPER_TWIST,
    TWIST_TO_LIMB,
    LOWER_LIMB,
    UPPER_LIMB,
]);

function ribbon(nodes: readonly Node[], from: number, to: number): string {
    const edge = (side: number) =>
        nodes.map(({ at: [x, y], normal: [nx, ny], half }): Pt => [n2(x + nx * half * side), n2(y + ny * half * side)]);
    return `M${[...edge(from), ...edge(to).reverse()].map((p) => p.join(",")).join("L")}Z`;
}

const n2 = (v: number) => Math.round(v * 100) / 100;

const whenStemReaches = (nodes: readonly Node[], at: Pt) =>
    share(nodes.reduce((best, node) => (gap(node.at, at) < gap(best.at, at) ? node : best)).t);

// Stem share to clock share: growth sets off fast and settles. Each path stays linear so the joints never stall.
const when = (t: number) => share(1 - (1 - Math.min(1, t)) ** 0.625);
const timing = (t0: number, t1: number) => cssVars({ "--t0": when(t0), "--t1": when(t1) });

function Stem({
    id,
    hue,
    nodes,
    over,
}: {
    id: string;
    hue: Hue;
    nodes: readonly Node[];
    over?: readonly [number, number];
}) {
    const [first, last] = [nodes[0], nodes[nodes.length - 1]];
    const mask = `ff-reveal-${id}-${hue}`;
    return (
        <>
            <mask
                id={mask}
                className="ff-reveal"
                maskUnits="userSpaceOnUse"
                x="-20"
                y="-20"
                width={WIDTH + 40}
                height={HEIGHT + 40}
            >
                <path
                    className="ff-grow"
                    d={polyline(nodes.map(({ at }) => at))}
                    pathLength={1}
                    strokeWidth={n1(2.6 * Math.max(...nodes.map(({ half }) => half)))}
                    style={timing(first.t, last.t)}
                />
            </mask>
            <g mask={`url(#${mask})`}>
                {over && <path className="ff-shade" d={ribbon(nodes.slice(...over), -1.3, 1.3)} />}
                <path d={ribbon(nodes, -1, 1)} fill={`url(#ff-stem-${hue})`} />
                <path className="ff-dusk" d={ribbon(nodes, -1, -0.3)} />
                <path className="ff-lit" d={ribbon(nodes, 0.3, 0.72)} />
            </g>
        </>
    );
}

function Leaves({ nodes, leaves }: { nodes: readonly Node[]; leaves: readonly Leaf[] }) {
    return leaves.map(({ at, turn, size: s, flip }) => {
        const tip = pt(s, -s * 0.1);
        const spine = `M0,0C${pt(s * 0.3, -s * 0.16)} ${pt(s * 0.66, -s * 0.16)} ${tip}`;
        return (
            <g key={turn} transform={`translate(${pt(...at)})rotate(${turn})${flip ? "scale(1 -1)" : ""}`}>
                <g className="ff-leaf" style={cssVars({ "--t0": when(whenStemReaches(nodes, at)) })}>
                    <path
                        d={`M0,0C${pt(s * 0.14, -s * 0.36)} ${pt(s * 0.6, -s * 0.44)} ${tip}C${pt(s * 0.74, s * 0.16)} ${pt(s * 0.28, s * 0.2)} 0,0Z`}
                        fill="url(#ff-leaf)"
                    />
                    <path
                        className="ff-leaf-fold"
                        d={`${spine}C${pt(s * 0.74, s * 0.16)} ${pt(s * 0.28, s * 0.2)} 0,0Z`}
                    />
                    <path className="ff-vein" d={spine} />
                </g>
            </g>
        );
    });
}

function petal(length: number, girth: number, outwardLean: number): string {
    const tip = pt(outwardLean, -length);
    return `M0,0C${pt(-girth, -length * 0.24)} ${pt(-girth * 0.95 + outwardLean * 0.3, -length * 0.76)} ${tip}C${pt(girth * 0.95 + outwardLean * 0.3, -length * 0.76)} ${pt(girth, -length * 0.24)} 0,0Z`;
}

type Tone = "back" | "front" | "heart";

const pair = (turn: number, length: number, girth: number, lean: number, tone: Tone) =>
    [-1, 1].map((side) => ({ turn: turn * side, length, girth, lean: lean * side, tone }));

const PETALS = [
    ...pair(18, 72, 18, 5, "back"),
    ...pair(68, 50, 15, 14, "back"),
    ...pair(44, 63, 19, 13, "front"),
    { turn: 0, length: 75, girth: 19, lean: 0, tone: "front" as const },
    ...pair(22, 57, 16, 8, "front"),
    { turn: 0, length: 50, girth: 12, lean: 0, tone: "heart" as const },
];

const STAMENS = [-34, -17, 0, 17, 34];

function Head({ hue }: { hue: Hue }) {
    return (
        <>
            <defs>
                <radialGradient id={`ff-halo-${hue}`}>
                    <stop offset="0" stopColor="var(--ff-tone)" stopOpacity=".26" />
                    <stop offset=".5" stopColor="var(--ff-tone)" stopOpacity=".08" />
                    <stop offset="1" stopColor="var(--ff-tone)" stopOpacity="0" />
                </radialGradient>
                {(["back", "front", "heart"] as const).map((tone) => (
                    <linearGradient key={tone} id={`ff-${tone}-${hue}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stopColor={`var(--ff-${tone}-tip)`} />
                        <stop offset="1" stopColor={`var(--ff-${tone}-base)`} />
                    </linearGradient>
                ))}
            </defs>
            <g transform={`translate(${pt(...BLOOM.at)})rotate(${BLOOM.turn})`}>
                <circle className="ff-halo" cy="-36" r="74" fill={`url(#ff-halo-${hue})`} />
                {PETALS.map(({ turn, length, girth, lean, tone }, i) => (
                    <g key={i} className="ff-petal" style={cssVars({ "--a": `${turn}deg`, "--i": i })}>
                        <path
                            className={`ff-${tone}`}
                            d={petal(length, girth, lean)}
                            fill={`url(#ff-${tone}-${hue})`}
                        />
                        <path
                            className="ff-vein"
                            d={`M0,-14Q0,${n1(-length * 0.5)} ${pt(lean * 0.8, -length * 0.84)}`}
                        />
                    </g>
                ))}
                {STAMENS.map((turn, i) => (
                    <g key={turn} className="ff-petal" style={cssVars({ "--a": `${turn}deg`, "--i": 10 + i })}>
                        <path className="ff-filament" d="M0,-6V-29" />
                        <circle className="ff-pollen" cy="-30" r="1.7" />
                    </g>
                ))}
                <path
                    className="ff-calyx"
                    d="M0,6C-7,5 -9.5,-1 -9,-8C-5,-5 5,-5 9,-8C9.5,-1 7,5 0,6Z"
                    fill={`url(#ff-stem-${hue})`}
                />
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
                "--lag": `${lag}s`,
            })}
        >
            {children}
        </span>
    );
}

function Plant({ hue }: { hue: Hue }) {
    return (
        <span className={`ff-plant ff-${hue}`}>
            <Bend at={LOWER_LIMB[0]} sway={0.8} lag={0}>
                <Sheet>
                    {LOWER_TENDRILS.map(({ at, d }) => {
                        const t = whenStemReaches(LOWER, at);
                        return (
                            <path
                                key={d}
                                className="ff-grow ff-tendril"
                                d={`M${pt(...at)}${d}`}
                                pathLength={1}
                                stroke={`url(#ff-stem-${hue})`}
                                style={timing(t, t + 0.3)}
                            />
                        );
                    })}
                    <Leaves nodes={LOWER} leaves={LOWER_LEAVES} />
                    <Stem id="lower" hue={hue} nodes={[...TWIST_OUT.slice(-SEAM), ...LOWER]} />
                </Sheet>
                <Bend at={UPPER_LIMB[0]} sway={1.5} lag={-6.9}>
                    <Sheet>
                        <Leaves nodes={UPPER} leaves={UPPER_LEAVES} />
                        <Stem id="upper" hue={hue} nodes={[...LOWER.slice(-SEAM), ...UPPER]} />
                    </Sheet>
                    <Bend at={BLOOM.at} sway={3.4} lag={-6}>
                        <Sheet>
                            <Head hue={hue} />
                        </Sheet>
                    </Bend>
                </Bend>
            </Bend>
        </span>
    );
}

function Offshoot({ hue, d, at, thin }: { hue: Hue; d: string; at: number; thin?: boolean }) {
    return (
        <path
            className={thin ? "ff-grow ff-tendril" : "ff-grow ff-branch"}
            d={d}
            pathLength={1}
            stroke={`url(#ff-stem-${hue})`}
            style={timing(at, at + 0.2)}
        />
    );
}

// Drawn on the still sheet so the gem end never sways off the button.
function Offshoots({ hue }: { hue: Hue }) {
    const fork = whenStemReaches(LOWER, UPPER_LIMB[0]);
    return (
        <>
            <Offshoot hue={hue} d={GEM_BRANCH} at={fork} />
            <Offshoot hue={hue} d={GEM_TWIG} at={fork + 0.1} thin />
            {ROOTLETS.map((d) => (
                <Offshoot key={d} hue={hue} d={d} at={0.1} thin />
            ))}
        </>
    );
}

const Mirrored = ({ children }: { children: ReactNode }) => (
    <g transform={`translate(${WIDTH} 0)scale(-1 1)`}>{children}</g>
);

export function FinaleFlowersScene() {
    const low = [...RUNNER, ...ROOT, ...TWIST_LOW];
    const high = [...TWIST_LOW.slice(-SEAM), ...TWIST_HIGH, ...TWIST_OUT];
    return (
        <>
            <Sheet>
                <defs>
                    {(["amber", "rose"] as const).map((hue) => (
                        <linearGradient
                            key={hue}
                            id={`ff-stem-${hue}`}
                            gradientUnits="userSpaceOnUse"
                            x1="0"
                            y1={HEIGHT}
                            x2="0"
                            y2="60"
                        >
                            <stop offset="0" stopColor={`var(--ff-stem-${hue})`} />
                            <stop offset="1" stopColor={`var(--ff-neck-${hue})`} />
                        </linearGradient>
                    ))}
                    <linearGradient id="ff-leaf" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0" stopColor="var(--ff-leaf-base)" />
                        <stop offset="1" stopColor="var(--ff-leaf-tip)" />
                    </linearGradient>
                </defs>
                <Offshoots hue="amber" />
                <Stem id="low" hue="amber" nodes={low} />
                <Mirrored>
                    <Offshoots hue="rose" />
                    <Stem id="low" hue="rose" nodes={low} over={[2 * SAMPLES + 5, -8]} />
                    <Stem id="high" hue="rose" nodes={high} />
                </Mirrored>
                <Stem id="high" hue="amber" nodes={high} over={[8, SAMPLES + 10]} />
            </Sheet>
            <Plant hue="amber" />
            <Plant hue="rose" />
        </>
    );
}
