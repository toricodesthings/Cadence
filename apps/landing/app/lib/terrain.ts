import { smoothPath } from "./branch";
import { n1, pt, rng, smoothThrough, yAt, type Pt } from "./geometry";

export const LAND_W = 1920;
export const LAND_H = 300;
const FOOT = 176;

export type Moon = 1 | -1;

export interface Ridge {
    keys: readonly Pt[];
    line: readonly Pt[];
    top: string;
    foot: string;
}

export const ridge = (keys: readonly Pt[], shore?: readonly Pt[]): Ridge => ({
    keys,
    line: smoothThrough(keys, 10),
    top: smoothPath(keys),
    foot: shore ? smoothPath(shore).replace("M", "L") : `V${LAND_H + 2}H${keys[0][0]}`,
});
export const ridgeFill = ({ top, foot }: Ridge) => `${top}${foot}Z`;

export const num = (v: number) => String(n1(v)).replace(/^(-?)0\./, "$1.");
export const pair = (x: number, y: number) => {
    const dy = num(y);
    return `${num(x)}${dy.startsWith("-") ? "" : ","}${dy}`;
};

export function trace(points: readonly Pt[]): string {
    const p = points.map(([x, y]): Pt => [n1(x), n1(y)]);
    const steps = p.slice(1).map(([x, y], i) => pair(x - p[i][0], y - p[i][1]));
    return `M${pair(...p[0])}l${steps.join(" ").replaceAll(" -", "-")}`;
}

export function litEdges(line: readonly Pt[], moon: Moon): string {
    const walk = moon === 1 ? line : [...line].reverse();
    const runs: Pt[][] = [];
    let run: Pt[] = [];
    for (let i = 1; i < walk.length; i++) {
        if (walk[i][1] < walk[i - 1][1] - 0.5) {
            if (!run.length) runs.push((run = [walk[i - 1]]));
            run.push(walk[i]);
        } else run = [];
    }
    return runs.map(trace).join("");
}

function noise(seed: number): (x: number) => number {
    const rand = rng(seed);
    const lattice = Array.from({ length: 64 }, () => rand() - 0.5);
    const octave = (x: number) => {
        const i = Math.floor(x);
        const t = x - i;
        const a = lattice[i & 63];
        return a + (lattice[(i + 1) & 63] - a) * t * t * (3 - 2 * t);
    };
    return (x) => octave(x) + octave(x * 2.1 + 17) * 0.5 + octave(x * 4.3 + 31) * 0.25;
}

export function crag(keys: readonly Pt[], seed: number): Pt[] {
    const rough = noise(seed);
    const out: Pt[] = [keys[0]];
    for (let i = 1; i < keys.length; i++) {
        const [x0, y0] = keys[i - 1];
        const [x1, y1] = keys[i];
        const n = Math.max(1, Math.round((x1 - x0) / 11));
        for (let k = 1; k <= n; k++) {
            const t = k / n;
            const x = x0 + (x1 - x0) * t;
            out.push([x, y0 + (y1 - y0) * t + rough(x / 14) * 10 * t * (1 - t)]);
        }
    }
    return out;
}

export interface Summit {
    x: number;
    west: number;
    east: number;
    lean: number;
    seed: number;
}

export function faces(line: readonly Pt[], { x: sx, west, east, lean, seed }: Summit) {
    const rand = rng(seed);
    const [px, py] = line.reduce((best, p) => (Math.abs(p[0] - sx) < Math.abs(best[0] - sx) ? p : best));
    const n = Math.max(3, Math.round((FOOT - py) / 11));
    const spur: Pt[] = [];
    for (let k = n; k >= 1; k--) {
        const t = k / n;
        const jag = k < n ? (k % 2 ? 1 : -0.6) * (2 + rand() * 5) * (0.4 + t) : 0;
        spur.push([px + lean * t + jag, py + (FOOT - py) * t]);
    }
    const face = (side: readonly Pt[]) => (side.length ? `${trace([[px, py], ...side, ...spur])}Z` : "");
    return {
        lit: face(line.filter(([x]) => x < px && x >= px - west).reverse()),
        shade: face(line.filter(([x]) => x > px && x <= px + east)),
    };
}

const STRATA = [24, 38, 51, 66, 79, 94, 108, 123];
const bedding = noise(3);

function buttress(line: readonly Pt[], x: number, splay: number, reach: number, seed: number) {
    const rand = rng(seed);
    const top = yAt(line, x);
    const spine: Pt[] = [[x, top]];
    const gully: Pt[] = [];
    let cx = x;
    let cy = top;
    for (const level of STRATA) {
        const y = level + bedding(x / 60) * 9;
        if (y < cy + 6 || y > top + reach) continue;
        cx += (y - cy) * splay;
        const step = 1 + rand() * 6;
        const width = 3 + (y - top) * 0.12 + rand() * 7;
        spine.push([cx, y], [cx + step, y + 1.5]);
        gully.unshift([cx + step + width * 0.4, y + 1], [cx + width, y - 1]);
        cx += step;
        cy = y;
    }
    return gully.length ? `${trace([...spine, ...gully.slice(1)])}Z` : "";
}

function shelf(line: readonly Pt[], from: number, to: number, level: number, seed: number): string {
    const rand = rng(seed);
    const upper: Pt[] = [];
    const lower: Pt[] = [];
    const n = Math.max(2, Math.round((to - from) / 13));
    for (let k = 0; k <= n; k++) {
        const x = from + ((to - from) * k) / n;
        const y = Math.max(level + bedding(x / 60) * 9 + rand() * 2.5, yAt(line, x) + 3);
        upper.push([x, y]);
        if (k && k < n) lower.unshift([x + rand() * 4, y + 2.5 + rand() * 4]);
    }
    return `${trace([...upper, ...lower])}Z`;
}

function shelves(line: readonly Pt[], { x: sx, west, east, seed }: Summit, rand: () => number): string {
    const top = yAt(line, sx);
    const clear = (x: number, level: number) => level >= yAt(line, x) + 6;
    let d = "";
    for (const level of STRATA) {
        const half = ((level - top) / (FOOT - top)) * (west + east);
        for (let x = sx - Math.min(half, west); x < sx + Math.min(half, east) - 20; x += 30 + rand() * 90) {
            const to = x + 18 + rand() * 34;
            if (!clear(x, level) || !clear(to, level)) continue;
            d += shelf(line, x, to, level, seed + Math.round(x) + level);
            x = to;
        }
    }
    return d;
}

export function strata(line: readonly Pt[], summits: readonly Summit[], gap: number) {
    let cracks = "";
    let ledges = "";
    for (const summit of summits) {
        const { x: sx, west, east, lean, seed } = summit;
        const rand = rng(seed + 100);
        for (let x = sx - west * 0.8; x < sx + east * 0.8; x += gap * (0.5 + rand())) {
            const splay = lean / 160 + ((x - sx) / (west + east)) * 0.9;
            cracks += buttress(line, x, splay, 26 + rand() * 90, seed + Math.round(x));
        }
        ledges += shelves(line, summit, rand);
    }
    return { cracks, ledges };
}

export function slopeTones(ridges: readonly Ridge[], moon: Moon): { at: number; tone: number }[] {
    return ridges.flatMap(({ keys }) =>
        keys.slice(1).map(([x, y], i) => {
            const [x0, y0] = keys[i];
            const rise = ((y0 - y) / (x - x0)) * moon;
            return { at: (x + x0) / 2, tone: Math.max(-1, Math.min(1, rise * 7)) };
        }),
    );
}

export const basins = (land: Ridge): { x: number; y: number; rx: number }[] =>
    land.keys.flatMap(([x, y], i) => {
        const [before, after] = [land.keys[i - 1], land.keys[i + 1]];
        if (!before || !after || y < before[1] || y <= after[1]) return [];
        return { x, y, rx: Math.round((after[0] - before[0]) * 0.85) };
    });

export function folds(
    line: readonly Pt[],
    gap: number,
    h: number,
    moon: Moon,
    seed: number,
    floor: number = LAND_H,
): string {
    const rand = rng(seed);
    const end = line[line.length - 1][0];
    let d = "";
    for (let x = line[0][0] + gap * rand(); x < end; x += gap * (0.6 + rand() * 0.8)) {
        const y = yAt(line, x);
        const fall = Math.min(h * (0.6 + rand() * 0.6), floor - y);
        const run = fall * (1.1 + rand() * 1.2) * moon;
        if (fall < 10) continue;
        d += `M${pt(x, y)}q${pair(run * 0.2, fall * 0.55)} ${pair(run, fall)}q${pair(-run * 0.45, -fall * 0.3)} ${pair(-run + 14 * moon, -fall)}Z`;
    }
    return d;
}

export function reeds(
    line: readonly Pt[],
    tufts: readonly (readonly [x: number, h: number])[],
    moon: Moon,
    seed: number,
): string {
    const rand = rng(seed);
    let d = "";
    for (const [cx, tall] of tufts) {
        const blades = 5 + Math.floor(rand() * 3);
        for (let i = 0; i < blades; i++) {
            const u = (i + 0.5) / blades - 0.5;
            const x = cx + u * tall * 0.9 + (rand() - 0.5) * 3;
            const h = tall * (1 - Math.abs(u)) * (0.65 + rand() * 0.5);
            const bend = (u * 0.9 + 0.22 * moon + (rand() - 0.5) * 0.3) * h;
            d += `M${pt(x, yAt(line, x) + 3)}q${pair(bend * 0.1, -h * 0.6)} ${pair(bend, -h)}q${pair(-bend * 0.6, h * 0.45)} ${pair(2.6 - bend, h)}`;
        }
    }
    return d;
}
