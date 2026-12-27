import { MistPuffs, type Puffs } from "./MistPuffs";
import { cssVars, n1, pair, pt, rng, smoothPath, smoothThrough, trace, yAt, type Pt } from "./loading-geometry";

const every = (points: readonly Pt[], stride: number) => points.filter((_, i) => i % stride === 0);

function ridge(points: readonly Pt[], crag: number, seed: number): string {
    const rand = rng(seed);
    const steep = (x: number) => 0.35 + Math.min(1, Math.abs(yAt(points, x + 12) - yAt(points, x - 12)) / 14);
    return `${smoothPath(every(points, 2).map(([x, y]) => [x, y + (rand() - 0.5) * crag * steep(x)]))}L1920,1080H0Z`;
}

type Crag = { peaks: readonly Peak[]; height: number };

function crest(keys: readonly Pt[], seed: number, rough: number, crag?: Crag): Pt[] {
    const rand = rng(seed);
    const lattice = Array.from({ length: 128 }, () => rand() - 0.5);
    const noise = (x: number, cell: number) => {
        const f = x / cell + 4;
        const i = Math.floor(f);
        const t = f - i;
        return lattice[i % 128] + (lattice[(i + 1) % 128] - lattice[i % 128]) * t * t * (3 - 2 * t);
    };
    const ridged = (x: number) => {
        const coarse = (1 - 2 * Math.abs(noise(x + 900, 92))) ** 2;
        return coarse * (1 + 0.6 * (1 - 2 * Math.abs(noise(x + 1300, 46))) ** 2) - 0.6;
    };
    const lift = (x: number, y: number) =>
        crag
            ? crag.height *
              ridged(x) *
              Math.min(1, Math.max(0, 690 - y) / 50, ...crag.peaks.map(([px]) => Math.abs(x - px) / 60))
            : 0;
    return smoothThrough(keys, 10).map(
        ([x, y]) => [x, y + rough * (noise(x, 52) + 0.4 * noise(x + 700, 19)) - lift(x, y)] as const,
    );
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
    const terrace = [40, 46, 24, 28, 12].map((w, i): Pt => [spine[5 - i][0] + w, spine[5 - i][1] - 6]);
    return {
        core: `${trace([...spine, ...terrace])}Z`,
        lit: `${smoothPath([...side(px - left, px), top])}${down}Z`,
        shade: `${smoothPath([...side(px, px + right).reverse(), top])}${down}Z`,
    };
}

function snowcap(points: readonly Pt[], line: number, deep: number, seed: number): string {
    const rand = rng(seed);
    const hem: Pt[] = [];
    for (let x = -10; x <= 1930; x += 14 + rand() * 14) {
        const y = yAt(points, x);
        const steep = Math.abs(yAt(points, x + 14) - yAt(points, x - 14)) / 28;
        const height = Math.min(1, Math.max(0, (line - y) / 110));
        hem.push([x, y - 6 * (1 - height) + deep * height * Math.max(0.06, 1 - steep * 0.62) * (0.35 + rand() * 1.1)]);
    }
    return `${smoothPath(hem, true)}V0H-10Z`;
}

type Wear = { gap: number; size: number; floor: number };

function gullies(points: readonly Pt[], { gap, size, floor }: Wear, seed: number): string {
    const rand = rng(seed);
    let d = "";
    for (let from = 6; from < 1914; from += gap * (0.4 + rand() * 1.2)) {
        const crestY = yAt(points, from);
        const slope = (yAt(points, from + 26) - yAt(points, from - 26)) / 52;
        const room = floor - crestY;
        const start = crestY + 1 + (rand() < 0.5 ? 0 : rand() * room * 0.5);
        const fall = room * (0.2 + rand() * 0.55) * Math.min(1, 0.2 + Math.abs(slope) * 1.4);
        if (fall < 9) continue;
        const width = size * (0.5 + rand() * 0.8) * (slope > 0 ? 1.25 : 0.8);
        let x = from + slope * 0.6 * (start - crestY);
        const spine = [0, 0.2, 0.42, 0.7, 1].map((t, i): Pt => {
            x += i ? slope * 0.13 * fall + (rand() - 0.5) * width : 0;
            return [Math.round(x), Math.round(start + fall * t)];
        });
        const [, a, b, c] = spine;
        d += `${trace([...spine, [c[0] + Math.round(width * 0.7), c[1]], [b[0] + Math.round(width), b[1] + 2], [a[0] + Math.round(width * 0.4), a[1]]])}Z`;
    }
    return d;
}

type Peak = readonly [x: number, left: number, right: number, drop: number, lean: number];
const allFaces = (points: readonly Pt[], peaks: readonly Peak[], seed: number) =>
    peaks.map((peak, i) => faces(points, peak, seed + i));

const DISTANT_PEAKS: readonly Peak[] = [
    [420, 96, 110, 100, 16],
    [1090, 96, 110, 90, 14],
    [1760, 120, 120, 70, 14],
];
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
    { peaks: DISTANT_PEAKS, height: 7 },
);
const DISTANT_FACES = allFaces(DISTANT, DISTANT_PEAKS, 31);
const DISTANT_WEAR = gullies(DISTANT, { gap: 15, size: 4, floor: 740 }, 131);

const FAR_PEAKS: readonly Peak[] = [
    [240, 170, 150, 170, 34],
    [1010, 140, 150, 130, 26],
    [1700, 250, 200, 300, 50],
];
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
    { peaks: FAR_PEAKS, height: 11 },
);
const FAR_FACES = allFaces(FAR, FAR_PEAKS, 41);
const FAR_WEAR =
    gullies(FAR, { gap: 34, size: 13, floor: 800 }, 141) + gullies(FAR, { gap: 13, size: 5, floor: 790 }, 241);

const FAR_SNOW = snowcap(FAR, 628, 76, 351);
const DISTANT_SNOW = snowcap(DISTANT, 652, 34, 352);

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

function treeline(points: readonly Pt[], size: number, pines: number, seed: number) {
    const [from, to, drop] = [-10, 1930, 2];
    const rand = rng(seed);
    const at = (x: number) => n1(yAt(points, x) + drop);
    let x = from;
    let y = at(x);
    let d = "";
    while (x < to) {
        const pine = rand() < pines;
        const w = n1(size * (pine ? 0.8 : 0.6 + rand() * rand() * 1.3));
        const next = at(x + w);
        const tree: Tree = [x, y, w, n1(next - y)];
        d += pine ? conifer(tree, size * (1.1 + rand() * 0.8)) : broadleaf(tree, w * (0.45 + rand() * 0.3) + 3);
        x = n1(x + w);
        y = next;
    }
    return `M${from},1080V${at(from)}${d}V1080Z`;
}

const WOODS = treeline(MID_FAR, 12, 0.26, 29);
const FOOTHILLS = smoothThrough(
    [
        [-20, 720],
        [150, 700],
        [270, 672],
        [370, 682],
        [470, 712],
        [580, 716],
        [690, 694],
        [780, 716],
        [900, 760],
        [1080, 768],
        [1190, 734],
        [1290, 704],
        [1380, 700],
        [1480, 690],
        [1600, 700],
        [1940, 720],
    ],
    10,
);
const FOOTWOODS = treeline(FOOTHILLS, 9, 0.4, 37);

const FOOT_ROWS = [
    "translate(-60 14) scale(1.04 1)",
    "translate(-24 31) scale(1.02 1)",
    "translate(-90 52) scale(1.06 1)",
];

const PINES = (() => {
    const rand = rng(43);
    let d = "";
    for (const [from, count] of [
        [262, 7],
        [398, 8],
        [660, 9],
        [1150, 7],
        [1268, 9],
        [1392, 7],
        [1840, 6],
    ]) {
        let x = from;
        for (let i = 0; i < count; i++) {
            const h = 12 + rand() * rand() * 30;
            const w = n1(h * (0.5 + rand() * 0.2));
            const y = yAt(MID_FAR, x) + 5 + rand() * 9;
            d += `M${pt(x, y)}${conifer([x, y, w, 0], n1(h))}Z`;
            x += w * (0.4 + rand() * rand() * 2.4);
        }
    }
    return d;
})();
const HILL_GROVES = (
    [
        [286, 24, 0.24],
        [352, 34, 0.28],
        [428, 26, 0.25],
        [482, 44, 0.3],
        [708, 26, 0.24],
        [764, 58, 0.27],
        [846, 74, 0.24],
        [1170, 26, 0.22],
        [1262, 24, 0.24],
        [1322, 46, 0.29],
        [1392, 30, 0.25],
        [1440, 66, 0.3],
        [1846, 34, 0.28],
    ] as const
).map(
    ([x, drop, scale], i) => `translate(${x} ${n1(yAt(MID_FAR, x) + drop)}) scale(${i % 2 ? -scale : scale} ${scale})`,
);
const WOOD_ROWS = [
    "translate(-70 17) scale(1.05 1)",
    "translate(-20 38) scale(1.03 1)",
    "translate(-120 64) scale(1.1 1)",
];
const MIST_PUFFS: Puffs = [
    [240, 62, 340, 28],
    [760, 70, 360, 32],
    [1260, 70, 340, 32],
    [1720, 60, 320, 26],
];

const FOG_DISTANT: Puffs = [
    [90, 676, 260, 58],
    [560, 664, 330, 62],
    [800, 676, 280, 52],
    [1270, 672, 320, 60],
    [1420, 680, 240, 50],
];
const FOG_FAR: Puffs = [
    [420, 716, 260, 54],
    [680, 740, 360, 62],
    [1250, 732, 340, 60],
    [1500, 724, 230, 44],
    [1860, 716, 200, 48],
    [70, 716, 220, 46],
];
const FOG_MID: Puffs = [
    [570, 804, 330, 46],
    [1110, 822, 380, 44],
    [840, 836, 300, 30],
    [1780, 776, 260, 44],
];
const Fog = ({ puffs }: { puffs: Puffs }) => (
    <g className="ls-fog">
        <MistPuffs puffs={puffs} fill="url(#ls-fog)" />
    </g>
);

const SHAFTS: readonly (readonly [x: number, y: number, half: number])[] = [
    [90, 760, 190],
    [370, 860, 130],
    [690, 840, 180],
];
const SHAFT_TIERS = [1, 0.87, 0.74, 0.61, 0.48, 0.35, 0.22].map((k) =>
    SHAFTS.map(([x, y, half]) => `M560,300L${pt(x - half * k, y)}H${n1(x + half * k)}Z`).join(""),
);

const Contact = ({ href }: { href: string }) => (
    <g fill="var(--loading-mountain-near)">
        {[-19, -15, -11.5, -8.5, -6, -4, -2].map((y) => (
            <use key={y} href={href} y={y} opacity=".03" />
        ))}
    </g>
);
const Wear = ({ id, d }: { id: string; d: string }) => (
    <>
        <defs>
            <path id={id} d={d} />
        </defs>
        <use href={`#${id}`} fill="url(#ls-gully)" />
        <use className="ls-key" href={`#${id}`} x="-2.2" y="-.6" fill="url(#ls-gully-lit)" />
    </>
);
const facePaths = <K extends "lit" | "shade" | "core">(faces: readonly Record<K, string>[], side: K) =>
    faces.map((f) => <path key={f[side]} d={f[side]} />);

export function LoadingMountains() {
    return (
        <>
            <div className="ls-layer ls-par ls-par-far">
                <svg className="ls-layer" viewBox="0 0 1920 1080">
                    <defs>
                        <path id="ls-distant-ridge" d={ridge(DISTANT, 3, 51)} />
                        <path id="ls-far-ridge" d={ridge(FAR, 5, 52)} />
                        <path id="ls-midfar-ridge" d={ridge(MID_FAR, 0, 53)} />
                        <path id="ls-woods" d={WOODS} />
                        <g id="ls-far-lit">{facePaths(FAR_FACES, "lit")}</g>
                        <g id="ls-far-shade">{facePaths(FAR_FACES, "shade")}</g>
                        <path id="ls-footwoods" d={FOOTWOODS} />
                        <path id="ls-pines" d={PINES} />
                        <clipPath id="ls-far-clip">
                            <use href="#ls-far-ridge" />
                        </clipPath>
                        <clipPath id="ls-distant-clip">
                            <use href="#ls-distant-ridge" />
                        </clipPath>
                    </defs>
                    <use href="#ls-distant-ridge" fill="url(#ls-distant)" />
                    <g clipPath="url(#ls-distant-clip)">
                        <path className="ls-winter" d={DISTANT_SNOW} fill="var(--ls-snow)" opacity=".42" />
                        <g className="ls-key" fill="url(#ls-face-lit)" opacity=".7">
                            {facePaths(DISTANT_FACES, "lit")}
                        </g>
                        <g fill="url(#ls-face-shade)" opacity=".6">
                            {facePaths(DISTANT_FACES, "shade")}
                        </g>
                        <g opacity=".6">
                            <Wear id="ls-distant-wear" d={DISTANT_WEAR} />
                        </g>
                        <Contact href="#ls-far-ridge" />
                    </g>
                    <use className="ls-key" href="#ls-distant-ridge" fill="url(#ls-moonlight)" opacity=".6" />
                    <g transform={`translate(420 ${n1(yAt(DISTANT, 420) + 1)})`}>
                        <path d={SHRINE} fill="var(--ls-shrine)" />
                        <circle cy="-9" r="7" fill="url(#ls-bulb-glow)" />
                        <circle cy="-9" r="1.4" fill="var(--loading-flame-mid)" />
                    </g>
                    <Fog puffs={FOG_DISTANT} />
                    <g className="ls-key">
                        <g className="ls-key-move ls-shafts" fill="url(#ls-shaft)">
                            {SHAFT_TIERS.map((d) => (
                                <path key={d} d={d} />
                            ))}
                        </g>
                    </g>
                    <use href="#ls-far-ridge" fill="url(#mountain-back-1)" />
                    <g clipPath="url(#ls-far-clip)">
                        <path className="ls-winter" d={FAR_SNOW} fill="var(--ls-snow)" opacity=".72" />
                        <use href="#ls-far-shade" fill="url(#ls-face-shade)" />
                        <use className="ls-key" href="#ls-far-lit" fill="url(#ls-face-lit)" />
                        <g className="ls-winter">
                            <use href="#ls-far-lit" fill="url(#ls-snow-face)" />
                            <use href="#ls-far-shade" fill="url(#ls-snow-lee)" />
                        </g>
                        <g fill="url(#ls-strata-shade)">{facePaths(FAR_FACES, "core")}</g>
                        <Wear id="ls-far-wear" d={FAR_WEAR} />
                    </g>
                    <use className="ls-key" href="#ls-far-ridge" fill="url(#ls-moonlight)" opacity=".8" />
                    <g className="ls-crowns">
                        <use href="#ls-footwoods" fill="url(#ls-foothill)" />
                        {FOOT_ROWS.map((at) => (
                            <g key={at} transform={at}>
                                <use href="#ls-footwoods" y="-1.4" fill="var(--loading-rim)" opacity=".1" />
                                <use href="#ls-footwoods" fill="url(#ls-foothill)" />
                            </g>
                        ))}
                    </g>
                    <Contact href="#ls-midfar-ridge" />
                    <Fog puffs={FOG_FAR} />
                    <g className="ls-crowns">
                        <use href="#ls-woods" x="-1.2" y="-.8" fill="var(--ls-wood-rim)" />
                        <use href="#ls-woods" fill="url(#mountain-back-2)" />
                        <use href="#ls-pines" x="-1.2" y="-.6" fill="var(--ls-wood-rim)" />
                        <use href="#ls-pines" fill="url(#mountain-back-2)" />
                    </g>
                    <use href="#ls-midfar-ridge" fill="url(#mountain-back-2)" />
                    <use className="ls-key" href="#ls-midfar-ridge" fill="url(#ls-moonlight)" opacity=".7" />
                    <use className="ls-winter" href="#ls-midfar-ridge" fill="url(#ls-snow-hill)" />
                    <g className="ls-crowns" fill="var(--loading-mountain-near)">
                        {WOOD_ROWS.map((at) => (
                            <use key={at} href="#ls-woods" transform={at} opacity=".3" />
                        ))}
                    </g>
                    <g className="ls-crowns" opacity=".5">
                        {HILL_GROVES.map((at) => (
                            <use key={at} href="#ls-grove" transform={at} />
                        ))}
                    </g>
                    <Fog puffs={FOG_MID} />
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
