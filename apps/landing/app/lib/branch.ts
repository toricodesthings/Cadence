import { n1, rad, rng, rotate, smoothThrough, type Pt } from "./geometry";

const round = ([x, y]: Pt): Pt => [Math.round(x), Math.round(y)];
const ip = ([x, y]: Pt): string => `${x},${y}`;

function steps(points: readonly Pt[]): string {
    let out = "";
    let prev = points[0];
    for (let i = 1; i < points.length; i++) {
        const dx = points[i][0] - prev[0];
        const dy = points[i][1] - prev[1];
        if (!dx && !dy) continue;
        out += `${out && dx >= 0 ? " " : ""}${dx},${dy}`;
        prev = points[i];
    }
    return out;
}

function polyline(points: readonly Pt[]): string {
    const r = points.map(round);
    return `M${ip(r[0])}l${steps(r)}`;
}

const r1 = ([x, y]: Pt): Pt => [n1(x), n1(y)];

function curveThrough(points: readonly Pt[], coarse = false): string {
    const q = coarse ? Math.round : n1;
    const p = points.map(coarse ? ([x, y]: Pt): Pt => [Math.round(x), Math.round(y)] : r1);
    let out = "";
    for (let i = 0; i < p.length - 1; i++) {
        const p0 = p[Math.max(0, i - 1)];
        const p1 = p[i];
        const p2 = p[i + 1];
        const p3 = p[Math.min(p.length - 1, i + 2)];
        const c1 = `${q((p2[0] - p0[0]) / 6)},${q((p2[1] - p0[1]) / 6)}`;
        const c2 = `${q(p2[0] - p1[0] - (p3[0] - p1[0]) / 6)},${q(p2[1] - p1[1] - (p3[1] - p1[1]) / 6)}`;
        out += `c${c1} ${c2} ${q(p2[0] - p1[0])},${q(p2[1] - p1[1])}`;
    }
    return out;
}

export function smoothPath(points: readonly Pt[], coarse = false): string {
    const [x, y] = coarse ? [Math.round(points[0][0]), Math.round(points[0][1])] : r1(points[0]);
    return `M${x},${y}${curveThrough(points, coarse)}`;
}

export type ForkSpec = {
    t: number;
    side: 1 | -1;
    back?: boolean;
    len?: number;
    forks?: ForkSpec[];
};

export type BoughSpec = {
    id: string;
    seed: number;
    viewBox: readonly [number, number];
    keys: readonly Pt[];
    w0: number;
    start: number;
    dur: number;
    forks: ForkSpec[];
    focus: Pt;
};

export type Step = { d: string | null; len: number; w: number };

export type Limb = {
    outline: string | null;
    spine: string;
    steps: Step[];
    w0: number;
    depth: number;
    start: number;
    dur: number;
};

export type Bud = { x: number; y: number; at: number };
export type Flower = {
    x: number;
    y: number;
    size: number;
    rot: number;
    at: number;
};

export type Bough = {
    id: string;
    viewBox: string;
    limbs: Limb[];
    buds: Bud[];
    flowers: Flower[];
};

const W_TIP = [0, 2.4, 1.8, 1.3, 1];
const KNOT = [1.09, 1.18, 1.18, 1.09];
const DUR = [0, 0, 700, 520, 400];
const SAMPLES = [0, 6, 5, 4, 3];
const STEPS = [0, 5, 4, 2, 2];
const MAX_DEPTH = 4;
const RIBBON_DEPTH = 2;
const BLOOM_AT = 1650;

type Tip = { at: Pt; dir: Pt; ready: number };

export const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const len = ([x, y]: Pt): number => Math.sqrt(x * x + y * y);
export const unit = (v: Pt): Pt => {
    const l = len(v) || 1;
    return [v[0] / l, v[1] / l];
};

const taper = (u: number): number => u * Math.sqrt(Math.sqrt(Math.sqrt(u * u * u)));

function ribbon(spine: readonly Pt[], widths: readonly number[], scale: number): string {
    const upper: Pt[] = [];
    const lower: Pt[] = [];
    let ctrl: Pt = [0, 0];
    spine.forEach(([x, y], i) => {
        const [tx, ty] = unit(sub(spine[Math.min(spine.length - 1, i + 1)], spine[Math.max(0, i - 1)]));
        const hw = (widths[i] * scale) / 2;
        upper.push([x - ty * hw, y + tx * hw]);
        lower.push([x + ty * hw, y - tx * hw]);
        if (i === spine.length - 1) ctrl = r1([x + tx * hw * 2, y + ty * hw * 2]);
    });
    lower.reverse();
    const end = r1(upper[upper.length - 1]);
    const [lx, ly] = r1(lower[0]);
    const [ux, uy] = r1(upper[0]);
    return `M${ux},${uy}${curveThrough(upper)}q${n1(ctrl[0] - end[0])},${n1(ctrl[1] - end[1])} ${n1(lx - end[0])},${n1(ly - end[1])}${curveThrough(lower)}Z`;
}

function taperSteps(
    spine: Pt[],
    tAt: number[],
    widths: number[],
    depth: number,
    ribbonLimb: boolean,
    indexAt: (t: number) => number,
): Step[] {
    const n = STEPS[depth];
    const steps: Step[] = [];
    for (let k = 1; k <= n; k++) {
        const end = k === n ? spine.length - 1 : indexAt(k / n);
        const from = k === 1 ? 0 : indexAt((k - 1) / n);
        const prefix = spine.slice(0, end + 1);
        steps.push({
            d: k === n ? null : ribbonLimb ? polyline(prefix) : smoothPath(prefix, depth >= 3),
            len: k === n ? 1 : Math.round(tAt[end] * 1000) / 1000,
            w: n1(widths[from]),
        });
    }
    return steps;
}

export function generateBough(spec: BoughSpec): Bough {
    const rand = rng(spec.seed);
    const jit = (amp: number) => (rand() - 0.5) * 2 * amp;
    const limbs: Limb[] = [];
    const tips: Tip[] = [];

    function sprout(depth: number): ForkSpec[] {
        if (depth === 2) {
            const side = rand() < 0.5 ? 1 : -1;
            return [
                { t: 0.36 + rand() * 0.12, side, len: 0.42 },
                { t: 0.66 + rand() * 0.12, side: side === 1 ? -1 : 1, len: 0.36 },
            ];
        }
        if (depth === 3 && rand() < 0.55) return [{ t: 0.5 + rand() * 0.15, side: rand() < 0.5 ? 1 : -1, len: 0.45 }];
        return [];
    }

    function twigKeys(origin: Pt, tangent: Pt, total: number, fork: ForkSpec): Pt[] {
        const angle = fork.back ? 118 + rand() * 16 : 32 + rand() * 12;
        const reach = total * (fork.len ?? 0.35 + rand() * 0.2);
        let dir = rotate(tangent, rad(angle) * fork.side);
        const curl = -fork.side * rad(3 + rand() * 4);
        const keys: Pt[] = [origin];
        let cur = origin;
        for (let s = 1; s <= 3; s++) {
            dir = rotate(dir, curl);
            cur = [cur[0] + (dir[0] * reach) / 3, cur[1] + (dir[1] * reach) / 3];
            const sag = 0.12 * Math.abs(cur[0] - origin[0]) * (s / 3);
            keys.push([cur[0] + jit(reach * 0.04), cur[1] + sag + jit(reach * 0.04)]);
        }
        if (dir[1] < -0.3) keys[3] = [keys[3][0], keys[3][1] + reach * 0.1];
        return keys;
    }

    function addTip(spine: Pt[], ready: number) {
        const end = spine[spine.length - 1];
        tips.push({ at: end, dir: unit(sub(end, spine[spine.length - 3])), ready });
    }

    function grow(keys: Pt[], w0: number, start: number, dur: number, depth: number, forks: ForkSpec[]) {
        const spine = smoothThrough(keys, SAMPLES[depth]);
        const cum = [0];
        for (let i = 1; i < spine.length; i++) cum.push(cum[i - 1] + len(sub(spine[i], spine[i - 1])));
        const total = cum[cum.length - 1];
        const tAt = cum.map((c) => c / total);
        const widths = tAt.map((t) => w0 * taper(1 - t) + W_TIP[depth]);
        const indexAt = (t: number) => {
            let i = 0;
            while (i < tAt.length - 1 && tAt[i] < t) i++;
            return i;
        };
        const knot = (at0: number) =>
            KNOT.forEach((m, j) => {
                const at = at0 - 1 + j;
                if (at >= 0 && at < widths.length) widths[at] *= m;
            });

        const children = (depth < MAX_DEPTH ? forks : []).map((fork): [Pt[], number, number, ForkSpec] => {
            const k = indexAt(fork.t);
            knot(k);
            const tangent = unit(sub(spine[Math.min(spine.length - 1, k + 1)], spine[Math.max(0, k - 1)]));
            return [twigKeys(spine[k], tangent, total, fork), widths[k] * (0.55 / KNOT[1]), start + dur * fork.t, fork];
        });

        const ribbonLimb = depth <= RIBBON_DEPTH;
        limbs.push({
            outline: ribbonLimb ? ribbon(spine, widths, 1) : null,
            spine: ribbonLimb ? polyline(spine) : smoothPath(spine, depth >= 3),
            steps: taperSteps(spine, tAt, widths, depth, ribbonLimb, indexAt),
            w0: n1(widths[0]),
            depth,
            start: Math.round(start),
            dur: Math.round(dur),
        });
        addTip(spine, start + dur * 0.85);

        for (const [childKeys, cw, cs, fork] of children) {
            grow(childKeys, cw, cs, DUR[depth + 1], depth + 1, fork.forks ?? sprout(depth + 1));
        }
    }

    grow(
        spec.keys.map(([x, y], i) => (i === 0 ? [x, y] : [x + jit(8), y + jit(8)]) as Pt),
        spec.w0,
        spec.start,
        spec.dur,
        1,
        spec.forks,
    );

    const base = spec.keys[0];
    const kept: Tip[] = [];
    for (const tip of tips) {
        if (len(sub(tip.at, base)) < 90) continue;
        if (kept.some((k) => len(sub(k.at, tip.at)) < 18)) continue;
        kept.push(tip);
    }
    const bloomCount = Math.max(1, Math.round(kept.length * 0.4));
    const order = kept.map((tip, i) => ({ i, r: rand() })).sort((a, b) => a.r - b.r);
    const blooming = new Set(order.slice(0, bloomCount).map((o) => o.i));

    const buds: Bud[] = [];
    const clusters: Tip[] = [];
    kept.forEach((tip, i) => {
        if (blooming.has(i)) clusters.push(tip);
        else
            buds.push({
                x: n1(tip.at[0]),
                y: n1(tip.at[1]),
                at: Math.round(tip.ready),
            });
    });

    const flowers: Flower[] = [];
    clusters
        .sort((a, b) => len(sub(a.at, spec.focus)) - len(sub(b.at, spec.focus)))
        .forEach((tip, rank) => {
            const count = 2 + Math.floor(rand() * 3);
            for (let f = 0; f < count; f++) {
                let at: Pt = tip.at;
                if (f > 0) {
                    const off = rotate(tip.dir, rad((f % 2 ? 1 : -1) * (50 + rand() * 60)));
                    const r = 7 + rand() * 6;
                    const back = 3 + rand() * 7;
                    at = [tip.at[0] + off[0] * r - tip.dir[0] * back, tip.at[1] + off[1] * r - tip.dir[1] * back];
                }
                flowers.push({
                    x: n1(at[0]),
                    y: n1(at[1]),
                    size: n1(f === 0 ? 14 + rand() * 2 : 9 + rand() * 5),
                    rot: Math.round(rand() * 72),
                    at: BLOOM_AT + rank * 90 + f * 60,
                });
            }
        });

    return {
        id: spec.id,
        viewBox: `0 0 ${spec.viewBox[0]} ${spec.viewBox[1]}`,
        limbs,
        buds,
        flowers,
    };
}
