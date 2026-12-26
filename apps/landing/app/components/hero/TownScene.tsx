import { Fragment } from "react";

import { grove, plant, scatter, stand } from "~/lib/flora";
import { cssVars, n1, pt, yAt, type Pt } from "~/lib/geometry";
import { house, type House, type Pane, type Plan } from "~/lib/house";
import { folds, LAND_H as H, LAND_W as W, reeds, ridge, ridgeFill, trace, type Ridge } from "~/lib/terrain";
import { lightColumn, mirror, ripples } from "~/lib/water";

import { BAND, blend, Contact, Glow, Grad, Ground, Mirror, Reeds, Relief, ShoreContact, Trees } from "./LandKit";
import { SHRINE_EAVES, SHRINE_LIGHT } from "./Massifs";

interface Bank extends Ridge {
    shore: readonly Pt[];
}
const bank = (keys: readonly Pt[], shore: readonly Pt[]): Bank => ({
    ...ridge(keys, shore),
    shore,
});

const WEST = bank(
    [
        [0, 222],
        [140, 213],
        [300, 215],
        [440, 221],
        [580, 224],
        [680, 235],
        [730, 247],
        [762, 261],
    ],
    [
        [762, 261],
        [690, 266],
        [540, 267],
        [300, 263],
        [120, 266],
        [0, 264],
    ],
);
const EAST = bank(
    [
        [1156, 262],
        [1196, 248],
        [1262, 236],
        [1390, 225],
        [1560, 219],
        [1740, 212],
        [1920, 220],
    ],
    [
        [1920, 263],
        [1760, 266],
        [1560, 262],
        [1360, 267],
        [1220, 266],
        [1156, 262],
    ],
);
const CAPE_W = ridge([
    [0, 246],
    [70, 250],
    [150, 268],
    [214, 304],
]);
const CAPE_E = ridge([
    [1700, 304],
    [1766, 270],
    [1850, 252],
    [1920, 248],
]);
const BANKS = [WEST, EAST];
const CAPES = [CAPE_W, CAPE_E];

const cluster = (land: Ridge, cx: number, plans: readonly Plan[]): House[] =>
    plans.map((plan) => house(land.line, { ...plan, x: cx + plan.x }));

export const HORIZON = 212;
const SHORE = 262;
const GLOW_TOP = 150;
const TOWN_SQUASH = 0.6;
const QUAY = 594;
const EDGE = 312;
const MARKET = 1392;
const LANE_END = 1640;

const [REAR, FRONT]: readonly House[][] = [
    [
        ...cluster(WEST, EDGE, [
            { x: -35, w: 30, h: 16, sink: 0, panes: "01" },
            {
                x: 35,
                w: 33,
                h: 18,
                side: 16,
                sink: 2,
                panes: "10s",
                upper: { h: 15, panes: "01" },
            },
        ]),
        ...cluster(WEST, QUAY, [
            { x: -125, w: 44, h: 20, side: 19, sink: 2, panes: "01d" },
            {
                x: 0,
                w: 57,
                h: 34,
                side: 29,
                sink: 8,
                panes: "111s",
                upper: { h: 30, panes: "11s" },
            },
            { x: 108, w: 41, h: 22, side: 17, sink: 0, panes: "11", chimney: true },
        ]),
        ...cluster(EAST, MARKET, [
            { x: -60, w: 41, h: 20, side: 19, sink: 1, panes: "01d" },
            {
                x: 24,
                w: 49,
                h: 26,
                side: 23,
                sink: 2,
                panes: "111s",
                upper: { h: 22, panes: "10d" },
                chimney: true,
            },
            { x: 109, w: 38, h: 18, side: 16, sink: 1, panes: "10" },
        ]),
        ...cluster(EAST, LANE_END, [
            { x: -27, w: 33, h: 16, side: 15, sink: 1, panes: "01" },
            { x: 33, w: 27, h: 15, side: 12, sink: 3, panes: "10" },
        ]),
    ],
    [
        ...cluster(WEST, EDGE, [{ x: -5, w: 38, h: 15, side: 16, sink: 20, panes: "110" }]),
        ...cluster(WEST, QUAY, [
            {
                x: -71,
                w: 54,
                h: 20,
                side: 23,
                sink: 20,
                panes: "1011s",
                chimney: true,
            },
            { x: 66, w: 46, h: 19, side: 18, sink: 21, panes: "011d" },
        ]),
        ...cluster(EAST, MARKET, [
            { x: -27, w: 46, h: 19, side: 20, sink: 20, panes: "110s" },
            { x: 73, w: 60, h: 19, side: 22, sink: 22, panes: "0110d" },
        ]),
    ],
];
const visible = ({ d, points }: House["litEaves"][number]) => {
    const runs: Pt[][] = [[]];
    for (const p of points) {
        if (FRONT.some((f) => f.hides(p))) runs.push([]);
        else runs[runs.length - 1].push(p);
    }
    if (runs.length === 1) return [{ d, points }];
    return runs.filter((run) => run.length > points.length / 2).map((run) => ({ d: trace(run), points: run }));
};
const ROWS = [
    REAR.map((h) => ({
        ...h,
        panes: h.panes.map((p) => ({
            ...p,
            lit: p.lit && !FRONT.some((f) => f.hides([p.x, p.y])),
        })),
        litEaves: h.litEaves.flatMap(visible),
    })),
    FRONT,
];
const HOUSES = ROWS.flat();

const BEHIND = plant(
    grove(WEST.line, 190, 9, 130, 30, { seed: 79 }),
    grove(WEST.line, 430, 8, 110, 34, { seed: 31 }),
    grove(WEST.line, 640, 7, 110, 30, { seed: 37 }),
    grove(EAST.line, 1300, 6, 90, 28, { seed: 71 }),
    grove(EAST.line, 1540, 9, 130, 32, { seed: 29 }),
    grove(EAST.line, 1760, 9, 150, 34, { seed: 83 }),
);
const ASHORE = plant(
    scatter(WEST.line, 744, 748, 1, 36, { seed: 73, focal: 0 }),
    scatter(EAST.line, 1236, 1262, 2, 26, { seed: 97 }),
);
const FRAMING = plant(
    grove(CAPE_W.line, 60, 9, 170, 58, { seed: 23, focal: 5 }),
    grove(CAPE_E.line, 1870, 8, 150, 56, { seed: 83, focal: 1 }),
);
const FOLDS = folds(WEST.line, 110, 34, 1, 7, 264) + folds(EAST.line, 110, 34, 1, 8, 264);
const CAPE_REEDS =
    reeds(
        CAPE_W.line,
        [
            [146, 22],
            [176, 26],
        ],
        1,
        31,
    ) +
    reeds(
        CAPE_E.line,
        [
            [1738, 25],
            [1772, 18],
        ],
        1,
        33,
    );

const PIER = { x0: 470, x1: 604, y: 280 };
const POSTS = [476, 512, 548, 584].map((x) => `M${x} ${PIER.y + 3.5}h3v10.5h-3z`).join("");
const PIER_POST: Pt = [598, PIER.y - 13];
const PIER_D = `M${PIER.x0} ${PIER.y}H${PIER.x1}v3.5H${PIER.x0}zM516 ${PIER.y}l8-14h10l-4 14z${POSTS}M597 ${PIER.y}v-12h2v12z`;
const PLANKS = Array.from({ length: 14 }, (_, i) => `M${PIER.x0 + 6 + i * 9} ${PIER.y + 0.5}v2.5`).join("");

const LANE_D = "M528 262Q566 254 626 257T728 252M1250 255Q1330 260 1400 260T1580 252";
const POSTS_LIT: readonly Pt[] = [
    [636, 254],
    [712, 250],
    [1264, 251],
    [1536, 251],
];

interface Wire {
    a: Pt;
    b: Pt;
    sag: number;
    count: number;
}
const hang = (land: Ridge, x: number, up: number): Pt => [x, yAt(land.line, x) + 6 - up];
const WIRES: readonly Wire[] = [
    {
        a: hang(WEST, QUAY - 90, 45),
        b: hang(WEST, QUAY - 25, 78),
        sag: 6,
        count: 4,
    },
    {
        a: hang(EAST, MARKET + 63, 75),
        b: hang(EAST, MARKET + 123, 32),
        sag: 5,
        count: 4,
    },
];
const along = ({ a, b, sag }: Wire, t: number): Pt => [
    n1(a[0] + (b[0] - a[0]) * t),
    n1(a[1] + (b[1] - a[1]) * t + 4 * sag * t * (1 - t)),
];
const WIRE_D = WIRES.map(
    (w) => `M${pt(...w.a)}Q${pt((w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2 + w.sag * 2)} ${pt(...w.b)}`,
).join("");
const BULBS = WIRES.flatMap((w) => Array.from({ length: w.count }, (_, i) => along(w, (i + 1) / (w.count + 1))));

const shoreAt = (x: number) => {
    const near = BANKS.find(({ keys }) => x >= keys[0][0] && x <= keys[keys.length - 1][0]);
    return near && yAt([...near.shore].reverse(), x);
};
const SHORE_D = BANKS.map(ridgeFill).join("") + CAPES.map(({ top }) => top).join("") + `M${PIER.x0} 294H${PIER.x1}`;

const paneAt = ({ x, y, size, side }: Pane) =>
    side ? `matrix(${n1(size * 0.62)} ${n1(-size * 0.31)} 0 ${size} ${x} ${y})` : `translate(${x} ${y})scale(${size})`;

const PANE = "M-.44-.62h.36v.54h-.36zM.08-.62h.36v.54h-.36zM-.44.04h.36v.58h-.36zM.08.04h.36v.58h-.36z";

function Row({ houses }: { houses: readonly House[] }) {
    const all = (part: "wall" | "flank" | "roof" | "gable" | "stack" | "eave" | "ridge" | "foot") =>
        houses.map((h) => h[part]).join("");
    return (
        <>
            <Ground d={all("foot")} />
            <path d={all("stack")} fill={blend("--hero-land-far", 45, "--hero-land-near")} />
            <path d={all("wall")} fill="url(#hl-wall)" />
            <path d={all("flank")} fill="url(#hl-flank)" />
            <path d={all("eave")} fill="var(--color-twilight-void)" opacity=".5" />
            {houses.flatMap(({ panes }) =>
                panes.map((p) => <use key={`${p.x},${p.y}`} href="#hl-sash" transform={paneAt(p)} />),
            )}
            <path d={all("gable")} fill="url(#hl-gable)" />
            <path d={all("roof")} fill="url(#hl-roof)" />
            <path
                d={all("ridge")}
                fill="none"
                stroke="var(--hero-land-rim)"
                strokeWidth=".8"
                strokeLinejoin="round"
                strokeLinecap="round"
                opacity=".55"
            />
        </>
    );
}

export function TownDefs() {
    return (
        <>
            <Grad
                id="hl-wall"
                top={blend("--hero-wood", 34, "--hero-land-near")}
                base={blend("--hero-wood-lit", 52, "--hero-land-near")}
            />
            <Grad
                id="hl-flank"
                top={blend("--hero-wood", 16, "--hero-land-near")}
                base={blend("--hero-wood", 40, "--hero-land-near")}
            />
            <Grad
                id="hl-roof"
                top={blend("--hero-land-distant", 72, "--hero-land-mid")}
                base={blend("--hero-land-mid", 70, "--hero-land-distant")}
            />
            <Grad
                id="hl-gable"
                top={blend("--hero-land-mid", 80, "--hero-land-near")}
                base={blend("--hero-land-near", 80, "--hero-land-mid")}
            />
            <Grad
                id="hl-lake"
                top={blend("--hero-land-haze", 40, "--hero-land-far")}
                base={blend("--hero-land-far", 26, "--color-twilight-void")}
            />
            <path id="hl-sash" d="M-.62-.8h1.24v1.6h-1.24z" fill="var(--color-twilight-void)" />
            <g id="hl-houses">
                {ROWS.map((houses, i) => (
                    <Row key={i} houses={houses} />
                ))}
            </g>
            <g id="hl-town">
                <Mirror id="hl-shore" y={SHORE} squash={TOWN_SQUASH} strength={0.9}>
                    <use href="#hl-houses" />
                    <use href="#hl-ashore" />
                </Mirror>
                <clipPath id="hl-dry">
                    <rect width={W} height={HORIZON} />
                </clipPath>
                <g clipPath="url(#hl-dry)">
                    <Contact id="hl-bank-ao" land={BANKS} />
                </g>
                <ShoreContact id="hl-shore-ao" d={SHORE_D} />
                <clipPath id="hl-bank">
                    <path id="hl-bank-land" d={BANKS.map(ridgeFill).join("")} />
                </clipPath>
                <use href="#hl-bank-land" fill="url(#hl-near)" />
                <path
                    d={BANKS.map(({ foot }) => foot.replace("L", "M")).join("")}
                    fill="none"
                    stroke="var(--hero-land-rim)"
                    strokeWidth=".9"
                    opacity=".28"
                />
                <Relief id="hl-bank-r" land={BANKS} shape="hl-bank-land" moon={1} depth={0.35} />
                <path d={FOLDS} fill="var(--color-twilight-void)" opacity=".3" clipPath="url(#hl-bank)" />
                <Trees id="hl-behind-foot" flora={BEHIND} tone="terrace" moon={1} />
                <use href="#hl-houses" />
                <path
                    d={LANE_D}
                    fill="none"
                    stroke="var(--hero-lamp)"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    opacity=".16"
                />
                <g id="hl-ashore">
                    <Trees id="hl-ashore-foot" flora={ASHORE} tone="terrace" moon={1} ground="hl-bank" />
                </g>
                <path d={WIRE_D} fill="none" stroke="var(--color-twilight-void)" strokeWidth=".9" />
                <path d={PIER_D} fill={blend("--hero-wood-lit", 48, "--color-twilight-void")} />
                <path d={PLANKS} stroke="var(--color-twilight-void)" strokeWidth=".8" />
                <path
                    d={`M${PIER.x0} ${PIER.y}H${PIER.x1}`}
                    stroke="var(--hero-land-rim)"
                    strokeWidth=".7"
                    opacity=".4"
                />
                <path d={CAPES.map(ridgeFill).join("")} fill="url(#hl-near)" />
                <Trees id="hl-cape-foot" flora={FRAMING} tone="near" moon={1} />
                <Reeds d={CAPE_REEDS} />
            </g>
        </>
    );
}

function Lamp({ x, y, r }: { x: number; y: number; r: number }) {
    return <use href="#hl-lamp-dot" transform={`translate(${n1(x)} ${n1(y)})scale(${r})`} />;
}

const DISTRICTS = [EDGE, QUAY, MARKET, LANE_END];
const districtOf = (x: number) =>
    DISTRICTS.reduce((best, cx, i) => (Math.abs(cx - x) < Math.abs(DISTRICTS[best] - x) ? i : best), 0);
const LIT_HOUSES = HOUSES.map(({ panes }) => panes.filter(({ lit }) => lit)).filter((panes) => panes.length > 0);
const LIT = LIT_HOUSES.flat();
const LAMPS: readonly Pt[] = [...POSTS_LIT, PIER_POST];

export const DISTRICT_IDS = DISTRICTS.map((_, i) => `hl-lit${i}`);
const homeId = (i: number) => `hl-home${i}`;
const postId = (i: number) => `hl-post${i}`;
export const WARM_IDS = DISTRICTS.map((_, i) => `hl-warm${i}`);

const EMBER = "var(--hero-hearth)";
const HEARTHS: readonly (readonly [x: number, y: number, rx: number, ry: number])[] = [
    [EDGE, 244, 112, 30],
    [QUAY, 250, 200, 40],
    [MARKET + 10, 250, 188, 38],
    [LANE_END, 224, 100, 20],
];
const SPILL_REACH = 64;

interface Light {
    id: string;
    box: readonly [x: number, y: number, w: number, h: number];
}
const lightAround = (id: string, points: readonly Pt[], padX: number, padY = padX): Light => {
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    const [x, y] = [Math.min(...xs) - padX, Math.min(...ys) - padY];
    return { id, box: [n1(x), n1(y), n1(Math.max(...xs) + padX - x), n1(Math.max(...ys) + padY - y)] };
};
export const LAMP_LIGHTS: readonly Light[] = [
    lightAround("hl-shrine", [SHRINE_LIGHT], 48, 24),
    ...LIT_HOUSES.map((panes, i) =>
        lightAround(
            homeId(i),
            panes.map(({ x, y }): Pt => [x, y]),
            Math.max(...panes.map(({ size }) => size)) * 4,
        ),
    ),
    ...LAMPS.map((lamp, i) => lightAround(postId(i), [lamp], 14)),
];
export const BOUNCE_LIGHTS: readonly Light[] = HEARTHS.map(([cx, cy, rx], i) =>
    lightAround(WARM_IDS[i], [[cx, cy]], rx + 40, 60),
);

export function LightPatch({ light: { id, box }, className, at }: { light: Light; className: string; at: number }) {
    const [x, y, w, h] = box;
    return (
        <svg
            className={className}
            viewBox={box.join(" ")}
            aria-hidden="true"
            focusable="false"
            style={cssVars({
                "--x": `${(x / W) * 100}%`,
                "--y": `${(y / H) * 100}%`,
                "--w": `${(w / W) * 100}%`,
                "--h": `${(h / H) * 100}%`,
                "--at": `${at}ms`,
            })}
        >
            <use href={`#${id}`} />
        </svg>
    );
}
const LIGHTS: readonly Pt[] = [...LIT.map(({ x, y }): Pt => [x, y]), ...LAMPS, ...BULBS];

const CANOPY = [...BEHIND.trees, ...ASHORE.trees].flatMap((tree) => {
    const covered = (p: Pt) => !ASHORE.trees.includes(tree) && HOUSES.some((h) => h.hides(p));
    const crown: Pt = [tree.x, tree.b - tree.h * 0.55];
    const away = ([x, y]: Pt) => Math.hypot(x - crown[0], y - crown[1]);
    const [lx, ly] = LIGHTS.reduce((best, light) => (away(light) < away(best) ? light : best));
    const side = lx < crown[0] ? 1 : -1;
    const lip: Pt = [crown[0] - side * tree.h * 0.2, crown[1]];
    if (away([lx, ly]) > SPILL_REACH || covered(lip)) return [];
    return { ...tree, side };
});

function Warmth({ id, district }: { id: string; district: number }) {
    const [cx, cy, rx, ry] = HEARTHS[district];
    const shore = shoreAt(cx) ?? SHORE;
    const canopy = CANOPY.filter(({ x }) => districtOf(x) === district);
    return (
        <g id={id}>
            <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="url(#hl-hearth)" />
            <ellipse cx={cx} cy={shore} rx={n1(rx * 0.8)} ry="4" fill="url(#hl-hearth)" />
            <path
                d={HOUSES.flatMap(({ litEaves }) => litEaves)
                    .filter(({ points }) => districtOf(points[0][0]) === district)
                    .map(({ d }) => d)
                    .join("")}
                fill="none"
                stroke={EMBER}
                strokeWidth="1.3"
                strokeLinecap="round"
                opacity=".5"
            />
            {canopy.map(({ side, ...tree }) => (
                <use
                    key={tree.x}
                    href={`#${tree.id}-s`}
                    style={cssVars({ "--s": `url(#hl-spill${side})` })}
                    transform={stand(tree, 1)}
                />
            ))}
        </g>
    );
}

export function LampDefs() {
    return (
        <>
            <Glow
                id="hl-lamp"
                tiers={[
                    [0, "color-mix(in srgb, var(--hero-lamp) 70%, white)", 0.7],
                    [0.2, "var(--hero-lamp)", 0.32],
                    [0.5, EMBER, 0.09],
                ]}
            />
            <Glow
                id="hl-hearth"
                tiers={[
                    [0, EMBER, 0.34],
                    [0.38, EMBER, 0.17],
                    [0.7, "var(--accent-ember)", 0.045],
                ]}
            />
            {[1, -1].map((side) => (
                <linearGradient key={side} id={`hl-spill${side}`} x1={side === 1 ? 0 : 1} x2={side === 1 ? 1 : 0}>
                    <stop offset="0" stopColor={EMBER} stopOpacity=".5" />
                    <stop offset=".14" stopColor={EMBER} stopOpacity=".12" />
                    <stop offset=".4" stopColor={EMBER} stopOpacity="0" />
                </linearGradient>
            ))}
            <g id="hl-lamp-dot">
                <circle r="9" fill="url(#hl-lamp)" />
                <circle r="1" fill="var(--hero-lamp)" />
            </g>
            <g id="hl-shrine">
                <ellipse cx={SHRINE_LIGHT[0]} cy={SHRINE_LIGHT[1] + 8} rx="44" ry="13" fill="url(#hl-hearth)" />
                <path d={SHRINE_EAVES} fill="none" stroke={EMBER} strokeWidth=".8" />
                <Lamp x={SHRINE_LIGHT[0]} y={SHRINE_LIGHT[1]} r={1.1} />
            </g>
            {WARM_IDS.map((id, i) => (
                <Warmth key={id} id={id} district={i} />
            ))}
            <clipPath id="hl-open-water">
                <path d={`M0 ${SHORE}H${W}V${H + 2}H0Z${PIER_D}`} clipRule="evenodd" />
            </clipPath>
            <path id="hl-glade" d={MOON_GLADE} />
            {SHEEN.map((sheen, k) => (
                <Fragment key={sheen}>
                    <path id={`hl-gleam${k}`} d={GLEAMS.filter((_, i) => i % 2 === k).join("")} />
                    <path id={`hl-sheen${k}`} d={sheen} />
                </Fragment>
            ))}
            <g id="hl-pane">
                <circle r="3.6" fill="url(#hl-hearth)" />
                <path d={PANE} fill={blend("--hero-lamp", 74, "--hero-wood-lit")} />
            </g>
            {DISTRICT_IDS.map((id, i) => (
                <g key={id} id={id}>
                    {LIT_HOUSES.map(
                        (panes, home) =>
                            districtOf(panes[0].x) === i && (
                                <g key={home} id={homeId(home)}>
                                    {panes.map((p) => (
                                        <use key={`${p.x},${p.y}`} href="#hl-pane" transform={paneAt(p)} />
                                    ))}
                                </g>
                            ),
                    )}
                    {LAMPS.map(
                        ([x, y], post) =>
                            districtOf(x) === i && (
                                <g key={post} id={postId(post)}>
                                    <Lamp x={x} y={y} r={1.3} />
                                </g>
                            ),
                    )}
                </g>
            ))}
        </>
    );
}

const spot = (x: number, y: number, k: number) => ({
    "--x": `${n1((x / W) * 100)}%`,
    "--b": `${n1(((H - y) / H) * 100)}%`,
    "--k": k,
});

const columnsUnder = (lights: readonly number[], width: number, reach: number) => {
    const groups: number[][] = [];
    for (const x of [...lights].sort((a, b) => a - b)) {
        const last = groups.at(-1);
        if (last && x - last[last.length - 1] < 17) last.push(x);
        else groups.push([x]);
    }
    return groups.flatMap((xs) => {
        const x = (xs[0] + xs[xs.length - 1]) / 2;
        const y = shoreAt(x);
        return y
            ? lightColumn({
                  x,
                  y: y + 1,
                  reach,
                  width: width + xs.length,
                  seed: Math.round(x),
              })
            : [];
    });
};
const GLEAMS = [
    ...columnsUnder(
        LIT.map(({ x }) => x),
        4.5,
        34,
    ),
    ...columnsUnder(
        LAMPS.map(([x]) => x),
        3.5,
        24,
    ),
    ...columnsUnder(
        BULBS.map(([x]) => x),
        2,
        12,
    ),
];
const MOON_GLADE = lightColumn({ x: 0, y: 266, reach: 36, width: 17, seed: 3 });
const SHEEN = [ripples([820, 1030], [215, 240], 12, 4), ripples([790, 1140], [220, 296], 16, 9)];

const SMOKE = HOUSES.flatMap(({ chimney }) => (chimney ? [chimney] : []));

function Streak({ id, y, end }: { id: string; y: number; end: number }) {
    return (
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1={y} x2="0" y2={end}>
            <stop offset="0" stopColor="var(--hero-lamp)" stopOpacity=".62" />
            <stop offset="1" stopColor="var(--hero-lamp)" stopOpacity=".06" />
        </linearGradient>
    );
}

export function TownLife({ id, moon }: { id: string; moon: number }) {
    return (
        <>
            {[0, 1].map((k) => (
                <svg
                    key={k}
                    {...BAND}
                    viewBox={`0 ${GLOW_TOP} ${W} ${H - GLOW_TOP}`}
                    className="town-gleam"
                    strokeLinecap="round"
                    style={cssVars({ "--k": k })}
                >
                    <Streak id={`${id}-streak${k}`} y={SHORE} end={H} />
                    <g clipPath="url(#hl-open-water)">
                        {k === 0 ? (
                            <use href="#hl-glade" x={moon} stroke="var(--hero-moon)" strokeWidth=".9" opacity=".4" />
                        ) : (
                            <g transform={mirror(SHORE, TOWN_SQUASH)} opacity=".5">
                                {DISTRICT_IDS.map((lit) => (
                                    <use key={lit} href={`#${lit}`} />
                                ))}
                            </g>
                        )}
                        <use href={`#hl-gleam${k}`} stroke={`url(#${id}-streak${k})`} strokeWidth="1.3" />
                    </g>
                    <use href={`#hl-sheen${k}`} stroke="var(--hero-moon)" strokeWidth=".9" opacity={k ? 0.16 : 0.42} />
                    {BULBS.filter((_, i) => i % 2 === k).map(([x, y]) => (
                        <Lamp key={x} x={x} y={y + 2} r={0.9} />
                    ))}
                </svg>
            ))}
            {SMOKE.flatMap(([x, y], k) =>
                [0, 1].map((i) => (
                    <span key={`${x}-${i}`} className="town-smoke" style={cssVars(spot(x, y, k * 2 + i))} />
                )),
            )}
        </>
    );
}

const HULL = "M-23,0Q0,7 24,0L18,5Q0,9 -17,5Z";
const WAKE = lightColumn({ x: 0, y: 8, reach: 22, width: 4.5, seed: 12 });

export function Boat({ id, x, y, s, k }: { id: string; x: number; y: number; s: number; k: number }) {
    return (
        <div
            className="town-boat"
            style={cssVars({
                ...spot(x, y + 22 * s, k),
                "--w": `${n1((60 * s * 100) / W)}%`,
            })}
        >
            <svg viewBox="-30 -28 60 50" aria-hidden="true" focusable="false">
                <Streak id={`${id}-wake${k}`} y={6} end={30} />
                <g fill="var(--color-twilight-void)">
                    <ellipse cy="7" rx="23" ry="3.4" opacity=".4" />
                    <path d={HULL} transform="matrix(1 0 0 -.8 0 13)" opacity=".45" />
                </g>
                <path d={HULL} fill="var(--hero-land-near)" />
                <path d="M0,0V-10" stroke="var(--hero-land-near)" strokeWidth="1.4" />
                <g className="town-boat-light">
                    <path d={WAKE} stroke={`url(#${id}-wake${k})`} strokeWidth="1.3" strokeLinecap="round" />
                    <Lamp x={0} y={-10} r={1.6} />
                </g>
            </svg>
        </div>
    );
}
