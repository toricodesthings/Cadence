import { sub, unit } from "./branch";
import { n1, rad, rng, rotate, type Pt } from "./geometry";

type Twig = { t: number; side: 1 | -1; len: number; angle?: number };
type Arm = {
    t: number;
    w: number;
    path: readonly Pt[];
    forks: readonly Twig[];
};
type Fork = Twig | Arm;

export type BoughSpec = {
    id: string;
    seed: number;
    keys: readonly Pt[];
    w0: number;
    wEnd: number;
    dur: number;
    forks: readonly Fork[];
    bloom: { cluster: number; share: number; size: number };
};

type Limb = { spine: string; w: number; start: number; dur: number };
type Bud = { x: number; y: number; at: number };
type Flower = Bud & { size: number; rot: number };

export type Bough = {
    id: string;
    wood: string;
    heart: string;
    limbs: Limb[];
    buds: Bud[];
    flowers: Flower[];
};

type Companion = { flower: Flower; spine: readonly Pt[] };

type Growth = {
    spine: Pt[];
    w0: number;
    w1: number;
    base: number;
    parent?: readonly Pt[];
    start: number;
    dur: number;
    depth: number;
    forks: readonly Fork[];
};

const ANGLE = 42;
const LIFT = 0.5;
const RECOIL = 9;
const TIP = 1.8;
const HEART_SHARE = 0.4;
const FINE_SHARE = 0.65;
const BEARING_AT = [0, 0.08, 0.22, 0.4, 0.6, 0.8, 1];
const BARE_AT = [0, 0.15, 0.5, 1];

const len = ([x, y]: Pt): number => Math.sqrt(x * x + y * y);

const reach = (spine: readonly Pt[]): number[] => {
    const at = [0];
    for (let i = 1; i < spine.length; i++) at.push(at[i - 1] + len(sub(spine[i], spine[i - 1])));
    return at;
};

function bspline(keys: readonly Pt[], n = 3): Pt[] {
    const mirror = (a: Pt, b: Pt): Pt => [2 * a[0] - b[0], 2 * a[1] - b[1]];
    const p = [mirror(keys[0], keys[1]), ...keys, mirror(keys[keys.length - 1], keys[keys.length - 2])];
    const out: Pt[] = [keys[0]];
    for (let i = 0; i < p.length - 3; i++) {
        for (let k = 1; k <= n; k++) {
            const u = k / n;
            const w = [(1 - u) ** 3, 3 * u ** 3 - 6 * u * u + 4, -3 * u ** 3 + 3 * u * u + 3 * u + 1, u ** 3];
            const at = (j: 0 | 1) => w.reduce((sum, wi, m) => sum + (wi * p[i + m][j]) / 6, 0);
            out.push([at(0), at(1)]);
        }
    }
    return out;
}

function curve(points: readonly Pt[]): string {
    const p = points.map(([x, y]): Pt => [n1(x), n1(y)]);
    const pair = (a: number, b: number) => `${n1(a)}${n1(b) < 0 ? "" : " "}${n1(b)}`;
    return p
        .slice(1)
        .map((to, i) => {
            const from = p[i];
            const next = p[Math.min(p.length - 1, i + 2)];
            const [dx, dy] = sub(to, from);
            const end = pair(dx - (next[0] - from[0]) / 6, dy - (next[1] - from[1]) / 6);
            return `${i ? "s" : `c${pair(dx / 6, dy / 6)} `}${end} ${pair(dx, dy)}`;
        })
        .join("");
}

const line = (spine: readonly Pt[]): string => `M${n1(spine[0][0])} ${n1(spine[0][1])}${curve(spine)}`;

function outline(spine: readonly Pt[], widths: readonly number[], scale: number): string {
    const edge = (side: 1 | -1) =>
        spine.map(([x, y], i): Pt => {
            const [dx, dy] = unit(sub(spine[Math.min(spine.length - 1, i + 1)], spine[Math.max(0, i - 1)]));
            const half = (side * widths[i] * scale) / 2;
            return [x - dy * half, y + dx * half];
        });
    const back = edge(-1).reverse();
    return `${line(edge(1))}L${n1(back[0][0])} ${n1(back[0][1])}${curve(back)}Z`;
}

function gap([px, py]: Pt, a: Pt, b: Pt): number {
    const [dx, dy] = sub(b, a);
    const u = Math.min(1, Math.max(0, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return len([px - a[0] - dx * u, py - a[1] - dy * u]);
}

function locate(spine: readonly Pt[], at: readonly number[], distance: number): [Pt, Pt] {
    const i = Math.max(
        1,
        at.findIndex((d) => d >= distance),
    );
    const u = (distance - at[i - 1]) / (at[i] - at[i - 1]);
    const [x, y] = spine[i - 1];
    const along = sub(spine[i], spine[i - 1]);
    return [[x + along[0] * u, y + along[1] * u], along];
}

function midpoints(spine: readonly Pt[]): Pt[] {
    return spine.slice(1).flatMap((p, i): Pt[] => [[(p[0] + spine[i][0]) / 2, (p[1] + spine[i][1]) / 2], p]);
}

function clear(points: readonly Pt[], other: readonly Pt[], room: number): boolean {
    return points.every((p) => other.every((b, i) => i === 0 || gap(p, other[i - 1], b) >= room));
}

function uncrowded(companions: readonly Companion[], grown: readonly (readonly Pt[])[], room: number): Flower[] {
    return companions
        .filter(({ flower, spine }) =>
            grown.every((other) => other === spine || clear([[flower.x, flower.y]], other, room)),
        )
        .map(({ flower }) => flower);
}

function sprout(length: number, first: 1 | -1): Twig[] {
    if (length < 56) return [];
    const at = length >= 130 ? [0.34, 0.56, 0.76] : [0.42, 0.68];
    return at.map((t, i) => ({
        t,
        side: i % 2 ? (-first as 1 | -1) : first,
        len: length * (0.66 - 0.32 * t),
    }));
}

function twigSpine(origin: Pt, heading: Pt, length: number, forks: readonly Twig[]): Pt[] {
    const stops = forks.length ? BEARING_AT : BARE_AT;
    const spine: Pt[] = [origin];
    for (let i = 1; i < stops.length; i++) {
        const mid = (stops[i] + stops[i - 1]) / 2;
        const past = (t: number) => Math.min(1, Math.max(0, (mid - t) / 0.3 + 0.5));
        const recoil = forks.reduce((sum, f) => sum - f.side * RECOIL * past(f.t), 0);
        const [dx, dy] = rotate(unit([heading[0], heading[1] - LIFT * mid]), rad(recoil));
        const step = (stops[i] - stops[i - 1]) * length;
        spine.push([spine[i - 1][0] + dx * step, spine[i - 1][1] + dy * step]);
    }
    return spine;
}

export function growBough(spec: BoughSpec): Bough {
    const rand = rng(spec.seed);
    const vary = (amount: number) => 1 + (rand() - 0.5) * 2 * amount;
    const bough: Bough = {
        id: spec.id,
        wood: "",
        heart: "",
        limbs: [],
        buds: [],
        flowers: [],
    };
    const trunk = bspline(spec.keys);
    const pace = (0.6 * reach(trunk)[trunk.length - 1]) / spec.dur;
    const grown: (readonly Pt[])[] = [];
    const companions: Companion[] = [];
    const queue: Growth[] = [
        {
            spine: trunk,
            w0: spec.w0,
            w1: spec.wEnd,
            base: spec.w0,
            start: 0,
            dur: spec.dur,
            depth: 1,
            forks: spec.forks,
        },
    ];

    const crowded = ({ spine, parent, depth }: Growth) => {
        if (depth <= 2) return false;
        const body = midpoints(spine);
        const { size } = spec.bloom;
        return grown.some((other) =>
            other === parent ? !clear(body.slice(-3), other, 0.8 * size) : !clear(body.slice(2), other, 1.2 * size),
        );
    };

    function blossom(spine: readonly Pt[], ready: number, count: number) {
        const { size } = spec.bloom;
        const at = reach(spine);
        for (let i = 0; i < count; i++) {
            const [[x, y], along] = locate(spine, at, at[at.length - 1] - i * size * 1.1);
            const [dx, dy] = unit(along);
            const off = i ? (i % 2 ? 1 : -1) * size * 0.3 : 0;
            const flower = {
                x: n1(x - dy * off),
                y: n1(y + dx * off),
                size: n1(size * (i ? 0.74 : 1) * vary(0.08)),
                rot: Math.round(rand() * 72),
                at: Math.round(ready + i * 60),
            };
            if (i) companions.push({ flower, spine });
            else bough.flowers.push(flower);
        }
    }

    function finish({ spine, start, dur, depth, w1 }: Growth) {
        if (depth === 1 && w1 > TIP) return;
        const end = spine[spine.length - 1];
        const ready = start + dur * 0.9;
        const { cluster, share } = spec.bloom;
        const count = depth <= 2 ? cluster : cluster && rand() < share ? Math.ceil(cluster / 3) : 0;
        if (count) blossom(spine, ready, count);
        else bough.buds.push({ x: n1(end[0]), y: n1(end[1]), at: Math.round(ready) });
    }

    for (let limb = queue.shift(); limb; limb = queue.shift()) {
        const { spine, w0, w1, base, start, dur, depth, forks } = limb;
        if (crowded(limb)) continue;
        grown.push(spine);
        const at = reach(spine);
        const total = at[at.length - 1];
        const collar = (d: number) => (base - w0) * Math.max(0, 1 - d / (w0 * 3)) ** 2;
        const widths = at.map((d) => w1 + (w0 - w1) * (1 - d / total) + collar(d));
        if (depth <= 2) bough.wood += outline(spine, widths, 1);
        bough.heart += outline(spine, widths, depth <= 2 ? HEART_SHARE : FINE_SHARE);
        bough.limbs.push({
            spine: line(spine),
            w: n1(widths[0]),
            start: Math.round(start),
            dur: Math.round(dur),
        });
        finish(limb);

        for (const fork of forks) {
            const [origin, along] = locate(spine, at, fork.t * total);
            const width = w1 + (w0 - w1) * (1 - fork.t);
            const begin = start + dur * fork.t;
            const room = (spec.dur - begin) * 0.92;
            if ("path" in fork) {
                const path = bspline([origin, ...fork.path]);
                queue.push({
                    spine: path,
                    w0: fork.w,
                    w1: TIP,
                    base: width,
                    parent: spine,
                    start: begin,
                    dur: room,
                    depth: 2,
                    forks: fork.forks,
                });
                continue;
            }
            const length = depth === 1 ? fork.len : fork.len * vary(0.1);
            const heading = rotate(unit(along), rad((fork.angle ?? ANGLE) * vary(0.08) * fork.side));
            const inner = depth < 3 ? sprout(length, fork.side) : [];
            queue.push({
                spine: twigSpine(origin, heading, length, inner),
                w0: Math.min(width * 0.7, 2.4 + length * 0.042),
                w1: TIP,
                base: width,
                parent: spine,
                start: begin,
                dur: Math.min(length / pace, room),
                depth: depth + 1,
                forks: inner,
            });
        }
    }
    bough.flowers.push(...uncrowded(companions, grown, 0.75 * spec.bloom.size));
    return bough;
}
