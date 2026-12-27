import type { SVGAttributes } from "react";
import { Snowfall } from "./Snowfall";
import {
    foliage,
    GINKGO_HALF,
    GINKGO_LEAF,
    GINKGO_VEINS,
    leafDabs,
    MAPLE_HALF,
    MAPLE_LEAF,
    MAPLE_VEINS,
    PIER_D,
    pt,
    ripples,
    rng,
    roofTiles,
    snowLedge,
    snowRoof,
    TERRACE_D,
    wallFrame,
    wallShade,
    wallTexture,
    WATER_D,
    WATERLINE,
    type Roof,
    type Walls,
} from "./loading-geometry";

const LANTERN_BODY = "M -17,-26 Q 0,-33 17,-26 Q 19,-4 13,15 Q 0,19 -13,15 Q -19,-4 -17,-26 Z";
const LANTERN_BODIES: Record<string, readonly [string, string, string, string]> = {
    amber: ["#FFF2C4", "var(--loading-flame-mid)", "#F7A03A", "#E4782C"],
    honey: ["#FFF6D6", "#FFE08A", "#F5B550", "#E08A34"],
    vermilion: ["#FFE9C0", "#FFB866", "#F57A3A", "#DC4A24"],
};

const BULBS: readonly (readonly [number, number, number])[] = [
    [50, 20, 3],
    [100, 35, 3],
    [150, 40, 4],
    [200, 35, 3],
    [250, 20, 3],
];
const BULB_COLORS = ["#ff5a4a", "#9be27a", "#ffd166", "#7fd0ff", "#ff5a4a"];
const garland = (x0: number, x1: number, y: number, loops: number) => {
    const w = (x1 - x0) / loops;
    return {
        d:
            `M${x0},${y}` +
            Array.from(
                { length: loops },
                (_, i) => `Q${pt(x0 + w * (i + 0.5), y + 9)} ${pt(x0 + w * (i + 1), y)}`,
            ).join(""),
        bows: Array.from({ length: loops + 1 }, (_, i) => `M${pt(x0 + w * i - 3.4, y - 1)}h6.8l-3.4,6Z`).join(""),
    };
};
const GARLAND_C = garland(8, 192, 6, 4);
const GARLAND_B = garland(14, 136, 92, 3);
const MULLIONS = "M7,2h2v20h-2zM2,10h12v2h-12z";
const ROOF_RIM = {
    stroke: "var(--loading-rim)",
    strokeWidth: 1,
    opacity: 0.4,
    strokeLinecap: "round" as const,
};
const ROOFS = {
    a: {
        eave: [-15, 95, -5, 15],
        ridge: [5, 75, -40, -30],
        side: [
            [150, -30],
            [130, -65],
        ],
    },
    lower: {
        eave: [-25, 175, 100, 130],
        ridge: [10, 140, 40, 50],
        side: [
            [260, 60],
            [225, 0],
        ],
    },
    upper: {
        eave: [-5, 155, -20, 0],
        ridge: [25, 125, -75, -60],
        side: [
            [225, -55],
            [195, -110],
        ],
    },
    c: {
        eave: [-20, 220, 0, 20],
        ridge: [20, 180, -60, -45],
        side: [
            [290, -35],
            [250, -90],
        ],
    },
} as const satisfies Record<string, Roof>;

const ROOF_SNOW = {
    a: snowRoof(ROOFS.a, 321),
    lower: snowRoof(ROOFS.lower, 322),
    upper: snowRoof(ROOFS.upper, 323),
    c: snowRoof(ROOFS.c, 324),
};
const RoofSnow = ({ of }: { of: keyof typeof ROOFS }) => (
    <>
        <Snowfall id={`ls-snow-${of}-s`} d={ROOF_SNOW[of].side} fill="ls-snow-far" grain />
        <Snowfall id={`ls-snow-${of}`} d={ROOF_SNOW[of].front} grain />
    </>
);
const DRIFTS = {
    b: snowLedge(() => 220, -5, 154, 6, 342),
    c: snowLedge(() => 60, -5, 204, 5, 343),
};
const GRAIN = (() => {
    const rand = rng(331);
    const specks = (n: number) =>
        Array.from(
            { length: n },
            () => `M${Math.round(rand() * 88)},${Math.round(rand() * 54)}h${Math.round(rand() * rand() * 3)}`,
        ).join("");
    return [specks(35), specks(30)];
})();

function RoofTiles({ of }: { of: Roof }) {
    const { courses, seams, eave, ridge } = roofTiles(of);
    return (
        <g fill="none">
            <path d={seams} stroke="var(--loading-roof-side-end)" strokeWidth=".8" opacity=".3" />
            <path d={courses} stroke="var(--loading-roof-side-end)" strokeWidth="1.6" opacity=".42" />
            <path d={eave} stroke="var(--loading-roof-side-end)" strokeWidth="4" />
            <path
                d={eave}
                stroke="var(--loading-roof-front-start)"
                strokeWidth="2"
                strokeDasharray="2.6 2.2"
                opacity=".75"
            />
            <path d={ridge} stroke="var(--loading-roof-side-end)" strokeWidth="4" strokeLinecap="round" />
            <path d={ridge} transform="translate(-.4 -1.8)" {...ROOF_RIM} />
        </g>
    );
}

const Eave = ({ d }: { d: string }) => (
    <path className="ls-warm" d={d} fill="none" stroke="url(#ls-eave)" strokeWidth="4" />
);

type TimberProps = { walls: Walls; posts: readonly number[]; rail: number; seed: number; plaster?: boolean };

const Timber = ({ walls, posts, rail, seed, plaster }: TimberProps) => {
    const { coat, dark, light, seams, grain } = wallTexture(walls, rail, seed, plaster);
    return (
        <>
            {coat && <path d={coat} fill="var(--ls-plaster)" />}
            <path d={dark} fill="var(--loading-building-front-top)" opacity=".26" />
            <path d={light} fill="var(--ls-plaster)" opacity=".2" />
            <path d={seams} fill="none" stroke="var(--loading-building-back-top)" strokeWidth=".9" opacity=".5" />
            <path d={grain} fill="none" stroke="var(--loading-building-back-top)" strokeWidth=".5" opacity=".38" />
            <path
                d={wallFrame(walls, posts, rail)}
                fill="none"
                stroke="var(--loading-building-front-top)"
                strokeWidth="2.6"
                opacity=".72"
            />
            <path d={wallShade(walls)} fill="var(--loading-building-back-top)" opacity=".58" />
        </>
    );
};

const CROWNS = {
    "ls-crown-a": {
        shade: foliage(
            [
                [-8, -22, 54, 26, 11],
                [22, -26, 40, 26, 9],
                [-14, -40, 34, 18, 8],
            ],
            71,
        ),
        body: foliage(
            [
                [-32, -26, 29, 17, 8],
                [2, -42, 31, 17, 8],
                [38, -27, 23, 14, 7],
            ],
            72,
        ),
        lit: foliage(
            [
                [-39, -33, 17, 8, 6],
                [-7, -50, 21, 8, 7],
                [33, -35, 12, 6, 6],
            ],
            73,
        ),
        leaves: [leafDabs([-4, -30, 53, 26], 38, 1, 81), leafDabs([-8, -36, 48, 24], 30, 0.15, 82)],
    },
    "ls-crown-b": {
        shade: foliage(
            [
                [8, -22, 54, 26, 11],
                [-24, -25, 38, 24, 9],
                [16, -42, 32, 17, 8],
            ],
            74,
        ),
        body: foliage(
            [
                [-36, -24, 24, 15, 7],
                [14, -44, 30, 16, 8],
                [-2, -23, 21, 11, 7],
                [44, -25, 19, 13, 7],
            ],
            75,
        ),
        lit: foliage(
            [
                [-41, -31, 14, 7, 6],
                [6, -52, 19, 8, 7],
                [39, -33, 11, 6, 5],
                [-9, -29, 10, 5, 5],
            ],
            76,
        ),
        leaves: [leafDabs([2, -30, 53, 26], 38, 1, 83), leafDabs([0, -38, 48, 24], 30, 0.15, 84)],
    },
};
const TRUNK =
    "M-9,13Q-3.6,9 -3.4,-2Q-6,-12 -19,-21L-16.5,-22.5Q-5,-16 -1.6,-9Q-.6,-17 3,-26L6.4,-25Q3.4,-14 3.6,-7Q8,-15 19,-18L20,-15.5Q8,-10 4,1Q4.4,9 10,13Q0,10 -9,13Z";
const HOSHIGAKI = Array.from({ length: 7 }, (_, i) => {
    const y = 7 + i * 5.6;
    const x = i % 2 ? 0.5 : -0.5;
    return `M${x - 2.6},${y}a2.6,3 0 1,0 5.2,0a2.6,3 0 1,0 -5.2,0`;
}).join("");

const blur = (id: string, sd: number) => (
    <filter id={id} x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation={sd} />
    </filter>
);

type Gradient = readonly [
    kind: "linear" | "radial",
    id: string,
    attrs: SVGAttributes<SVGElement>,
    color: string,
    stops: string,
];
const USER = "userSpaceOnUse";
const vertical = (y1: string, y2: string) => ({ gradientUnits: USER, x1: "0", y1, x2: "0", y2 });
const DOWN = { x1: "0", y1: "0", x2: "0", y2: "1" };
const CENTER = { cx: "50%", cy: "50%", r: "50%" };
const SHADES = [
    ["ls-shade-r", ".83", ".85", ".89", ".03"],
    ["ls-shade-r2", ".75", ".79", ".85", ".035"],
] as const;

const gradient = ([kind, id, attrs, color, spec]: Gradient) => {
    const Tag = kind === "linear" ? "linearGradient" : "radialGradient";
    return (
        <Tag key={id} id={id} color={color || undefined} {...attrs}>
            {spec.split(", ").map((entry) => {
                const [offset, ...rest] = entry.split(" ");
                const [stopColor, stopOpacity] = color ? [undefined, rest[0]] : rest;
                return <stop key={offset} offset={offset} stopColor={stopColor} stopOpacity={stopOpacity} />;
            })}
        </Tag>
    );
};

const bloom = (id: string, core: string, color: string): Gradient => [
    "radial",
    id,
    {},
    "",
    `0 ${core} .62, .16 ${color} .4, .48 ${color} .11, 1 ${color} 0`,
];

const SHEEN = [ripples([-8, 1928], [986, 1040], 46, 4), ripples([-8, 1928], [996, 1080], 44, 9)];

const SKY: readonly Gradient[] = [
    [
        "radial",
        "sky-grad",
        { cx: "50%", cy: "100%", r: "100%" },
        "",
        "0% var(--loading-sky-horizon), 30% var(--loading-sky-mid), 60% var(--loading-sky-deep), 100% var(--loading-sky-deep)",
    ],
    [
        "linear",
        "ls-sky-overlay",
        vertical("0", "1080"),
        "",
        "0 var(--loading-sky-zenith), .4 var(--loading-sky-plum) .92, .7 var(--loading-sky-glow) .32, 1 var(--loading-sky-glow) .6",
    ],
    [
        "radial",
        "ls-sky-glow",
        { gradientUnits: "userSpaceOnUse", cx: "960", cy: "830", r: "600" },
        "var(--loading-sky-glow)",
        "0 .8, .4 .32, 1 0",
    ],
    [
        "radial",
        "ls-moonlight",
        { gradientUnits: "userSpaceOnUse", cx: "560", cy: "300", r: "1150" },
        "var(--loading-rim)",
        "0 .17, .4 .07, 1 0",
    ],
    ["radial", "ls-aureole", {}, "var(--ls-aureole)", "0 .34, .14 .2, .4 .08, .7 .02, 1 0"],
];

const SCENERY: readonly Gradient[] = [
    ["radial", "ls-key-halo-wide", {}, "var(--loading-key)", "0 0.05, 0.5 0.02, 1 0"],
    ["radial", "ls-key-halo", {}, "var(--loading-key)", "0 0.16, 0.35 0.08, 1 0"],
    [
        "radial",
        "ls-key-disk",
        {},
        "",
        "0 var(--loading-key), .86 var(--loading-key-edge), .94 var(--loading-key-edge) .55, 1 var(--loading-key-edge) 0",
    ],
    ["radial", "ls-key-corona", {}, "var(--loading-key)", "0 .5, .56 .42, .7 .16, 1 0"],
    ["radial", "ls-moon-limb", {}, "var(--loading-sky-zenith)", "0 0, .5 .03, .78 .16, .87 .26, .94 .14, 1 0"],
    ["linear", "ls-glade", vertical("0", "30"), "var(--loading-key-edge)", "0 .5, .5 .3, 1 .08"],
    ["linear", "ls-face-lit", { x1: "1", y1: "0", x2: ".2", y2: ".8" }, "var(--loading-rim)", "0 .24, .72 0"],
    ["linear", "ls-face-shade", { x1: "0", y1: "0", x2: ".8", y2: ".9" }, "var(--loading-sky-zenith)", "0 .46, .72 0"],
    ["linear", "ls-strata-shade", DOWN, "var(--ls-gully)", "0 .34, .5 .24, 1 0"],
    ["linear", "ls-gully", DOWN, "var(--ls-gully)", "0 .5, .5 .34, 1 0"],
    ["linear", "ls-gully-lit", DOWN, "var(--loading-rim)", "0 .16, .5 .1, 1 0"],
    ["linear", "ls-snow-face", { x1: "1", y1: "0", x2: ".2", y2: ".8" }, "var(--ls-snow)", "0 .42, .7 0"],
    ["linear", "ls-snow-lee", { x1: "0", y1: "0", x2: ".8", y2: ".9" }, "var(--ls-snow)", "0 .1, .7 0"],
    ["linear", "ls-snow-hill", vertical("670", "860"), "var(--ls-snow)", "0 .42, 1 .16"],
    ["linear", "ls-snow-bank", vertical("836", "985"), "var(--ls-snow)", "0 .5, .5 .3, 1 .2"],
    ["linear", "ls-snow-cap", DOWN, "", "0 var(--ls-snow), .5 var(--ls-snow-mid), 1 var(--ls-snow-low)"],
    ["linear", "ls-snow-far", DOWN, "", "0 var(--ls-snow-mid), 1 var(--ls-snow-low)"],
    ["radial", "ls-fog", {}, "var(--ls-fog)", "0 .8, .4 .44, .72 .12, 1 0"],
    [
        "radial",
        "ls-shaft",
        { gradientUnits: USER, cx: "560", cy: "300", r: "620" },
        "var(--ls-shaft)",
        "0 0, .2 .004, .5 .024, .75 .016, 1 0",
    ],
    ["linear", "ls-leaf-sss", { x1: "0", y1: "0", x2: ".5", y2: ".9" }, "var(--loading-key)", "0 .3, .55 .06, 1 0"],
    ["linear", "ls-rim-l", {}, "var(--loading-flame-edge)", "0 .36, .25 .13, .6 0"],
    ["linear", "ls-rim-r", { x1: "1", x2: "0" }, "var(--loading-flame-edge)", "0 .36, .25 .13, .6 0"],
    [
        "radial",
        "ls-afterglow",
        {
            gradientUnits: "userSpaceOnUse",
            cx: "0",
            cy: "0",
            r: "1",
            gradientTransform: "translate(1060 700) scale(1000 250)",
        },
        "",
        "0 var(--ls-afterglow-core) .5, .3 var(--ls-afterglow) .4, .65 var(--ls-afterglow) .14, 1 var(--ls-afterglow) 0",
    ],
    ["linear", "ls-distant", vertical("540", "720"), "", "0 var(--loading-haze-far), 1 var(--ls-distant-base)"],
    ["linear", "mountain-back-1", vertical("520", "800"), "", "0 var(--loading-mountain-far), 1 var(--ls-far-base)"],
    ["linear", "mountain-back-2", vertical("640", "900"), "", "0 var(--loading-mountain-mid), 1 var(--ls-midfar-base)"],
    ["linear", "ls-foothill", vertical("670", "790"), "", "0 var(--ls-far-base), 1 var(--loading-mountain-mid)"],
    ["linear", "ls-hill", vertical("795", "880"), "", "0 var(--ls-wood-rim), 1 var(--ls-midfar-base)"],
    ["linear", "ls-turf", vertical("795", "960"), "var(--ls-turf)", "0 .3, .6 .24, 1 0"],
    ["linear", "ls-bank", vertical("850", "960"), "", "0 var(--ls-midfar-base), 1 var(--ls-ground)"],
    ["linear", "ls-pier-shade", DOWN, "var(--loading-building-back-top)", "0 .6, .4 .4, 1 0"],
    ["radial", "ls-contact", {}, "var(--ls-contact)", "0 .55, .45 .3, 1 0"],
];

const WATER: readonly Gradient[] = [
    [
        "linear",
        "water-grad",
        vertical("965", "1080"),
        "",
        "0 var(--loading-water-top) .95, .4 var(--loading-water-mid) .98, 1 var(--loading-water-deep)",
    ],
    ["linear", "ls-sunk-post", DOWN, "var(--ls-sunk)", "0 .9, 1 0"],
    ["linear", "ls-sunk", DOWN, "var(--ls-lake-near)", "0 0, .4 .35, 1 1"],
    [
        "linear",
        "ls-stream",
        vertical("880", "1080"),
        "",
        "0 var(--ls-ripple) .6, .42 var(--loading-water-top), .66 var(--loading-water-mid), 1 var(--loading-water-deep)",
    ],
    ["linear", "ls-reflect-fade", vertical("985", "1080"), "#fff", "0 1, .4 .9, .75 .6, 1 .3"],
    ["linear", "ls-stream-tint", vertical("890", "985"), "var(--loading-mountain-mid)", "0 0, .5 .2, 1 .6"],
    [
        "linear",
        "ls-sky-mirror",
        vertical("975", "1080"),
        "",
        "0 var(--ls-lake-far) .85, .45 var(--ls-lake-near) .8, 1 var(--ls-lake-near) .55",
    ],
    [
        "linear",
        "ls-lamp-bars",
        vertical("0", "30"),
        "",
        "0 var(--loading-flame-core) .9, .3 var(--loading-flame-mid) .6, .6 var(--loading-flame-edge) .4, 1 var(--loading-flame-edge) .05",
    ],
    ["linear", "ls-ember-bars", vertical("0", "30"), "var(--loading-flame-edge)", "0 .85, .4 .4, 1 .06"],
];

const TIMBER: readonly Gradient[] = [
    ["linear", "wood-front", DOWN, "", "0% var(--loading-building-front-base), 100% var(--loading-building-front-top)"],
    ["linear", "wood-side", DOWN, "", "0% var(--loading-building-back-base), 100% var(--loading-building-back-top)"],
    ["linear", "roof-front", DOWN, "", "0% var(--loading-roof-front-start), 100% var(--loading-roof-front-end)"],
    ["linear", "roof-side", DOWN, "", "0% var(--loading-roof-side-start), 100% var(--loading-roof-side-end)"],
    [
        "radial",
        "window-warm",
        CENTER,
        "",
        "0% var(--loading-window-center), 70% var(--loading-window-edge) 0.8, 100% var(--loading-window-edge) 0.2",
    ],
];

const GLOWS: readonly Gradient[] = [
    bloom("ls-bulb-glow", "var(--loading-flame-core)", "var(--loading-flame-mid)"),
    bloom("ls-window-glow", "var(--loading-window-center)", "var(--loading-window-edge)"),
    ["radial", "ls-ember", {}, "var(--ls-afterglow)", "0 0.42, 0.5 0.14, 1 0"],
    ["radial", "ls-spill", {}, "var(--loading-flame-edge)", "0 .6, .4 .24, .7 .06, 1 0"],
    [
        "radial",
        "ls-lantern-spill",
        { gradientUnits: USER, cx: "470", cy: "996", r: "150" },
        "var(--loading-flame-edge)",
        "0 .46, .25 .2, .6 .05, 1 0",
    ],
    ["linear", "ls-eave", {}, "var(--loading-flame-edge)", "0 0, .5 .5, 1 0"],
    bloom("ls-chochin-glow", "var(--loading-flame-mid)", "#ff6a2a"),
    [
        "radial",
        "ls-chochin-body",
        { cx: "50%", cy: "45%", r: "60%" },
        "",
        "0 var(--loading-flame-mid), .45 #e8431c, 1 #7a1208",
    ],
    [
        "radial",
        "lantern-glow-core",
        CENTER,
        "",
        "0% var(--loading-flame-core), 20% var(--loading-flame-mid) 0.9, 50% var(--loading-flame-edge) 0.5, 100% var(--loading-flame-edge) 0",
    ],
    bloom("lantern-glow-outer", "var(--loading-flame-mid)", "var(--ls-lan-glow)"),
];

const CLOUDS: readonly Gradient[] = [
    ["linear", "ls-overcast", vertical("0", "470"), "var(--ls-cloud-top)", "0 .9, .5 .5, 1 0"],
    [
        "linear",
        "ls-cloud-grad",
        DOWN,
        "",
        "0 var(--ls-cloud-top), .4 var(--ls-cloud-top), .78 var(--ls-cloud-base) .8, 1 var(--ls-cloud-base) 0",
    ],
    ["linear", "ls-cloud-edge", DOWN, "var(--ls-cloud-rim)", "0 .85, .45 .2, .75 0"],
    ["linear", "ls-cloud-sss", { x1: "0", y1: ".1", x2: ".6", y2: ".9" }, "var(--loading-key)", "0 .5, .35 .16, .8 0"],
    [
        "radial",
        "ls-rain-sss",
        { gradientUnits: USER, cx: "560", cy: "300", r: "460" },
        "var(--loading-key)",
        "0 .5, .4 .2, 1 0",
    ],
];

export function LoadingDefs() {
    return (
        <defs>
            {SKY.map(gradient)}
            {SHADES.map(([id, r, g, b, intercept]) => (
                <filter key={id} id={id} colorInterpolationFilters="sRGB">
                    <feComponentTransfer>
                        <feFuncR type="linear" slope={r} />
                        <feFuncG type="linear" slope={g} />
                        <feFuncB type="linear" slope={b} intercept={intercept} />
                    </feComponentTransfer>
                </filter>
            ))}
            {gradient(["linear", "ls-star-fade", vertical("0", "620"), "", ".5 #fff, 1 #000"])}
            <mask id="ls-star-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="640">
                <rect width="1920" height="640" fill="url(#ls-star-fade)" />
            </mask>

            {SCENERY.map(gradient)}
            {(["far", "valley"] as const).flatMap((band) => {
                const color = band === "far" ? "var(--loading-mist)" : "var(--loading-mist-warm)";
                return [
                    <linearGradient key={`${band}v`} id={`ls-mist-v-${band}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stopColor={color} stopOpacity="0" />
                        <stop offset=".5" stopColor={color} />
                        <stop offset="1" stopColor={color} stopOpacity="0" />
                    </linearGradient>,
                    <radialGradient key={`${band}p`} id={`ls-mist-puff-${band}`}>
                        <stop offset="0" stopColor={color} />
                        <stop offset="1" stopColor={color} stopOpacity="0" />
                    </radialGradient>,
                ];
            })}

            {WATER.map(gradient)}
            {SHEEN.map((d, i) => (
                <path key={d} id={`ls-sheen-${i}`} d={d} />
            ))}
            <path id="ls-water-shape" d={WATER_D} />
            <path id="ls-waterline" d={WATERLINE} />
            <path id="ls-pier-shape" d={PIER_D} />
            <path id="ls-terrace-shape" d={TERRACE_D} />
            <g id="ls-obstacles">
                <use href="#ls-pier-shape" />
                <use href="#ls-terrace-shape" />
                <rect x="-40" y="960" width="350" height="63" />
            </g>
            <mask id="ls-water-mask" maskUnits="userSpaceOnUse" x="-20" y="950" width="1960" height="140">
                <use href="#ls-water-shape" fill="#fff" />
                <use href="#ls-obstacles" fill="#000" />
            </mask>
            <mask id="ls-reflect-mask" maskUnits="userSpaceOnUse" x="-20" y="950" width="1960" height="140">
                <use href="#ls-water-shape" fill="url(#ls-reflect-fade)" />
                <use href="#ls-sheen-0" stroke="#000" strokeWidth="1.6" />
                <use href="#ls-sheen-1" stroke="#000" strokeWidth="2.2" />
            </mask>

            {TIMBER.map(gradient)}
            <pattern id="ls-snow-grain" width="90" height="56" patternUnits="userSpaceOnUse">
                <path d={GRAIN[0]} stroke="var(--ls-snow-shadow)" strokeLinecap="round" opacity=".17" />
                <path d={GRAIN[1]} stroke="var(--ls-snow)" strokeLinecap="round" opacity=".55" />
            </pattern>
            <pattern id="ls-ishigaki" width="34" height="14" patternUnits="userSpaceOnUse">
                <rect width="34" height="14" fill="var(--ls-stone)" />
                <path
                    d="M0,.5H34M0,7.5H34M9,.5V7.5M26,.5V7.5M4,7.5V14M18,7.5V14M31,7.5V14"
                    stroke="var(--loading-mountain-near)"
                    strokeWidth="1.1"
                />
                <path
                    d="M1,1.6H8M10,1.6H25M27,1.6H33M0,8.6H3M5,8.6H17M19,8.6H30"
                    stroke="var(--loading-rim)"
                    strokeWidth=".6"
                    opacity=".18"
                />
            </pattern>

            {GLOWS.map(gradient)}
            {Object.entries(LANTERN_BODIES).map(([name, [a, b, c, d]]) => (
                <radialGradient key={name} id={`lan-body-${name}`} cx="50%" cy="60%" r="60%" fx="50%" fy="70%">
                    <stop offset="0%" stopColor={a} />
                    <stop offset="25%" stopColor={b} />
                    <stop offset="70%" stopColor={c} />
                    <stop offset="100%" stopColor={d} />
                </radialGradient>
            ))}
            <linearGradient id="ls-halo-grad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="var(--accent-primary, #FFD166)" stopOpacity=".95" />
                <stop offset=".55" stopColor="var(--loading-key)" stopOpacity=".4" />
                <stop offset="1" stopColor="var(--accent-primary, #FFD166)" stopOpacity="0" />
            </linearGradient>

            {CLOUDS.map(gradient)}

            {blur("ls-blur-far", 5)}
            {blur("ls-blur-frame", 1.5)}
            {blur("ls-blur-grass", 1)}
            {blur("ls-blur-plume", 1.6)}
            {blur("ls-blur-bough", 0.8)}
            {blur("ls-blur-cloud", 1.1)}
            {blur("ls-blur-leaf", 0.9)}

            <g id="lan-parts">
                <path
                    d="M -7,-28 Q -9,-6 -10,16 M 7,-28 Q 9,-6 10,16 M 0,-29.5 V 17.5"
                    fill="none"
                    stroke="#FFE7A8"
                    strokeWidth=".8"
                    opacity=".28"
                />
                <ellipse cx="0" cy="2" rx="11" ry="14" fill="url(#lantern-glow-core)" />
                <path
                    d="M -13,-26 Q 0,-31 13,-26"
                    fill="none"
                    stroke="#8a3a14"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    opacity=".55"
                />
                <ellipse cx="0" cy="15.5" rx="14" ry="3" fill="#8a3212" opacity=".55" />
                <ellipse cx="0" cy="16" rx="4.5" ry="2" fill="var(--loading-flame-core)" />
            </g>
            {Object.keys(LANTERN_BODIES).map((name) => (
                <g key={name} id={`lan-${name}`}>
                    <path d={LANTERN_BODY} fill={`url(#lan-body-${name})`} />
                    <use href="#lan-parts" />
                </g>
            ))}
            <circle id="lan-glow" cx="0" cy="5" r="52" fill="url(#lantern-glow-outer)" />

            <g id="window-frame">
                <path d="M2,2h12v3.4h-12z" fill="var(--loading-building-back-top)" opacity=".45" />
                <path d="M-2,-2.4h20v2.6h-20zM-2,24h20v2.4h-20z" fill="var(--loading-building-front-top)" />
                <path d="M-2,24h20" stroke="var(--loading-rim)" strokeWidth=".7" opacity=".35" />
            </g>
            <path
                id="window-side-frame"
                d="M-1.6,-2L13.4,-9.4V-6.8L-1.6,.6ZM-1.6,24L13.4,16.6V19L-1.6,26.4Z"
                fill="var(--loading-building-back-top)"
            />
            <g id="window-3d">
                <ellipse className="ls-warm" cx="8" cy="12" rx="25" ry="27" fill="url(#ls-window-glow)" />
                <path className="ls-warm" d="M-1,-3.4h18M-2,27.2h20" stroke="var(--loading-window-edge)" />
                <rect width="16" height="24" fill="#140804" />
                <rect x="2" y="2" width="12" height="20" fill="url(#window-warm)" />
                <path d={MULLIONS} fill="#3D1B11" />
                <use href="#window-frame" />
            </g>
            <g id="window-dark">
                <rect width="16" height="24" fill="#140804" />
                <rect x="2" y="2" width="12" height="20" fill="var(--ls-window-dark)" />
                <path d={MULLIONS} fill="#241008" />
                <use href="#window-frame" />
            </g>
            <g id="window-side">
                <polygon points="0,0 12,-6 12,18 0,24" fill="#0A0301" />
                <polygon points="2,2 10,-2 10,16 2,20" fill="url(#window-warm)" opacity="0.7" />
                <use href="#window-side-frame" />
            </g>
            <g id="window-side-dark">
                <polygon points="0,0 12,-6 12,18 0,24" fill="#0A0301" />
                <polygon points="2,2 10,-2 10,16 2,20" fill="var(--ls-window-dark)" opacity="0.8" />
                <use href="#window-side-frame" />
            </g>

            <path id="ba-ridge" d="M-15,-5 L5,-40 Q40,-30 75,-40 L130,-65" />
            <path id="bb-ridge" d="M-5,-20 L25,-75 Q75,-60 125,-75 L195,-110 M-25,100 L10,40 M140,40 L225,0" />
            <path id="bc-ridge" d="M-20,0 L20,-60 Q100,-45 180,-60 L250,-90" />

            <g id="ba-shell">
                <polygon points="0,0 80,0 80,90 0,90" fill="url(#wood-front)" />
                <polygon points="80,0 130,-25 130,65 80,90" fill="url(#wood-side)" />
                <Timber
                    walls={{ left: 0, right: 80, top: 0, foot: 90, side: [50, -25], overhang: 14 }}
                    posts={[38]}
                    rail={72}
                    seed={11}
                />
                <polygon points="-10,-10 90,-10 140,-35 40,-35" fill="var(--loading-building-front-top)" />
                <path d="M -15,-5 Q 40,15 95,-5 L 75,-40 Q 40,-30 5,-40 Z" fill="url(#roof-front)" />
                <path d="M 95,-5 L 150,-30 L 130,-65 L 75,-40 Z" fill="url(#roof-side)" />
                <RoofTiles of={ROOFS.a} />
                <RoofSnow of="a" />
                <Eave d="M-6,0Q40,19 86,0" />
            </g>
            <g id="bb-shell">
                <polygon points="0,100 150,100 150,220 0,220" fill="url(#wood-front)" />
                <polygon points="150,100 230,60 230,180 150,220" fill="url(#wood-side)" />
                <Timber
                    walls={{ left: 0, right: 150, top: 100, foot: 220, side: [80, -40], overhang: 24 }}
                    posts={[50, 95]}
                    rail={184}
                    seed={12}
                />
                <path d="M -25,100 Q 75,130 175,100 L 140,40 Q 75,50 10,40 Z" fill="url(#roof-front)" />
                <path d="M 175,100 L 260,60 L 225,0 L 140,40 Z" fill="url(#roof-side)" />
                <RoofTiles of={ROOFS.lower} />
                <RoofSnow of="lower" />
                <path className="ls-winter" d={DRIFTS.b} fill="url(#ls-snow-cap)" />
                <Eave d="M-14,107Q75,134 164,107" />
                <polygon points="20,-20 130,-20 130,80 20,80" fill="url(#wood-front)" />
                <polygon points="130,-20 190,-50 190,50 130,80" fill="url(#wood-side)" />
                <Timber
                    walls={{ left: 20, right: 130, top: -20, foot: 80, side: [60, -30], overhang: 17 }}
                    posts={[68]}
                    rail={56}
                    seed={13}
                    plaster
                />
                <polygon points="10,80 140,80 140,90 10,90" fill="url(#wood-front)" />
                <polygon points="140,80 200,50 200,60 140,90" fill="url(#wood-side)" />
                <path d="M -5,-20 Q 75,0 155,-20 L 125,-75 Q 75,-60 25,-75 Z" fill="url(#roof-front)" />
                <path d="M 155,-20 L 225,-55 L 195,-110 L 125,-75 Z" fill="url(#roof-side)" />
                <RoofTiles of={ROOFS.upper} />
                <RoofSnow of="upper" />
                <Eave d="M4,-13Q75,6 146,-13" />
            </g>
            <g id="bc-shell">
                <polygon points="0,0 200,0 200,60 0,60" fill="url(#wood-front)" />
                <polygon points="200,0 260,-30 260,30 200,60" fill="url(#wood-side)" />
                <Timber
                    walls={{ left: 0, right: 200, top: 0, foot: 60, side: [60, -30], overhang: 11 }}
                    posts={[48, 88, 128, 168]}
                    rail={47}
                    seed={14}
                    plaster
                />
                <path d="M -20,0 Q 100,20 220,0 L 180,-60 Q 100,-45 20,-60 Z" fill="url(#roof-front)" />
                <path d="M 220,0 L 290,-35 L 250,-90 L 180,-60 Z" fill="url(#roof-side)" />
                <RoofTiles of={ROOFS.c} />
                <RoofSnow of="c" />
                <path className="ls-winter" d={DRIFTS.c} fill="url(#ls-snow-cap)" />
                <Eave d="M-8,6Q100,25 208,6" />
            </g>
            <g id="ls-wreath">
                <circle r="7" fill="none" stroke="var(--ls-fir)" strokeWidth="4.6" />
                <circle r="7" fill="none" stroke="var(--ls-fir-lit)" strokeWidth="2.2" strokeDasharray="2.4 2" />
                <path
                    d="M0,6.4 L-4.6,3.4 L-4.6,9.6 Z M0,6.4 L4.6,3.4 L4.6,9.6 Z M-1,6.6 L-2.8,13 L0,10.8 L2.8,13 L1,6.6 Z"
                    fill="#c8322a"
                />
                <path
                    d="M-5.8,-4.2a1.1,1.1 0 1,0 2.2,0a1.1,1.1 0 1,0 -2.2,0M4,-5.6a1.1,1.1 0 1,0 2.2,0a1.1,1.1 0 1,0 -2.2,0M-7.6,1.6a1,1 0 1,0 2,0a1,1 0 1,0 -2,0"
                    fill="#ff5a4a"
                />
            </g>
            {(
                [
                    ["ls-garland-c", GARLAND_C],
                    ["ls-garland-b", GARLAND_B],
                ] as const
            ).map(([id, g]) => (
                <g key={id} id={id}>
                    <path d={g.d} fill="none" stroke="var(--ls-fir)" strokeWidth="4" strokeLinecap="round" />
                    <path
                        d={g.d}
                        fill="none"
                        stroke="var(--ls-fir-lit)"
                        strokeWidth="1.6"
                        strokeDasharray="2 2.4"
                        strokeLinecap="round"
                    />
                    <path d={g.bows} fill="#c8322a" />
                </g>
            ))}
            <g id="building-a">
                <use href="#ba-shell" />
                <use href="#window-3d" x="15" y="40" />
                <use href="#window-3d" x="45" y="40" />
                <use href="#window-side" x="90" y="10" />
                <use href="#window-side" x="110" y="0" />
            </g>
            <g id="building-a-alt">
                <use href="#ba-shell" />
                <use className="ls-winter" href="#ls-wreath" x="40" y="22" />
                <use href="#window-dark" x="15" y="40" />
                <use href="#window-3d" x="45" y="40" />
                <use href="#window-side-dark" x="90" y="10" />
                <use href="#window-side" x="110" y="0" />
            </g>
            <g id="building-b">
                <use href="#bb-shell" />
                <use className="ls-winter" href="#ls-garland-b" />
                <use className="ls-winter" href="#ls-wreath" x="69" y="12" />
                <use href="#window-3d" x="20" y="150" />
                <use href="#window-3d" x="65" y="150" />
                <use href="#window-3d" x="110" y="150" />
                <use href="#window-side" x="170" y="110" />
                <use href="#window-side" x="200" y="95" />
                <use href="#window-3d" x="40" y="30" />
                <use href="#window-3d" x="80" y="30" />
                <use href="#window-side" x="150" y="-5" />
            </g>
            <g id="building-b-alt">
                <use href="#bb-shell" />
                <use href="#window-3d" x="20" y="150" />
                <use href="#window-dark" x="65" y="150" />
                <use href="#window-3d" x="110" y="150" />
                <use href="#window-side-dark" x="170" y="110" />
                <use href="#window-side" x="200" y="95" />
                <use href="#window-dark" x="40" y="30" />
                <use href="#window-dark" x="80" y="30" />
                <use href="#window-side" x="150" y="-5" />
            </g>
            <g id="building-c">
                <use href="#bc-shell" />
                <use className="ls-winter" href="#ls-garland-c" />
                <use href="#window-3d" x="20" y="20" />
                <use href="#window-3d" x="60" y="20" />
                <use href="#window-3d" x="100" y="20" />
                <use href="#window-3d" x="140" y="20" />
            </g>
            <g id="building-c-alt">
                <use href="#bc-shell" />
                <use href="#window-dark" x="20" y="20" />
                <use href="#window-3d" x="60" y="20" />
                <use href="#window-dark" x="100" y="20" />
                <use href="#window-3d" x="140" y="20" />
            </g>
            <g id="string-light">
                <path d="M 0,0 Q 150,50 300,0" fill="none" stroke="var(--loading-building-front-top)" strokeWidth="2" />
                {BULBS.map(([x, y, r]) => (
                    <circle key={x} cx={x} cy={y} r={r * 4.4} fill="url(#ls-bulb-glow)" />
                ))}
                <path
                    d={BULBS.map(
                        ([x, y, r]) => `M${x - r},${y}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`,
                    ).join("")}
                    fill="var(--loading-flame-mid)"
                />
                <g className="ls-winter">
                    {BULBS.map(([x, y, r], i) => (
                        <circle key={x} cx={x} cy={y} r={r} fill={BULB_COLORS[i]} />
                    ))}
                </g>
            </g>

            {Object.entries(CROWNS).map(([id, { shade, body, lit, leaves }]) => (
                <g key={id} id={id}>
                    <defs>
                        <path id={`${id}-shape`} d={shade} />
                    </defs>
                    <use href={`#${id}-shape`} x="-1" y="-1.2" fill="var(--loading-rim)" opacity=".2" />
                    <use href={`#${id}-shape`} fill="var(--ls-leaf-shade, var(--loading-foliage-shade))" />
                    <path d={body} fill="var(--ls-leaf-body, var(--ls-crown-lit))" />
                    <path d={lit} fill="var(--ls-leaf-lit, var(--ls-bough-lit))" />
                    <path
                        className="ls-leaf-dabs"
                        d={leaves[0]}
                        fill="var(--ls-leaf-shade, var(--loading-foliage-shade))"
                    />
                    <path className="ls-leaf-dabs" d={leaves[1]} fill="var(--ls-leaf-lit, var(--ls-bough-lit))" />
                    <use className="ls-key" href={`#${id}-shape`} fill="url(#ls-leaf-sss)" />
                </g>
            ))}
            <path id="ls-trunk" d={TRUNK} fill="var(--loading-building-back-base)" />
            <g id="ls-chochin">
                <circle cy="10" r="24" fill="url(#ls-chochin-glow)" />
                <ellipse cy="10" rx="5.4" ry="6.6" fill="url(#ls-chochin-body)" />
                <path d="M-5,7H5M-5.4,10H5.4M-5,13H5" stroke="#6a1006" strokeWidth=".5" opacity=".6" />
                <path d="M-0.5,0h1v3h-1zM-3.6,2.4h7.2v2h-7.2zM-3.2,16h6.4v1.8h-6.4z" fill="#1a0a06" />
            </g>
            <g id="ls-hoshigaki">
                <path d="M0,0V44" stroke="#2a1a10" strokeWidth=".8" />
                <path d={HOSHIGAKI} fill="var(--ls-persimmon)" />
            </g>
            <path id="ls-maple" d={MAPLE_LEAF} />
            <path id="ls-ginkgo" d={GINKGO_LEAF} />
            <g id="ls-maple-art">
                <use href="#ls-maple" />
                <path d={MAPLE_HALF} fill="#000" stroke="none" opacity=".2" />
                <path d={MAPLE_VEINS} fill="none" stroke="var(--vein)" strokeWidth=".6" strokeLinecap="round" />
            </g>
            <g id="ls-ginkgo-art">
                <use href="#ls-ginkgo" />
                <path d={GINKGO_HALF} fill="#000" stroke="none" opacity=".2" />
                <path d={GINKGO_VEINS} fill="none" stroke="var(--vein)" strokeWidth=".5" strokeLinecap="round" />
            </g>
            <g id="ls-maple-art-blur" filter="url(#ls-blur-leaf)">
                <use href="#ls-maple-art" />
            </g>
            <g id="ls-ginkgo-art-blur" filter="url(#ls-blur-leaf)">
                <use href="#ls-ginkgo-art" />
            </g>
        </defs>
    );
}
