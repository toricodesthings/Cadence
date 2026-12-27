export type Pt = readonly [number, number];

export function rng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export const n1 = (v: number): number => Math.round(v * 10) / 10;
export const pt = (x: number, y: number): string => `${n1(x)},${n1(y)}`;

export const TAU = 6.283185307179586;

export function sinR(x: number): number {
    const r = x - TAU * Math.round(x / TAU);
    const r2 = r * r;
    let term = r;
    let sum = r;
    for (let i = 1; i <= 9; i++) {
        term *= -r2 / (2 * i * (2 * i + 1));
        sum += term;
    }
    return sum;
}
export const cosR = (x: number): number => sinR(x + TAU / 4);
export const rad = (deg: number): number => (deg * TAU) / 360;

export function rotate([x, y]: Pt, a: number): Pt {
    const c = cosR(a);
    const s = sinR(a);
    return [x * c - y * s, x * s + y * c];
}

export function polyline(points: readonly Pt[]): string {
    return points.map(([x, y], i) => `${i ? "L" : "M"}${pt(x, y)}`).join("");
}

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

export const r1 = ([x, y]: Pt): Pt => [n1(x), n1(y)];

export function curveThrough(points: readonly Pt[], coarse = false): string {
    const q = coarse ? Math.round : n1;
    const p = points.map(coarse ? ([x, y]: Pt): Pt => [Math.round(x), Math.round(y)] : r1);
    let out = "";
    for (let i = 0; i < p.length - 1; i++) {
        const p0 = p[Math.max(0, i - 1)];
        const p1 = p[i];
        const p2 = p[i + 1];
        const p3 = p[Math.min(p.length - 1, i + 2)];
        const c1 = pair(q((p2[0] - p0[0]) / 6), q((p2[1] - p0[1]) / 6));
        const c2 = pair(q(p2[0] - p1[0] - (p3[0] - p1[0]) / 6), q(p2[1] - p1[1] - (p3[1] - p1[1]) / 6));
        out += `c${c1} ${c2} ${pair(q(p2[0] - p1[0]), q(p2[1] - p1[1]))}`.replaceAll(" -", "-");
    }
    return out;
}

export function smoothPath(points: readonly Pt[], coarse = false): string {
    const [x, y] = coarse ? [Math.round(points[0][0]), Math.round(points[0][1])] : r1(points[0]);
    return `M${x},${y}${curveThrough(points, coarse)}`;
}

export function smoothThrough(keys: readonly Pt[], n: number): Pt[] {
    const out: Pt[] = [keys[0]];
    for (let i = 0; i < keys.length - 1; i++) {
        const p0 = keys[Math.max(0, i - 1)];
        const p1 = keys[i];
        const p2 = keys[i + 1];
        const p3 = keys[Math.min(keys.length - 1, i + 2)];
        for (let k = 1; k <= n; k++) {
            const t = k / n;
            const t2 = t * t;
            const t3 = t2 * t;
            const at = (j: 0 | 1) =>
                0.5 *
                (2 * p1[j] +
                    (p2[j] - p0[j]) * t +
                    (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 +
                    (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t3);
            out.push([at(0), at(1)]);
        }
    }
    return out;
}

export function yAt(points: readonly Pt[], x: number): number {
    if (x <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        if (x <= b[0]) return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0] || 1);
    }
    return points[points.length - 1][1];
}

export const starPath = (stars: readonly { x: number; y: number; r: number }[]): string =>
    stars
        .map(({ x, y, r }) => `M${pt(x - r, y)}a${r},${r} 0 1,0 ${n1(2 * r)},0a${r},${r} 0 1,0 ${n1(-2 * r)},0`)
        .join("");

export function twinkleBox(a: Pt, b: Pt, cool: string, warm: string): Record<string, string> {
    const x0 = Math.min(a[0], b[0]) - 8;
    const y0 = Math.min(a[1], b[1]) - 8;
    const w = Math.abs(a[0] - b[0]) + 16;
    const h = Math.abs(a[1] - b[1]) + 16;
    const at = ([x, y]: Pt) => `${n1(((x - x0) / w) * 100)}% ${n1(((y - y0) / h) * 100)}%`;
    return {
        left: `${n1(x0 / 19.2)}%`,
        top: `${n1(y0 / 10.8)}%`,
        width: `${n1(w / 19.2)}%`,
        height: `${n1(h / 10.8)}%`,
        background: `radial-gradient(circle calc(2.6 * var(--su)) at ${at(a)}, ${cool} 30%, transparent), radial-gradient(circle calc(2.2 * var(--su)) at ${at(b)}, ${warm} 30%, transparent)`,
    };
}

export type Moon = 1 | -1;

export function folds(line: readonly Pt[], gap: number, h: number, moon: Moon, seed: number, floor: number): string {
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

const bar = (x: number, y: number, half: number) => `M${pair(x - half, y)}h${num(half * 2)}`;

export interface Column {
    x: number;
    y: number;
    reach: number;
    width: number;
    seed: number;
}

export function lightColumn({ x, y, reach, width, seed }: Column): string {
    const rand = rng(seed);
    let d = "";
    for (let fall = 0.6; fall < reach;) {
        const t = fall / reach;
        const spread = width * (0.4 + 0.9 * t);
        const half = spread * (0.35 + rand() * 0.65);
        d += bar(x + (rand() - 0.5) * spread * (0.3 + t), y + fall, half);
        fall += 1.2 + t * 3 * (0.5 + rand());
    }
    return d;
}

export function ripples([x0, x1]: Pt, [y0, y1]: Pt, count: number, seed: number): string {
    const rand = rng(seed);
    let d = "";
    for (let i = 0; i < count; i++) {
        const t = (i + rand()) / count;
        const half = (8 + 30 * t) * (0.6 + rand() * 0.8);
        const x = x0 + half + rand() * (x1 - x0 - half * 2);
        d += bar(x, y0 + (y1 - y0) * t ** 1.5, half);
    }
    return d;
}

export const mirror = (waterline: number, squash: number) =>
    `matrix(1 0 0 ${num(-squash)} 0 ${num(waterline * (1 + squash))})`;
