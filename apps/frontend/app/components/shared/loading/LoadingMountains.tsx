import { MistPuffs } from "./MistPuffs";
import {
    cssVars,
    folds,
    ground,
    n1,
    pair,
    pt,
    risingEdges,
    rng,
    smoothPath,
    smoothThrough,
    trace,
    yAt,
    type Pt,
} from "./loading-geometry";

const every = (points: readonly Pt[], stride: number) => points.filter((_, i) => i % stride === 0);
const ridge = (points: readonly Pt[]) => ground(every(points, 5));

function crest(keys: readonly Pt[], seed: number, rough: number): Pt[] {
    const rand = rng(seed);
    const lattice = Array.from({ length: 128 }, () => rand() - 0.5);
    const noise = (x: number, cell: number) => {
        const f = x / cell + 4;
        const i = Math.floor(f);
        const t = f - i;
        return lattice[i % 128] + (lattice[(i + 1) % 128] - lattice[i % 128]) * t * t * (3 - 2 * t);
    };
    return smoothThrough(keys, 10).map(([x, y]) => [x, y + rough * (noise(x, 52) + 0.4 * noise(x + 700, 19))] as const);
}

function faces(points: readonly Pt[], [px, left, right, drop, lean]: Peak, seed: number) {
    const rand = rng(seed);
    const top: Pt = [px, yAt(points, px)];
    const spine: Pt[] = [top];
    for (let k = 1; k <= 5; k++) {
        const t = k / 5;
        spine.push([px + lean * t + (k % 2 ? 1 : -1) * (5 + rand() * 9) * (0.4 + t), top[1] + drop * t]);
    }
    const down = trace(spine).replace(/^M[^l]*/, "");
    const side = (from: number, to: number) => every(points, 5).filter(([x]) => x > from && x < to);
    return {
        lit: `${smoothPath([...side(px - left, px), top])}${down}Z`,
        shade: `${smoothPath([...side(px, px + right).reverse(), top])}${down}Z`,
    };
}

function ribs(points: readonly Pt[], [px, left, right, drop]: Peak, side: 1 | -1, seed: number): string {
    const rand = rng(seed);
    const reach = side === 1 ? left : right;
    let d = "";
    for (let u = side === 1 ? 0.12 : 0.24; u < 0.9; u += 0.2 + rand() * 0.14) {
        const x = px - side * reach * u;
        const y = yAt(points, x) + 3 + rand() * 12;
        const fall = drop * (0.8 - u * 0.35) * (0.7 + rand() * 0.5);
        const splay = -side * fall * (0.1 + u * 0.55);
        const spread = 16 + rand() * 26;
        const spine: Pt[] = [[x, y]];
        for (let k = 1; k <= 6; k++) {
            const t = k / 6;
            spine.push([x + splay * t + (k % 2 ? 1 : -1) * (2 + rand() * 6) * (0.3 + t), y + fall * t]);
        }
        const foot = side * spread;
        const back: Pt[] = [
            [x + splay * 0.85 + foot, y + fall * 0.8],
            [x + splay * 0.55 + foot * 0.42, y + fall * 0.56],
            [x + splay * 0.4 + foot * 0.5, y + fall * 0.4],
        ];
        d += `${trace([...spine, ...back])}Z`;
    }
    return d;
}

function core([px, , , drop, lean]: Peak, top: number): string {
    const at = (t: number, w: number): Pt => [px + lean * t + w, top + drop * t];
    return `${trace([at(0, 0), at(0.3, 12), at(0.36, 26), at(0.62, 24), at(0.7, 48), at(1, 40), at(1, 0)])}Z`;
}

type Peak = readonly [x: number, left: number, right: number, drop: number, lean: number];
const allFaces = (points: readonly Pt[], peaks: readonly Peak[], seed: number) =>
    peaks.map((peak, i) => faces(points, peak, seed + i));
const allRibs = (points: readonly Pt[], peaks: readonly Peak[], side: 1 | -1, seed: number) =>
    peaks.map((peak, i) => ribs(points, peak, side, seed + i)).join("");
const cores = (points: readonly Pt[], peaks: readonly Peak[]) =>
    peaks.map((peak) => core(peak, yAt(points, peak[0]))).join("");

const DISTANT = crest(
    [
        [-20, 668],
        [110, 640],
        [230, 655],
        [330, 612],
        [420, 562],
        [500, 598],
        [575, 584],
        [660, 622],
        [780, 646],
        [900, 630],
        [1010, 604],
        [1090, 572],
        [1160, 594],
        [1260, 634],
        [1380, 650],
        [1500, 624],
        [1600, 642],
        [1760, 614],
        [1940, 650],
    ],
    17,
    5,
);
const DISTANT_RIM = risingEdges(every(DISTANT, 5));
const DISTANT_PEAKS: readonly Peak[] = [
    [420, 96, 110, 100, 16],
    [1090, 96, 110, 90, 14],
    [1760, 120, 120, 70, 14],
];
const DISTANT_FACES = allFaces(DISTANT, DISTANT_PEAKS, 31);
const DISTANT_GULLIES = allRibs(DISTANT, DISTANT_PEAKS, 1, 131);
const DISTANT_SPURS = allRibs(DISTANT, DISTANT_PEAKS, -1, 231);

const FAR = crest(
    [
        [0, 640],
        [90, 598],
        [170, 564],
        [240, 548],
        [300, 574],
        [380, 636],
        [470, 668],
        [560, 692],
        [680, 706],
        [800, 690],
        [880, 644],
        [950, 604],
        [1010, 586],
        [1070, 608],
        [1150, 660],
        [1240, 702],
        [1330, 692],
        [1410, 650],
        [1470, 606],
        [1520, 560],
        [1556, 548],
        [1596, 498],
        [1640, 446],
        [1672, 420],
        [1700, 410],
        [1738, 436],
        [1776, 458],
        [1820, 512],
        [1868, 536],
        [1920, 590],
    ],
    19,
    9,
);
const FAR_PEAKS: readonly Peak[] = [
    [240, 170, 150, 170, 34],
    [1010, 140, 150, 130, 26],
    [1700, 250, 200, 300, 50],
];
const FAR_FACES = allFaces(FAR, FAR_PEAKS, 41);
const FAR_GULLIES = allRibs(FAR, FAR_PEAKS, 1, 141) + cores(FAR, FAR_PEAKS);
const FAR_SPURS = allRibs(FAR, FAR_PEAKS, -1, 241);

const MID_FAR = crest(
    [
        [0, 735],
        [120, 700],
        [230, 690],
        [340, 722],
        [460, 760],
        [600, 772],
        [720, 748],
        [820, 726],
        [900, 738],
        [1000, 770],
        [1120, 790],
        [1240, 776],
        [1360, 740],
        [1470, 700],
        [1560, 676],
        [1650, 690],
        [1760, 730],
        [1860, 720],
        [1920, 740],
    ],
    23,
    4,
);

const SHRINE =
    "M-9,0L-9,-4L-6,-4L-6,-14L-12.5,-14L-15,-15.5Q-9,-16.5 -6.5,-21L6.5,-21Q9,-16.5 15,-15.5L12.5,-14L6,-14L6,-4L9,-4L9,0Z" +
    "M-4.5,-21L-4.5,-28L-9.5,-28L-12,-29.3Q-6.5,-30.5 -4,-35L4,-35Q6.5,-30.5 12,-29.3L9.5,-28L4.5,-28L4.5,-21Z" +
    "M-0.6,-35L-0.6,-47L0.6,-47L0.6,-35Z";

type Tree = readonly [x: number, y: number, w: number, dy: number];
const broadleaf = ([, , w, dy]: Tree, h: number) => `c${pair(-w * 0.15, -h)} ${pair(w * 1.15, dy - h)} ${pair(w, dy)}`;
const conifer = ([, , w, dy]: Tree, h: number) =>
    trace([
        [0, 0],
        [w * 0.36, -h * 0.45],
        [w * 0.18, -h * 0.4],
        [w * 0.5, -h],
        [w * 0.82, dy - h * 0.4],
        [w * 0.64, dy - h * 0.45],
        [w, dy],
    ]).slice("M0,0".length);

function treeline(from: number, to: number, drop: number, size: number, pines: number, seed: number) {
    const rand = rng(seed);
    const at = (x: number) => n1(yAt(MID_FAR, x) + drop);
    let x = from;
    let y = at(x);
    let d = "";
    while (x < to) {
        const pine = rand() < pines;
        const w = n1(size * (pine ? 0.8 : 0.6 + rand() * rand() * 1.8));
        const next = at(x + w);
        const tree: Tree = [x, y, w, n1(next - y)];
        d += pine ? conifer(tree, size * (1.1 + rand() * 0.8)) : broadleaf(tree, w * (0.45 + rand() * 0.3) + 3);
        x = n1(x + w);
        y = next;
    }
    return { d, start: pt(from, at(from)), end: x };
}

const WOODS = (() => {
    const line = treeline(-10, 1930, 2, 12, 0.26, 29);
    const rand = rng(31);
    let groves = "";
    for (let g = 0; g < 38; g++) {
        const x = Math.round(g * 51 + rand() * 40);
        const drop = 12 + rand() * 58;
        const { d, start, end } = treeline(x, x + 14 + rand() * 38, drop, 10 + drop * 0.07, 0.3, 300 + g);
        groves += `M${start}${d}q${pair((x - end) / 2, 3)} ${pair(x - end, yAt(MID_FAR, x) - yAt(MID_FAR, end))}Z`;
    }
    return { line: `M-10,820V${line.start.split(",")[1]}${line.d}V820Z`, groves };
})();
const MID_FAR_FOLDS = folds(every(MID_FAR, 5), 105, 66, 1, 37, 900);

const MIST_PUFFS: readonly (readonly [number, number, number, number])[] = [
    [240, 62, 340, 28],
    [760, 70, 360, 32],
    [1260, 70, 340, 32],
    [1720, 60, 320, 26],
];

const VALLEY_AO = {
    fill: "none",
    stroke: "var(--loading-mountain-near)",
    strokeWidth: 18,
    opacity: 0.3,
    filter: "url(#ls-blur-far)",
};

const facePaths = <K extends "lit" | "shade">(faces: readonly Record<K, string>[], side: K) =>
    faces.map((f) => <path key={f[side]} d={f[side]} />);

export function LoadingMountains() {
    return (
        <>
            <div className="ls-layer ls-par ls-par-far">
                <svg className="ls-layer" viewBox="0 0 1920 1080">
                    <defs>
                        <path id="ls-distant-ridge" d={ridge(DISTANT)} />
                        <path id="ls-far-ridge" d={ridge(FAR)} />
                        <path id="ls-midfar-ridge" d={ridge(MID_FAR)} />
                        <path id="ls-woods" d={WOODS.line} />
                        <path id="ls-groves" d={WOODS.groves} />
                        <clipPath id="ls-distant-clip">
                            <use href="#ls-distant-ridge" />
                        </clipPath>
                    </defs>
                    <g filter="url(#ls-blur-distant)">
                        <use href="#ls-distant-ridge" fill="url(#ls-distant)" />
                        <g className="ls-key" fill="url(#ls-face-lit)" opacity=".6">
                            {facePaths(DISTANT_FACES, "lit")}
                        </g>
                        <g fill="url(#ls-face-shade)" opacity=".5">
                            {facePaths(DISTANT_FACES, "shade")}
                            <path d={DISTANT_GULLIES} />
                        </g>
                        <use className="ls-key" href="#ls-distant-ridge" fill="url(#ls-moonlight)" opacity=".6" />
                        <path className="ls-key" d={DISTANT_SPURS} fill="var(--loading-rim)" opacity=".06" />
                        <path
                            d={DISTANT_RIM}
                            fill="none"
                            stroke="var(--loading-rim)"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            opacity=".16"
                        />
                    </g>
                    <g transform={`translate(420 ${n1(yAt(DISTANT, 420) + 1)})`}>
                        <path d={SHRINE} fill="var(--ls-shrine)" />
                        <circle cy="-9" r="7" fill="url(#ls-bulb-glow)" />
                        <circle cy="-9" r="1.4" fill="var(--loading-flame-mid)" />
                    </g>
                    <rect y="540" width="1920" height="260" fill="url(#ls-haze-far)" />
                    <g clipPath="url(#ls-distant-clip)">
                        <use href="#ls-far-ridge" {...VALLEY_AO} />
                    </g>
                    <g filter="url(#ls-blur-ridge)">
                        <use href="#ls-far-ridge" fill="url(#mountain-back-1)" />
                        <g fill="url(#ls-face-shade)">{facePaths(FAR_FACES, "shade")}</g>
                        <g className="ls-key" fill="url(#ls-face-lit)">
                            {facePaths(FAR_FACES, "lit")}
                        </g>
                        <use className="ls-key" href="#ls-far-ridge" fill="url(#ls-moonlight)" opacity=".8" />
                        <g className="ls-winter" fill="url(#ls-snow-face)">
                            {facePaths(FAR_FACES, "lit")}
                            {FAR_FACES.map((f) => (
                                <path key={f.shade} d={f.shade} opacity=".4" />
                            ))}
                        </g>
                        <path d={FAR_GULLIES} fill="url(#ls-strata-shade)" />
                        <path className="ls-key" d={FAR_SPURS} fill="url(#ls-strata-lit)" />
                    </g>
                    <rect y="620" width="1920" height="240" fill="url(#ls-haze-near)" />
                    <use href="#ls-midfar-ridge" {...VALLEY_AO} />
                    <g filter="url(#ls-blur-midfar)">
                        <g className="ls-crowns">
                            <use href="#ls-woods" x="-1.4" y="-.5" fill="var(--loading-rim)" opacity=".14" />
                            <use href="#ls-woods" fill="url(#mountain-back-2)" />
                        </g>
                        <use href="#ls-midfar-ridge" fill="url(#mountain-back-2)" />
                        <path d={MID_FAR_FOLDS} fill="url(#ls-strata-shade)" opacity=".6" />
                        <use className="ls-key" href="#ls-midfar-ridge" fill="url(#ls-moonlight)" opacity=".7" />
                        <use className="ls-winter" href="#ls-midfar-ridge" fill="url(#ls-snow-hill)" />
                        <g className="ls-crowns" opacity=".5">
                            <use href="#ls-groves" x="-1.2" y="-1.6" fill="var(--ls-crown-lit)" />
                            <use href="#ls-groves" fill="var(--ls-canopy)" />
                        </g>
                    </g>
                </svg>
            </div>

            <div className="ls-mist ls-mist-far">
                <div className="ls-band" style={cssVars({ "--dur": "960s", "--delay": "-410s" })}>
                    <svg viewBox="0 0 3840 130" preserveAspectRatio="none">
                        <g id="ls-mist-far-tile">
                            <rect width="1920" height="130" fill="url(#ls-mist-v-far)" opacity=".16" />
                            <MistPuffs puffs={MIST_PUFFS} fill="url(#ls-mist-puff-far)" opacity=".14" />
                        </g>
                        <use href="#ls-mist-far-tile" x="-1920" />
                        <use href="#ls-mist-far-tile" x="1920" />
                        <use href="#ls-mist-far-tile" x="3840" />
                    </svg>
                </div>
            </div>
        </>
    );
}
