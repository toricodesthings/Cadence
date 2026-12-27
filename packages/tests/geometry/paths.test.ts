import { expect, it } from "vitest";
import { folds, lightColumn, mirror, num, pair, ripples, smoothPath, trace, type Pt } from "@cadence/geometry";

const numbers = (d: string) => (d.match(/-?\d*\.?\d+/g) ?? []).map(Number);

it("packs numbers without a leading zero and drops the comma before a minus", () => {
    expect([0.5, -0.5, 12.34, 0].map(num)).toEqual([".5", "-.5", "12.3", "0"]);
    expect(pair(0.5, -2)).toBe(".5-2");
    expect(pair(-1, 0.25)).toBe("-1,.3");
});

it("traces a relative polyline that lands on the last point without drift", () => {
    const line = Array.from({ length: 200 }, (_, i): Pt => [i * 1.04, i * 0.37]);
    const [x, y, ...steps] = numbers(trace(line));
    const end = steps.reduce((at, step, i) => (i % 2 ? [at[0], at[1] + step] : [at[0] + step, at[1]]), [x, y]);
    expect(end[0]).toBeCloseTo(207, 5);
    expect(end[1]).toBeCloseTo(73.6, 5);
});

it("draws one cubic per key and passes through every key", () => {
    const keys: Pt[] = [
        [0, 10],
        [30, 4.5],
        [70, 22],
        [90, 0],
    ];
    const [start, ...cubics] = smoothPath(keys).split("c");
    expect(numbers(start)).toEqual([0, 10]);
    let at = [0, 10];
    cubics.forEach((cubic, i) => {
        const [dx, dy] = numbers(cubic).slice(-2);
        at = [at[0] + dx, at[1] + dy];
        expect(at[0]).toBeCloseTo(keys[i + 1][0], 5);
        expect(at[1]).toBeCloseTo(keys[i + 1][1], 5);
    });
    expect(cubics).toHaveLength(3);
});

it("keeps every fold above its floor and falls away from the moon", () => {
    const line: Pt[] = [
        [0, 100],
        [400, 160],
        [800, 120],
    ];
    for (const moon of [1, -1] as const) {
        const cut = folds(line, 40, 90, moon, 7, 190).split("M").slice(1);
        expect(cut.length).toBeGreaterThan(5);
        for (const fold of cut) {
            const [, y, , , run, fall] = numbers(fold);
            expect(y + fall).toBeLessThanOrEqual(190.1);
            expect(Math.sign(run)).toBe(moon);
        }
    }
});

it("breaks a light into the same bars every time, all inside its reach and wider toward the viewer", () => {
    const light = { x: 100, y: 10, reach: 40, width: 6, seed: 3 };
    const d = lightColumn(light);
    expect(lightColumn(light)).toBe(d);
    const bars = d.split("M").slice(1).map(numbers);
    expect(bars.length).toBeGreaterThan(6);
    expect(bars.every(([, y]) => y >= 10 && y <= 50)).toBe(true);
    const length = (part: number[][]) => part.reduce((sum, [, , h]) => sum + h, 0) / part.length;
    const half = Math.floor(bars.length / 2);
    expect(length(bars.slice(half))).toBeGreaterThan(length(bars.slice(0, half)));
});

it("keeps ripples inside their band and mirrors around the waterline", () => {
    const bars = ripples([0, 400], [20, 60], 12, 5).split("M").slice(1).map(numbers);
    expect(bars.every(([x, y, h]) => x >= 0 && x + h <= 400.2 && y >= 20 && y <= 60)).toBe(true);
    const [, , , squash, , shift] = numbers(mirror(985, 0.2));
    expect(985 * squash + shift).toBeCloseTo(985);
});
