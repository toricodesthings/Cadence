import { n1, rng } from "./loading-geometry";

export const RAIN_FLAT = 0.2;

const FAR_SHORE = 996;
const CENTRE = 850;

export const RAIN_HITS = (() => {
    const rand = rng(57);
    const near = (y: number) => (y - FAR_SHORE) / 66;
    const hit = (x: number, y: number) => ({
        x: n1(x),
        y: n1(y),
        r: n1((13 + 21 * near(y)) * (0.8 + rand() * 0.35)),
        o: n1(0.6 + 0.4 * near(y)),
        dur: n1(2.3 + rand() * 1.5),
        delay: n1(-rand() * 3.8),
    });
    const open = Array.from({ length: 8 }, (_, i) =>
        hit(592 + 96 * i + (rand() - 0.5) * 70, i % 2 ? FAR_SHORE + 6 + rand() * 20 : 1032 + rand() * 30),
    );
    return [...open, hit(1732 + rand() * 40, 1004), hit(1846 + rand() * 40, 1006)].sort(
        (a, b) => Math.abs(a.x - CENTRE) - Math.abs(b.x - CENTRE),
    );
})();
