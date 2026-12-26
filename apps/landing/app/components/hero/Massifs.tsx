import { pt, type Pt } from "~/lib/geometry";
import { PAGODA } from "~/lib/house";
import {
    crag,
    faces,
    LAND_H as H,
    LAND_W as W,
    litEdges,
    ridge,
    ridgeFill,
    strata,
    trace,
    type Summit,
} from "~/lib/terrain";

import { blend, Grad } from "./LandKit";

const GHOST = ridge([
    [0, 112],
    [170, 100],
    [320, 108],
    [480, 92],
    [610, 72],
    [700, 60],
    [770, 70],
    [880, 94],
    [1010, 86],
    [1120, 68],
    [1180, 62],
    [1260, 80],
    [1380, 100],
    [1540, 94],
    [1700, 82],
    [1820, 72],
    [1920, 84],
]);
const PEAKS = crag(
    [
        [0, 132],
        [70, 120],
        [128, 100],
        [172, 94],
        [214, 70],
        [248, 62],
        [284, 40],
        [318, 20],
        [344, 38],
        [372, 52],
        [402, 48],
        [440, 78],
        [492, 98],
        [548, 112],
        [610, 122],
        [668, 130],
        [726, 120],
        [776, 104],
        [816, 94],
        [850, 86],
        [882, 96],
        [934, 112],
        [996, 126],
        [1062, 132],
        [1132, 122],
        [1198, 106],
        [1248, 98],
        [1290, 76],
        [1330, 60],
        [1362, 50],
        [1394, 26],
        [1420, 10],
        [1446, 26],
        [1472, 32],
        [1500, 46],
        [1534, 36],
        [1570, 58],
        [1612, 78],
        [1662, 92],
        [1720, 84],
        [1768, 68],
        [1810, 82],
        [1862, 100],
        [1920, 108],
    ],
    41,
);
const SUMMITS: readonly Summit[] = [
    { x: 318, west: 250, east: 350, lean: 44, seed: 5 },
    { x: 402, west: 30, east: 0, lean: 18, seed: 9 },
    { x: 850, west: 182, east: 212, lean: 26, seed: 11 },
    { x: 1420, west: 358, east: 242, lean: 50, seed: 21 },
    { x: 1534, west: 34, east: 0, lean: 22, seed: 25 },
    { x: 1768, west: 106, east: 152, lean: 28, seed: 27 },
];
const FACES = SUMMITS.map((summit) => faces(PEAKS, summit));
const PEAKS_LIT = FACES.map((f) => f.lit).join("");
const PEAKS_SHADE = FACES.map((f) => f.shade).join("");
const PEAKS_FILL = `${trace(PEAKS)}V${H + 2}H0Z`;
const ROCK = strata(PEAKS, SUMMITS, 44);

const SHRINE: Pt = [1534, 37];
export const SHRINE_LIGHT: Pt = [SHRINE[0], SHRINE[1] - 4.5];

export function Massifs({ id, rim, flip, cloud = 1 }: { id: string; rim?: string; flip?: boolean; cloud?: number }) {
    return (
        <g transform={flip ? `translate(${W}) scale(-1 1)` : undefined}>
            <defs>
                <Grad
                    id={`${id}-ghost`}
                    top="color-mix(in srgb, var(--hero-land-distant) 55%, var(--hero-land-haze))"
                    base="var(--hero-land-haze)"
                />
                <Grad id={`${id}-distant`} top="var(--hero-land-distant)" base="var(--hero-land-haze)" />
                <linearGradient id={`${id}-lit`} gradientUnits="userSpaceOnUse" x1="0" y1="8" x2="0" y2="134">
                    <stop offset="0" stopColor="var(--hero-land-rim)" stopOpacity=".3" />
                    <stop offset="1" stopColor="var(--hero-land-rim)" stopOpacity="0" />
                </linearGradient>
                <linearGradient id={`${id}-shade`} gradientUnits="userSpaceOnUse" x1="0" y1="8" x2="0" y2="134">
                    <stop offset="0" stopColor="var(--hero-land-mid)" stopOpacity=".6" />
                    <stop offset="1" stopColor="var(--hero-land-mid)" stopOpacity="0" />
                </linearGradient>
                <filter id={`${id}-soft`} x="-5%" y="-20%" width="110%" height="140%">
                    <feGaussianBlur stdDeviation="1" />
                </filter>
                <filter id={`${id}-cloud`} x="-30%" y="-200%" width="160%" height="500%">
                    <feGaussianBlur stdDeviation="34 9" />
                </filter>
            </defs>
            <path d={ridgeFill(GHOST)} fill={`url(#${id}-ghost)`} opacity=".5" filter={`url(#${id}-soft)`} />
            <g filter={`url(#${id}-soft)`}>
                <g id={`${id}-peaks`}>
                    <path d={PEAKS_FILL} fill={`url(#${id}-distant)`} />
                    <path d={PEAKS_SHADE} fill={`url(#${id}-shade)`} />
                </g>
                <path className={rim} d={PEAKS_LIT} fill={`url(#${id}-lit)`} />
                <path d={ROCK.cracks} fill={`url(#${id}-shade)`} />
                <path className={rim} d={ROCK.ledges} fill={`url(#${id}-lit)`} />
                <path
                    className={rim}
                    d={litEdges(PEAKS, 1)}
                    fill="none"
                    stroke="var(--hero-land-rim)"
                    strokeWidth="1.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity=".34"
                />
            </g>
            <path
                d={PAGODA}
                transform={`translate(${pt(...SHRINE)})scale(.5)`}
                fill={blend("--hero-land-near", 72, "--hero-land-distant")}
                stroke={blend("--hero-land-rim", 62, "--hero-land-distant")}
                strokeWidth=".8"
            />
            <g
                filter={`url(#${id}-cloud)`}
                fill="color-mix(in srgb, var(--hero-land-haze) 45%, var(--hero-land-distant))"
                opacity={cloud}
            >
                <ellipse cx="300" cy="100" rx="270" ry="13" opacity=".34" />
                <ellipse cx="1470" cy="92" rx="300" ry="14" opacity=".34" />
                <ellipse cx="900" cy="118" rx="320" ry="13" opacity=".3" />
            </g>
        </g>
    );
}
