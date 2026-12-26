import type { BoughSpec } from "~/lib/bough";
import type { Pt } from "~/lib/geometry";

import type { FoliageKind } from "./Foliage";

export const W = 1000;
export const CLOCK = 2000;
export const CROSSING_H = 500;

type SegmentSpec = Omit<BoughSpec, "id" | "dur"> & { h: number; dur?: number };

function chapter(seed: number, words: 1 | -1, w0: number, wEnd: number): SegmentSpec {
    const x = (offset: number) => W / 2 + offset * words;
    const panel = -words as 1 | -1;
    return {
        seed,
        h: 640,
        w0,
        wEnd,
        bloom: { cluster: 2, share: 0.45, size: 15 },
        keys: [
            [x(0), -0.6],
            [x(0), 50],
            [x(-24), 150],
            [x(18), 270],
            [x(-14), 390],
            [x(20), 500],
            [x(0), 590],
            [x(0), 640],
        ],
        forks: [
            { t: 0.07, side: panel, angle: 78, len: 170 },
            { t: 0.15, side: words, angle: 56, len: 58 },
            { t: 0.5, side: panel, angle: 32, len: 54 },
            { t: 0.77, side: words, angle: 44, len: 120 },
            { t: 0.87, side: panel, angle: 58, len: 90 },
        ],
    };
}

const CROWN: Pick<SegmentSpec, "keys" | "forks" | "wEnd" | "h" | "dur"> = {
    h: 490,
    wEnd: 1.8,
    dur: 0.7 * CLOCK,
    keys: [
        [500, -0.6],
        [500, 50],
        [484, 130],
        [512, 220],
        [496, 310],
        [502, 370],
    ],
    forks: [
        { t: 0.18, side: -1, angle: 72, len: 450 },
        { t: 0.32, side: 1, angle: 74, len: 430 },
        { t: 0.58, side: -1, angle: 48, len: 136 },
        { t: 0.7, side: 1, angle: 50, len: 128 },
    ],
};

export const SEGMENTS = {
    prelude: {
        seed: 601,
        h: 720,
        w0: 16,
        wEnd: 14.5,
        bloom: { cluster: 3, share: 0.45, size: 15 },
        keys: [
            [1600, 10],
            [1420, 84],
            [1230, 160],
            [1050, 262],
            [880, 340],
            [720, 446],
            [580, 530],
            [500, 620],
            [500, 670],
            [500, 720],
        ],
        forks: [
            { t: 0.34, side: -1, len: 170 },
            { t: 0.48, side: 1, len: 150 },
            { t: 0.62, side: -1, len: 150 },
            { t: 0.76, side: 1, len: 120 },
        ],
    },
    spring: chapter(613, 1, 14.5, 12.5),
    summer: chapter(727, -1, 12.5, 11),
    autumn: chapter(839, 1, 11, 10),
    emilie: {
        seed: 911,
        h: 900,
        w0: 10,
        wEnd: 9,
        bloom: { cluster: 2, share: 0.45, size: 15 },
        keys: [
            [500, -0.6],
            [500, 36],
            [540, 84],
            [690, 100],
            [860, 130],
            [935, 240],
            [940, 350],
            [890, 440],
            [770, 490],
            [630, 530],
            [530, 610],
            [500, 730],
            [500, 850],
            [500, 900],
        ],
        forks: [
            {
                t: 0.025,
                w: 8,
                path: [
                    [470, 78],
                    [320, 100],
                    [160, 140],
                    [80, 250],
                    [64, 360],
                    [54, 460],
                    [50, 560],
                    [58, 650],
                    [84, 720],
                ],
                forks: [
                    { t: 0.22, side: 1, len: 90 },
                    { t: 0.42, side: -1, len: 70 },
                ],
            },
            { t: 0.2, side: -1, len: 90 },
            { t: 0.32, side: -1, len: 80 },
        ],
    },
    winter: chapter(953, -1, 9, 8.5),
    today: chapter(967, 1, 8.5, 8),
    constellation: {
        seed: 977,
        h: 630,
        w0: 8,
        wEnd: 7,
        bloom: { cluster: 0, share: 0, size: 15 },
        keys: [
            [500, -0.6],
            [500, 50],
            [484, 190],
            [514, 350],
            [492, 490],
            [500, 580],
            [500, 630],
        ],
        forks: [
            { t: 0.3, side: -1, len: 100 },
            { t: 0.62, side: 1, len: 90 },
        ],
    },
    finale: {
        seed: 991,
        w0: 7,
        bloom: { cluster: 3, share: 1, size: 15 },
        ...CROWN,
    },
    "finale-mobile": {
        seed: 997,
        w0: 14,
        bloom: { cluster: 3, share: 1, size: 20 },
        ...CROWN,
    },
} satisfies Record<string, SegmentSpec>;

export function crossing(index: number): SegmentSpec {
    const first = index % 2 ? 1 : -1;
    const second = -first as 1 | -1;
    const lean = 14 * first;
    const enter: readonly Pt[] = index
        ? [
              [1000, 0],
              [1000, 60],
              [974, 170],
              [800, 226 + lean],
              [590, 250 - lean],
          ]
        : [
              [1240, 30],
              [1130, 56],
              [960, 104],
              [780, 140 + lean],
              [590, 200 - lean],
          ];
    return {
        seed: SEGMENTS[FEATURES[index]].seed,
        h: CROSSING_H,
        w0: 14,
        wEnd: 3,
        bloom: { cluster: 2, share: 0.45, size: 24 },
        keys: [...enter, [390, (index ? 290 : 256) + lean], [200, 322 - lean], [40, 366], [0, 440], [0, CROSSING_H]],
        forks: [
            { t: 0.3, side: first, angle: 48, len: 200 },
            { t: 0.45, side: second, angle: 48, len: 180 },
            { t: 0.6, side: first, angle: 48, len: 150 },
            { t: 0.74, side: second, angle: 48, len: 100 },
        ],
    };
}

export type SegmentName = keyof typeof SEGMENTS;

export const FEATURES = ["spring", "summer", "autumn", "emilie", "winter", "today", "constellation"] as const;
export type FeatureName = (typeof FEATURES)[number];

export const FOLIAGE: Record<SegmentName, FoliageKind> = {
    prelude: "ume",
    spring: "ume",
    summer: "wisteria",
    autumn: "maple",
    emilie: "ume",
    winter: "frost",
    today: "ume",
    constellation: "ume",
    finale: "ume",
    "finale-mobile": "ume",
};

export const segmentHeight = (name: SegmentName): number => SEGMENTS[name].h;
