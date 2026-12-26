import { rng, type Pt } from "./geometry";
import { num, pair } from "./terrain";

const bar = (x: number, y: number, half: number) => `M${pair(x - half, y)}h${num(half * 2)}`;

export interface Column {
    x: number;
    y: number;
    reach: number;
    width: number;
    seed: number;
    behind?: Pt;
}

export function lightColumn({ x, y, reach, width, seed, behind }: Column): string {
    const rand = rng(seed);
    let d = "";
    for (let fall = 1; fall < reach;) {
        const t = fall / reach;
        const half = width * (0.3 + 2.4 * t * (1 - t)) * (0.7 + rand() * 0.5);
        const sway = (rand() - 0.5) * width * t;
        const row = y + fall;
        if (!behind || row < behind[0] || row > behind[1]) d += bar(x + sway, row, half);
        fall += 2.1 + t * 2.2;
    }
    return d;
}

export function ripples([x0, x1]: Pt, [y0, y1]: Pt, count: number, seed: number): string {
    const rand = rng(seed);
    let d = "";
    for (let i = 0; i < count; i++) {
        const t = (i + rand()) / count;
        const half = (14 + 34 * t) * (0.6 + rand() * 0.8);
        const x = x0 + half + rand() * (x1 - x0 - half * 2);
        d += bar(x, y0 + (y1 - y0) * t ** 1.5, half);
    }
    return d;
}

export const mirror = (waterline: number, squash: number) =>
    `matrix(1 0 0 ${num(-squash)} 0 ${num(waterline * (1 + squash))})`;
