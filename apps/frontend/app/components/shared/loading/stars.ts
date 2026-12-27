import { rng, type Pt } from "@cadence/geometry";

interface Star {
    x: number;
    y: number;
    r: number;
    warm: boolean;
}

export const MOON: Pt = [560, 300];

export const STARS: Star[] = (() => {
    const rand = rng(11);
    const out: Star[] = [];
    for (let guard = 0; out.length < 26 && guard < 4000; guard++) {
        const x = 30 + rand() * 1860;
        const y = 30 + rand() * 540;
        const mx = x - MOON[0];
        const my = y - MOON[1];
        const tier = rand();
        const warm = rand() < 0.3;
        if (Math.sqrt(mx * mx + my * my) < 250) continue;
        if (out.some((s) => Math.abs(s.x - x) < 70 && Math.abs(s.y - y) < 50)) continue;
        out.push({ x, y, r: tier < 0.55 ? 0.6 : tier < 0.88 ? 1.1 : 1.8, warm });
    }
    return out;
})();

export const TWINKLE_PAIRS: readonly { a: Pt; b: Pt; dur: number; delay: number }[] = [
    { a: [1250, 84], b: [1470, 196], dur: 4.3, delay: -1.2 },
    { a: [150, 372], b: [296, 236], dur: 5.9, delay: -3.1 },
    { a: [1668, 118], b: [1836, 318], dur: 7.1, delay: -0.4 },
];
