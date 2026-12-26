import { rng, type Pt } from "./geometry";
import { num, pair } from "./terrain";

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
