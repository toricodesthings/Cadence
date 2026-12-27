import { expect, it } from "vitest";
import { PIER_D, TERRACE_D, type Pt } from "../../../../app/components/shared/loading/loading-geometry";
import { RAIN_FLAT, RAIN_HITS } from "../../../../app/components/shared/loading/rain-hits";

const shapes = `${PIER_D} ${TERRACE_D}`
    .split("Z")
    .filter((d) => d.trim())
    .map((d) => [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(([, x, y]): Pt => [Number(x), Number(y)]));

const inside = ([x, y]: Pt, shape: readonly Pt[]) =>
    shape.reduce((odd, [ax, ay], i) => {
        const [bx, by] = shape[(i + 1) % shape.length];
        return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !odd : odd;
    }, false);

const waterlineAt = (x: number) => {
    const t = (x % 960) / 960;
    return 985 + 2 * t * (1 - t) * (x < 960 ? -20 : 20);
};

it("reads the pier and terrace shapes", () => {
    expect(shapes).toHaveLength(16);
    expect(shapes.some((shape) => inside([400, 1000], shape))).toBe(true);
});

it("keeps every rain ring on open water at its widest", () => {
    for (const { x, y, r } of RAIN_HITS)
        for (const reach of [0, 0.35, 0.7, 1])
            for (let a = 0; a < Math.PI * 2; a += Math.PI / 24) {
                const point: Pt = [x + r * reach * Math.cos(a), y + r * reach * RAIN_FLAT * Math.sin(a)];
                expect(point[0]).toBeGreaterThan(0);
                expect(point[0]).toBeLessThan(1920);
                expect(point[1]).toBeGreaterThan(waterlineAt(point[0]));
                expect(point[1]).toBeLessThan(1080);
                expect(shapes.filter((shape) => inside(point, shape))).toEqual([]);
            }
});
