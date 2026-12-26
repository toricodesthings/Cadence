import { n1, pt, rng, yAt, type Pt } from "./geometry";
import { pair } from "./terrain";

export interface Species {
    id: string;
    shade: string;
    wood?: string;
    puffs: { leaf: string; rim: string }[];
}

interface Tree {
    id: string;
    x: number;
    b: number;
    h: number;
}

export interface Flora {
    feet: string[];
    trees: Tree[];
}

const TALL = 100;

const join = (parts: readonly string[]) => parts.join(" ").replaceAll(" -", "-");
const at = ([x, y]: Pt) => `M${pair(Math.round(x * TALL), Math.round(-y * TALL))}`;
const q = (...stops: Pt[]) => `q${join(stops.map(([x, y]) => pair(Math.round(x * TALL), Math.round(-y * TALL))))}`;

function puffs(stops: readonly Pt[], round: number, sweep: 0 | 1 = 1): string {
    const arcs = stops.slice(1).map(([x, y], i) => {
        const [dx, dy] = [(x - stops[i][0]) * TALL, (y - stops[i][1]) * TALL];
        const r = Math.round(Math.sqrt(dx * dx + dy * dy) * round);
        return `${r} ${r} 0 0${sweep}${pair(Math.round(dx), Math.round(-dy))}`;
    });
    return `a${arcs.join(" ")}`;
}

const mass = (stops: readonly Pt[]) => `${at(stops[0])}${puffs(stops, 0.58)}z`;
const crescent = (stops: readonly Pt[]) =>
    `${at(stops[0])}${puffs(stops, 0.58)}${puffs([...stops].reverse(), 0.74, 0)}z`;

const CROWNS: readonly { crown: readonly Pt[]; lit: readonly Pt[]; puff: readonly Pt[] }[] = [
    {
        crown: [
            [-0.3, 0],
            [-0.5, 0.4],
            [-0.32, 0.77],
            [0.06, 0.96],
            [0.39, 0.72],
            [0.5, 0.32],
            [0.3, 0],
        ],
        lit: [
            [-0.47, 0.42],
            [-0.31, 0.76],
            [0.05, 0.93],
            [0.27, 0.72],
            [0.08, 0.5],
            [-0.16, 0.42],
            [-0.36, 0.26],
        ],
        puff: [
            [0.1, 0.3],
            [0.18, 0.5],
            [0.4, 0.44],
            [0.34, 0.24],
        ],
    },
    {
        crown: [
            [-0.32, 0],
            [-0.46, 0.34],
            [-0.42, 0.62],
            [-0.12, 0.92],
            [0.24, 0.84],
            [0.46, 0.5],
            [0.34, 0],
        ],
        lit: [
            [-0.44, 0.34],
            [-0.41, 0.61],
            [-0.12, 0.89],
            [0.2, 0.81],
            [0.22, 0.58],
            [-0.02, 0.5],
            [-0.2, 0.26],
        ],
        puff: [
            [-0.02, 0.18],
            [0.08, 0.38],
            [0.32, 0.36],
            [0.26, 0.14],
        ],
    },
    {
        crown: [
            [-0.34, 0],
            [-0.5, 0.3],
            [-0.28, 0.6],
            [-0.04, 0.95],
            [0.3, 0.72],
            [0.52, 0.36],
            [0.32, 0],
        ],
        lit: [
            [-0.47, 0.3],
            [-0.27, 0.59],
            [-0.04, 0.92],
            [0.22, 0.74],
            [0.12, 0.48],
            [-0.12, 0.34],
            [-0.32, 0.16],
        ],
        puff: [
            [0.14, 0.22],
            [0.22, 0.44],
            [0.44, 0.36],
            [0.34, 0.16],
        ],
    },
];

const broadleaf: Species[] = CROWNS.map(({ crown, lit, puff }, i) => ({
    id: `fo${i}`,
    shade: mass(crown),
    puffs: [{ leaf: mass(lit) + mass(puff), rim: crescent(lit.slice(0, 4)) }],
}));

interface Tier {
    out: number;
    y: number;
    tuck: number;
    up: number;
}

const tiers = (count: number, girth: number): Tier[] =>
    Array.from({ length: count }, (_, i) => {
        const y = (i / count) * 0.94;
        const last = i === count - 1;
        return {
            out: girth * (1 - (i / count) * 0.76),
            y,
            tuck: last ? 0 : girth * (0.44 - (i / count) * 0.3),
            up: last ? 1 - y : 1.12 / count,
        };
    });

function conifer(id: string, count: number, girth: number): Species {
    const rows = tiers(count, girth);
    const skirt = ({ out, y, tuck, up }: Tier) => {
        const run = out - tuck;
        return `${at([-out, y])}${q([run * 0.62, up * 0.28], [run, up])}h${Math.round(tuck * 2 * TALL)}${q([run * 0.38, -up * 0.72], [run, -up])}${q([-out, y ? up * 0.2 : -0.03], [-out * 2, 0])}z`;
    };
    const lit = ({ out, y, tuck, up }: Tier) => {
        const run = out - tuck;
        return `${at([-out, y])}${q([run * 0.62, up * 0.28], [run, up], [tuck + out * 0.1, -up * 0.3], [tuck + out * 0.16, -up * 0.84], [-out * 0.5, up * 0.16], [-out * 1.16, -up * 0.16])}z`;
    };
    const edge = ({ out, y, tuck, up }: Tier) => {
        const run = out - tuck;
        return `${at([-out, y])}${q([run * 0.62, up * 0.28], [run, up], [-run * 0.18, -up * 0.72], [-run, -up])}z`;
    };
    return {
        id,
        shade: rows.map(skirt).join(""),
        puffs: [{ leaf: rows.map(lit).join(""), rim: rows.map(edge).join("") }],
    };
}

const BOUGHS: readonly (readonly Pt[])[] = [
    [
        [-0.28, 0.74],
        [-0.22, 0.93],
        [0.02, 1.02],
        [0.28, 0.9],
        [0.3, 0.72],
        [0.02, 0.66],
    ],
    [
        [-0.5, 0.42],
        [-0.6, 0.6],
        [-0.42, 0.78],
        [-0.16, 0.74],
        [-0.1, 0.54],
        [-0.28, 0.44],
    ],
    [
        [0.12, 0.48],
        [0.1, 0.64],
        [0.28, 0.76],
        [0.5, 0.66],
        [0.54, 0.48],
        [0.34, 0.4],
    ],
];

const focal: Species = {
    id: "ff",
    shade: mass([
        [-0.44, 0.36],
        [-0.58, 0.6],
        [-0.3, 0.9],
        [0.14, 0.98],
        [0.5, 0.8],
        [0.6, 0.5],
        [0.42, 0.34],
        [0.18, 0.42],
        [-0.12, 0.38],
    ]),
    wood:
        `${at([-0.12, -0.03])}${q([0.09, 0.07], [0.07, 0.28], [0, 0.24], [0.1, 0.42])}h4${q([-0.04, -0.2], [0, -0.38], [0.01, -0.22], [0.11, -0.32])}z` +
        `${at([-0.06, 0.24])}${q([-0.05, 0.18], [-0.24, 0.3])}l3 2${q([0.2, -0.09], [0.27, -0.22])}z` +
        `${at([0, 0.3])}${q([0.08, 0.14], [0.26, 0.25])}l2-2${q([-0.17, -0.13], [-0.22, -0.31])}z`,
    puffs: BOUGHS.map((stops) => ({ leaf: mass(stops), rim: crescent(stops.slice(0, 4)) })),
};

export const SPECIES: readonly Species[] = [
    ...broadleaf,
    conifer("fs0", 2, 0.35),
    conifer("fs1", 3, 0.38),
    conifer("ft0", 4, 0.35),
    conifer("ft1", 4, 0.4),
    focal,
];

interface Planting {
    seed: number;
    focal?: number;
}

interface Seedling {
    x: number;
    b: number;
    h: number;
    round: boolean;
}

function raise(seedlings: readonly Seedling[], { seed, focal: chosen }: Planting): Tree[] {
    const vary = rng(seed + 1000);
    const trees = seedlings.map(({ x, b, h, round }): Tree => {
        const pick = vary();
        if (round) return { id: `fo${Math.floor(pick * 3)}`, x, b, h: h * 0.8 };
        return { id: `${h > 36 ? "ft" : "fs"}${pick < 0.5 ? 0 : 1}`, x, b, h };
    });
    if (chosen === undefined) return trees;
    const [front] = trees.splice(chosen, 1);
    return [...trees, { ...front, id: focal.id }];
}

export function grove(
    line: readonly Pt[],
    cx: number,
    count: number,
    spread: number,
    hMax: number,
    planting: Planting,
): Flora {
    const rand = rng(planting.seed);
    const half = spread * 0.6;
    const [y0, y, y1] = [cx - half, cx, cx + half].map((x) => yAt(line, x) + 6);
    const seedlings = Array.from({ length: count }, (_, i): Seedling => {
        const u = (i + 0.5) / count - 0.5 + (rand() - 0.5) * 0.18;
        const x = cx + u * spread;
        const bell = 1 - Math.abs(u) * 1.3;
        const h = hMax * (0.45 + 0.55 * bell) * (0.85 + rand() * 0.3);
        rand();
        return { x, b: yAt(line, x) + 4 - hMax * 0.18 * bell, h, round: rand() < 0.4 };
    });
    const rise = pair(half, y - y0 - 6 - hMax * 0.6);
    const settle = pair(-half, y - y1 + 8 + hMax * 0.3);
    return {
        feet: [
            `M${pt(cx - half, y0)}q${rise} ${pair(2 * half, y1 - y0)}q${settle} ${pair(-2 * half, y0 - y1)}z`.replaceAll(
                " -",
                "-",
            ),
        ],
        trees: raise(seedlings, planting),
    };
}

export function scatter(
    line: readonly Pt[],
    x0: number,
    x1: number,
    count: number,
    tall: number,
    planting: Planting,
): Flora {
    const rand = rng(planting.seed);
    const seedlings = Array.from({ length: count }, (): Seedling => {
        const x = x0 + (x1 - x0) * rand();
        return { x, b: yAt(line, x) + 3, h: tall * (0.6 + rand() * 0.5), round: rand() < 0.35 };
    });
    const feet = seedlings.map(
        ({ x, b, h }) =>
            `M${pt(x - h * 0.6, b - 1)}q${pair(h * 0.6, -1.5)} ${pair(h * 1.2, 0)}q${pair(-h * 0.6, 3 + h * 0.3)} ${pair(-h * 1.2, 0)}z`,
    );
    return { feet, trees: raise(seedlings, planting) };
}

export const plant = (...groves: Flora[]): Flora => ({
    feet: groves.flatMap(({ feet }) => feet),
    trees: groves.flatMap(({ trees }) => trees),
});

export const stand = ({ x, b, h }: Tree, moon: 1 | -1): string =>
    `translate(${n1(x * moon)} ${n1(b)})scale(${String(Math.round(h) / TALL).slice(1)})`;
