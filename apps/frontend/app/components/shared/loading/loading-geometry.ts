import type { CSSProperties } from "react";
import { cosR, n1, num, pair, pt, rng, sinR, smoothPath, TAU, type Pt } from "@cadence/geometry";

export * from "@cadence/geometry";

export const cssVars = (vars: Record<string, string | number>): CSSProperties => vars as CSSProperties;

export const ground = (crest: readonly Pt[]) => `${smoothPath(crest)}L1920,1080H0Z`;

export const placed = (x: number, y: number, scale: number, turn: number) =>
    `translate(${n1(x)} ${n1(y)})rotate(${Math.round(turn)})scale(${Math.round(scale * 100) / 100})`;

export function cloud(cx: number, base: number, w: number, h: number, seed: number): string {
    const rand = rng(seed);
    const peak = 0.34 + rand() * 0.32;
    const puff = (x: number, y: number, rx: number, ry: number) => `M${pt(x, y - ry)}a${n1(rx)},${n1(ry)} 0 1,1-.1,0Z`;
    let d = puff(cx, base - h * 0.12, w / 2, h * 0.13);
    for (let t = 0.07; t < 0.93; t += 0.035 + rand() * 0.05) {
        const swell = 1 - Math.abs(t - peak) / Math.max(peak, 1 - peak);
        const r = h * (0.1 + swell * swell * (0.16 + rand() * 0.2));
        const y = base - h * (0.14 + swell * swell * (0.2 + rand() * 0.28));
        d += puff(cx + (t - 0.5) * w, y, r * (1.15 + rand() * 0.5), r);
    }
    return d;
}

type Sweep = readonly [left: number, right: number, y: number, dip: number];
export type Roof = { eave: Sweep; ridge: Sweep; side: readonly [eaveEnd: Pt, ridgeEnd: Pt] };

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const sweep = ([l, r, y, dip]: Sweep) => `M${pt(l, y)}Q${pt((l + r) / 2, dip)} ${pt(r, y)}`;

export function roofTiles({ eave, ridge, side: [eaveEnd, ridgeEnd] }: Roof) {
    const across = ([l, r, y, dip]: Sweep, u: number) => pt(mix(l, r, u), y + 2 * u * (1 - u) * (dip - y));
    const course = (t: number) => {
        const [l, r, y, dip] = ridge.map((v, i) => mix(v, eave[i], t));
        return `${sweep([l, r, y, dip])}L${pt(mix(ridgeEnd[0], eaveEnd[0], t), mix(ridgeEnd[1], eaveEnd[1], t))}`;
    };
    const seams = (n: number, seam: (u: number) => string) =>
        Array.from({ length: n }, (_, i) => seam((i + 1) / (n + 1))).join("");
    const run = (from: Sweep, end: Pt, u: number) => pt(mix(from[1], end[0], u), mix(from[2], end[1], u));
    return {
        courses: [0.3, 0.56, 0.8].map(course).join(""),
        seams:
            seams(Math.round((eave[1] - eave[0]) / 13), (u) => `M${across(ridge, u)}L${across(eave, u)}`) +
            seams(4, (u) => `M${run(ridge, ridgeEnd, u)}L${run(eave, eaveEnd, u)}`),
        eave: course(1),
        ridge: course(0),
    };
}

export function snowRoof({ eave, ridge, side: [eaveEnd, ridgeEnd] }: Roof, seed: number) {
    const rand = rng(seed);
    const front = (u: number, t: number): Pt => {
        const [l, r, y, dip] = ridge.map((v, i) => mix(v, eave[i], t));
        return [mix(l, r, u), y + 2 * u * (1 - u) * (dip - y)];
    };
    const [ridgeStart, eaveStart] = [front(1, 0), front(1, 1)];
    const side = (u: number, t: number): Pt => [
        mix(mix(ridgeStart[0], ridgeEnd[0], u), mix(eaveStart[0], eaveEnd[0], u), t),
        mix(mix(ridgeStart[1], ridgeEnd[1], u), mix(eaveStart[1], eaveEnd[1], u), t),
    ];
    const cap = (at: typeof front, steps: number, thin: number) => {
        const crown = [0, 0.04, 0.35, 0.65, 0.96, 1].map((u, i): Pt => {
            const [x, y] = at(u, 0);
            return [x, y - (i % 5 ? 4 : 0)];
        });
        const hem = Array.from({ length: steps + 1 }, (_, i) =>
            at(1 - i / steps, i % 3 === 1 ? 1.03 - thin : 0.84 - thin + rand() * 0.18),
        );
        return `${smoothPath([...crown, ...hem, crown[0]])}Z`;
    };
    return { front: cap(front, Math.round((eave[1] - eave[0]) / 15), 0), side: cap(side, 5, 0.06) };
}

export function snowLedge(yOf: (x: number) => number, from: number, to: number, height: number, seed: number): string {
    const rand = rng(seed);
    let d = "";
    for (let x = from; x < to - 8;) {
        const end = Math.min(to, x + 34 + rand() * 80);
        const steps = Math.max(3, Math.round((end - x) / 18));
        const top = Array.from({ length: steps - 1 }, (_, i): Pt => {
            const at = x + ((end - x) * (i + 1)) / steps;
            return [at, yOf(at) - height * (0.35 + rand() * 0.75)];
        });
        d += `${smoothPath([[x, yOf(x) + 0.8], ...top, [end, yOf(end) + 0.8]])}Z`;
        x = end + (rand() < 0.55 ? -3 : 4 + rand() * 12);
    }
    return d;
}

export type Walls = { left: number; right: number; top: number; foot: number; side: Pt; overhang: number };

export function wallShade({ left, right, top, foot, side: [run, rise], overhang }: Walls): string {
    const far = right + run;
    const half = (right - left) / 2;
    return (
        `M${left},${top}H${right}L${far},${top + rise}v${n1(overhang * 0.8)}L${right},${top + overhang}` +
        `q${pair(-half, overhang * 0.75)} ${pair(-2 * half, 0)}Z` +
        `M${left},${foot - 5}H${right}L${far},${foot + rise - 5}v5L${right},${foot}H${left}Z`
    );
}

type OnWall = (x: number, y: number) => string;
type WallInk = { dark: string; light: string; seams: string; grain: string };

function boards(
    ink: WallInk,
    at: OnWall,
    [left, right, top, foot]: readonly number[],
    pitch: number,
    rand: () => number,
) {
    for (let x = left; x < right - 2;) {
        const next = Math.min(right, x + pitch * (0.8 + rand() * 0.5));
        const board = `M${at(x, top)}L${at(next, top)}L${at(next, foot)}L${at(x, foot)}Z`;
        const tone = rand();
        if (tone < 0.3) ink.dark += board;
        else if (tone > 0.72) ink.light += board;
        const middle = x + (next - x) * (0.3 + rand() * 0.4);
        const start = top + rand() * (foot - top) * 0.7;
        ink.grain += `M${at(middle, start)}L${at(middle + 0.4, Math.min(foot, start + 6 + rand() * 22))}`;
        const joint = top + (foot - top) * (0.25 + rand() * 0.6);
        ink.seams += `M${at(next, top)}L${at(next, foot)}`;
        if (rand() < 0.35) ink.seams += `M${at(x, joint)}L${at(next, joint)}`;
        x = next;
    }
}

function weathering(ink: WallInk, at: OnWall, [left, right, top, foot]: readonly number[], rand: () => number) {
    for (let i = 0; i < (right - left) / 18; i++) {
        const x = left + rand() * (right - left - 14);
        const y = top + 8 + rand() * (foot - top - 14);
        if (i % 2)
            ink.dark += `M${at(x, y)}L${at(x + 5, y - 2)}L${at(x + 9 + rand() * 5, y + 1)}L${at(x + 8, y + 4)}L${at(x + 2, y + 5)}Z`;
        else ink.grain += `M${at(x, y)}l${pair(2, 3)} ${pair(-1, 3)} ${pair(2.5, 4)}`;
    }
}

export function wallTexture(
    { left, right, top, foot, side: [run, rise] }: Walls,
    rail: number,
    seed: number,
    plaster = false,
) {
    const rand = rng(seed);
    const ink: WallInk = { dark: "", light: "", seams: "", grain: "" };
    const width = right - left;
    const onSide: OnWall = (x, y) => pt(right + ((x - left) / width) * run, y + ((x - left) / width) * rise);
    const area = [left, right, plaster ? rail : top, foot];
    boards(ink, pt, area, 7.5, rand);
    boards(ink, onSide, plaster ? [left, right, top, foot] : area, (width / run) * 6, rand);
    if (plaster) weathering(ink, pt, [left, right, top, rail], rand);
    return { ...ink, coat: plaster ? `M${left},${top}H${right}V${rail}H${left}Z` : "" };
}

export function wallFrame(
    { left, right, top, foot, side: [run, rise] }: Walls,
    posts: readonly number[],
    rail: number,
) {
    const uprights = [left + 1.5, ...posts, right - 1.5].map((x) => `M${x},${top}V${foot}`).join("");
    const far = right + run - 1.5;
    return `${uprights}M${far},${top + rise}V${foot + rise}M${left},${rail}H${right}L${right + run},${rail + rise}`;
}

type Clump = readonly [cx: number, cy: number, rx: number, ry: number, lobes: number];

export function foliage(clumps: readonly Clump[], seed: number): string {
    const rand = rng(seed);
    return clumps
        .map(([cx, cy, rx, ry, lobes]) => {
            const ring = Array.from({ length: lobes }, (_, i): Pt => {
                const a = ((i + rand() * 0.5) / lobes) * TAU;
                return [n1(cx + rx * cosR(a)), n1(cy + ry * sinR(a))];
            });
            const arcs = ring.map(([x, y], i) => {
                const [nx, ny] = ring[(i + 1) % lobes];
                const r = num(Math.sqrt((nx - x) ** 2 + (ny - y) ** 2) * 0.56);
                return `a${r} ${r} 0 0 1 ${pair(nx - x, ny - y)}`;
            });
            return `M${pair(...ring[0])}${arcs.join("")}Z`;
        })
        .join("");
}

export function leafDabs(
    [cx, cy, rx, ry]: readonly [number, number, number, number],
    n: number,
    inner: number,
    seed: number,
) {
    const rand = rng(seed);
    let d = "";
    for (let i = 0; i < n; i++) {
        const a = rand() * TAU;
        const reach = inner + (1 - inner) * Math.sqrt(rand()) + (rand() - 0.5) * 0.1;
        const w = Math.round(3 + rand() * 4);
        const [x, y] = [cx + rx * reach * cosR(a), cy + ry * reach * sinR(a)].map(Math.round);
        d += `M${pair(x, y)}q${pair(w / 2, rand() < 0.5 ? -3 : -4)} ${w} ${rand() < 0.5 ? 0 : 1}Z`;
    }
    return d;
}

export const MAPLE_HALF = "M0,-10L1.6,-5.2L4.4,-6.8L4,-3L8,-5L6.4,-0.8L9.2,2.6L4.6,2.4L4.2,5.6L1,3.6L0.4,4L0,4Z";
export const MAPLE_VEINS = "M0,4L0,-8.6M0,2.6L6.8,-4.2M0,2.6L-6.8,-4.2M0.2,3.2L8,2.4M-0.2,3.2L-8,2.4";
export const GINKGO_HALF = "M0,-7L0.8,-9.5C3,-10.5 7,-9 9.5,-6C8,-2 3,1.5 0.3,2.5L0,2.5Z";
export const GINKGO_VEINS = "M0,2.2L-6.8,-6.4M0,2.2L-3.4,-8.8M0,2.2L0,-7M0,2.2L3.4,-8.8M0,2.2L6.8,-6.4";

export const MAPLE_LEAF =
    "M0,-10 L1.6,-5.2 L4.4,-6.8 L4,-3 L8,-5 L6.4,-0.8 L9.2,2.6 L4.6,2.4 L4.2,5.6 L1,3.6 L0.4,4 L0.6,9.6 L-0.6,9.6 L-0.4,4 L-1,3.6 L-4.2,5.6 L-4.6,2.4 L-9.2,2.6 L-6.4,-0.8 L-8,-5 L-4,-3 L-4.4,-6.8 L-1.6,-5.2 Z";
export const GINKGO_LEAF =
    "M-0.4,9 L-0.3,2.5 C-3,1.5 -8,-2 -9.5,-6 C-7,-9 -3,-10.5 -0.8,-9.5 L0,-7 L0.8,-9.5 C3,-10.5 7,-9 9.5,-6 C8,-2 3,1.5 0.3,2.5 L0.4,9 Z";

export const WATERLINE = "M0,985 Q480,965 960,985 T1920,985";
export const WATER_D = `${WATERLINE} L1920,1080 L0,1080 Z`;

function deck(x0: number, y0: number, x1: number, y1: number, posts: readonly number[], postBottom: number) {
    const th = 8;
    const yOn = (x: number) => y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    let shape = `M${pt(x0, y0)}L${pt(x1, y1)}L${pt(x1, y1 + th)}L${pt(x0, y0 + th)}Z`;
    for (const px of posts) {
        const yt = yOn(px) + th - 1;
        shape += `M${pt(px - 3, yt)}L${pt(px + 3, yt)}L${pt(px + 3, postBottom)}L${pt(px - 3, postBottom)}Z`;
    }
    let planks = "";
    for (let x = Math.min(x0, x1) + 10; x < Math.max(x0, x1) - 4; x += 15) {
        planks += `M${pt(x, yOn(x) + 0.6)}L${pt(x + 1.5, yOn(x) + th - 0.6)}`;
    }
    return { shape, planks, edge: `M${pt(x0, y0)}L${pt(x1, y1)}`, yOn };
}

const [LEFT_POSTS, RIGHT_POSTS] = [
    [36, 146, 256, 366, 470],
    [1470, 1580, 1690, 1800, 1910],
];
const LEFT_PIER = deck(-30, 1030, 478, 1017, LEFT_POSTS, 1074);
const RIGHT_PIER = deck(1450, 1016, 1950, 1029, RIGHT_POSTS, 1072);
export const PIER_FEET = [...LEFT_POSTS, ...RIGHT_POSTS].map((x) => `M${x - 11},1073a11,3 0 1,1 0,.1Z`).join("");

export const PIER_D = `${LEFT_PIER.shape}${RIGHT_PIER.shape}M467,${n1(LEFT_PIER.yOn(470))}L473,${n1(LEFT_PIER.yOn(470))}L473,978L467,978Z`;
export const PIER_PLANKS = LEFT_PIER.planks + RIGHT_PIER.planks;
export const PIER_EDGES = LEFT_PIER.edge + RIGHT_PIER.edge;

const under = ({ yOn }: typeof LEFT_PIER, x0: number, x1: number) =>
    `M${pt(x0, yOn(x0) + 8)}L${pt(x1, yOn(x1) + 8)}l-9,9L${pt(x0, yOn(x0) + 21)}Z`;
export const PIER_SHADE = under(LEFT_PIER, -30, 478) + under(RIGHT_PIER, 1450, 1950);

export const PIER_SNOW = snowLedge(LEFT_PIER.yOn, -30, 462, 5, 301) + snowLedge(RIGHT_PIER.yOn, 1454, 1950, 5, 302);
export const TERRACE_SNOW =
    snowLedge((x) => 987 - (3 * (x - 312)) / 206, 312, 454, 4.6, 303) +
    snowLedge((x) => 958 - (2 * (x - 1372)) / 296, 1372, 1668, 4.6, 304) +
    snowLedge((x) => 1017 - (2 * (x + 40)) / 340, -40, 300, 4.6, 305);

const SINK = 8;
const sunk = (x0: number, y0: number, x1: number, y1: number, depth: number) => {
    const taper = Math.min(SINK * 0.6, (x1 - x0) * 0.15);
    return `M${pt(x0 + SINK, y0)}L${pt(x1 + SINK, y1)}L${pt(x1 + SINK - taper, y1 + depth)}L${pt(x0 + SINK + taper, y0 + depth)}Z`;
};
export const SUNK_STONES = [
    sunk(305, 1022, 526, 1018, 20),
    sunk(1364, 996, 1676, 993, 17),
    sunk(-40, 1054, 310, 1050, 20),
];
export const SUNK_POSTS = [
    [918, 970, 1022].map((x) => sunk(x - 2.5, 984, x + 2.5, 984, 26)).join(""),
    [...LEFT_POSTS, ...RIGHT_POSTS].map((x) => sunk(x - 3, 1073, x + 3, 1073, 10)).join(""),
];

export const TERRACE_D =
    "M312,987L518,984L526,1018L305,1022Z M1372,958L1668,956L1676,993L1364,996Z M-40,1017L300,1015L310,1050L-40,1054Z";
export const TERRACE_CAPS = "M312,987L518,984M1372,958L1668,956M-40,1017L300,1015";
export const TERRACE_SHADE =
    "M-40,1019H157L252,971V977L160,1026H-40ZM350,989H430L480,964V970L435,997H350ZM1400,959H1600L1660,929V935L1605,967H1400Z";
