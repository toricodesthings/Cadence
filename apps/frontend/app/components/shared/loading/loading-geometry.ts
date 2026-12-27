import type { CSSProperties } from "react";
import { cosR, n1, num, pair, pt, rad, rng, sinR, smoothPath, TAU, type Pt } from "@cadence/geometry";

export * from "@cadence/geometry";

export const cssVars = (vars: Record<string, string | number>): CSSProperties => vars as CSSProperties;

const SHAPE_NUMBER = /-?\d*\.?\d+/g;

export const ground = (crest: readonly Pt[]) => `${smoothPath(crest)}L1920,1080H0Z`;

export function placeShape(shape: string, cx: number, cy: number, scale: number, rotDeg: number): string {
    const a = rad(rotDeg);
    const cos = cosR(a) * scale;
    const sin = sinR(a) * scale;
    let from: Pt = [0, 0];
    let d = "";
    for (const [, letter, args] of shape.matchAll(/([A-Z])([^A-Z]*)/g)) {
        const v = (args.match(SHAPE_NUMBER) ?? []).map(Number);
        const points = Array.from({ length: v.length / 2 }, (_, i): Pt => {
            const [x, y] = [v[2 * i], v[2 * i + 1]];
            return [n1(cx + x * cos - y * sin), n1(cy + x * sin + y * cos)];
        });
        const steps = points.map(([x, y]) => pair(x - from[0], y - from[1]));
        d += (letter === "M" ? "M" : letter.toLowerCase()) + steps.join(" ").replaceAll(" -", "-");
        from = points.at(-1) ?? from;
    }
    return d;
}

export function cloud(cx: number, base: number, w: number, h: number, seed: number): string {
    const rand = rng(seed);
    const left = cx - w / 2;
    let d = `M${pt(left, base)}A${n1(w / 2)},${n1(h * 0.35)} 0 0,1 ${pt(left + w, base)}Z`;
    const n = Math.max(4, Math.round(w / (h * 0.55)));
    const rEnd = h * 0.36;
    for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const swell = 1 - Math.abs(t - 0.5) * 2;
        const r = rEnd + h * 0.26 * swell * (0.8 + rand() * 0.4);
        const x = left + 0.8 * rEnd + (w - 1.6 * rEnd) * t + (rand() - 0.5) * h * 0.12;
        d += `M${pt(x - 0.8 * r, base)}A${n1(r)},${n1(r)} 0 1,1 ${pt(x + 0.8 * r, base)}Z`;
    }
    const crowns = 2 + Math.floor(rand() * 2);
    for (let k = 0; k < crowns; k++) {
        const x = cx + (k - (crowns - 1) / 2) * h * 0.5 + (rand() - 0.5) * h * 0.15;
        const y = base - h * (0.78 + rand() * 0.08);
        const r = h * (0.28 + rand() * 0.08);
        d += `M${pt(x - r, y)}a${n1(r)},${n1(r)} 0 1,1 ${n1(2 * r)},0a${n1(r)},${n1(r)} 0 1,1 ${n1(-2 * r)},0`;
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

export const MAPLE_HALF = "M0,-10L1.6,-5.2L4.4,-6.8L4,-3L8,-5L6.4,-0.8L9.2,2.6L4.6,2.4L4.2,5.6L1,3.6L0.4,4L0,4Z";
export const MAPLE_VEINS = "M0,4L0,-8.6M0,2.6L6.8,-4.2M0,2.6L-6.8,-4.2M0.2,3.2L8,2.4M-0.2,3.2L-8,2.4";
export const GINKGO_HALF = "M0,-7L0.8,-9.5C3,-10.5 7,-9 9.5,-6C8,-2 3,1.5 0.3,2.5L0,2.5Z";
export const GINKGO_VEINS = "M0,2.2L-6.8,-6.4M0,2.2L-3.4,-8.8M0,2.2L0,-7M0,2.2L3.4,-8.8M0,2.2L6.8,-6.4";

export const MAPLE_LEAF =
    "M0,-10 L1.6,-5.2 L4.4,-6.8 L4,-3 L8,-5 L6.4,-0.8 L9.2,2.6 L4.6,2.4 L4.2,5.6 L1,3.6 L0.4,4 L0.6,9.6 L-0.6,9.6 L-0.4,4 L-1,3.6 L-4.2,5.6 L-4.6,2.4 L-9.2,2.6 L-6.4,-0.8 L-8,-5 L-4,-3 L-4.4,-6.8 L-1.6,-5.2 Z";
export const GINKGO_LEAF =
    "M-0.4,9 L-0.3,2.5 C-3,1.5 -8,-2 -9.5,-6 C-7,-9 -3,-10.5 -0.8,-9.5 L0,-7 L0.8,-9.5 C3,-10.5 7,-9 9.5,-6 C8,-2 3,1.5 0.3,2.5 L0.4,9 Z";

export const WATER_D = "M0,985 Q480,965 960,985 T1920,985 L1920,1080 L0,1080 Z";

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

const LEFT_PIER = deck(-30, 1030, 478, 1017, [36, 146, 256, 366, 470], 1074);
const RIGHT_PIER = deck(1450, 1016, 1950, 1029, [1470, 1580, 1690, 1800, 1910], 1072);

export const PIER_D = `${LEFT_PIER.shape}${RIGHT_PIER.shape}M467,${n1(LEFT_PIER.yOn(470))}L473,${n1(LEFT_PIER.yOn(470))}L473,978L467,978Z`;
export const PIER_PLANKS = LEFT_PIER.planks + RIGHT_PIER.planks;
export const PIER_EDGES = LEFT_PIER.edge + RIGHT_PIER.edge;

const under = ({ yOn }: typeof LEFT_PIER, x0: number, x1: number) =>
    `M${pt(x0, yOn(x0) + 8)}L${pt(x1, yOn(x1) + 8)}l-9,9L${pt(x0, yOn(x0) + 21)}Z`;
export const PIER_SHADE = under(LEFT_PIER, -30, 478) + under(RIGHT_PIER, 1450, 1950);

export const TERRACE_D =
    "M312,987L518,984L526,1018L305,1022Z M1372,958L1668,956L1676,993L1364,996Z M-40,1017L300,1015L310,1050L-40,1054Z";
export const TERRACE_CAPS = "M312,987L518,984M1372,958L1668,956M-40,1017L300,1015";
export const TERRACE_SHADE =
    "M-40,1019H158L252,971L262,974L165,1027H-40ZM346,989H431L481,964L491,967L437,998H346ZM1396,959H1601L1661,929L1671,932L1608,967H1396Z";
