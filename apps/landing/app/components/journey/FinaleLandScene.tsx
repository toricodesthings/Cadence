import {
    BEACON,
    Contact,
    Grad,
    Houses,
    Massifs,
    Mist,
    Reeds,
    Relief,
    Trees,
} from "~/components/hero/HeroLandscapeScene";
import { grove, plant, scatter } from "~/lib/flora";
import { cssVars, n1, pt, yAt, type Pt } from "~/lib/geometry";
import { house } from "~/lib/house";
import { folds, LAND_H as H, LAND_W as W, litEdges, reeds, ridge, ridgeFill, type Moon } from "~/lib/terrain";

const FAR = ridge([
    [0, 150],
    [220, 132],
    [430, 158],
    [640, 140],
    [860, 166],
    [1080, 150],
    [1300, 168],
    [1520, 140],
    [1740, 160],
    [1920, 138],
]);
const MID_W = ridge([
    [0, 186],
    [180, 176],
    [380, 192],
    [560, 188],
    [700, 200],
    [800, 214],
    [860, 234],
]);
const MID_E = ridge([
    [1100, 234],
    [1180, 212],
    [1300, 196],
    [1480, 184],
    [1680, 196],
    [1920, 180],
]);
const WATER = 208;
const MID_FOLDS = folds(MID_W.line, 90, 26, -1, 5, WATER) + folds(MID_E.line, 90, 26, -1, 6, WATER);
const NEAR_W = ridge([
    [0, 236],
    [160, 226],
    [360, 240],
    [520, 236],
    [660, 246],
    [760, 262],
    [820, 302],
]);
const NEAR_E = ridge([
    [1240, 302],
    [1300, 262],
    [1420, 244],
    [1600, 234],
    [1760, 246],
    [1920, 238],
]);
const KNOLL = ridge([
    [180, 320],
    [250, 268],
    [340, 252],
    [440, 256],
    [530, 272],
    [600, 320],
]);

const MOON: Moon = -1;

const FAR_TREES = plant(
    grove(FAR.line, 680, 12, 180, 11, { seed: 83 }),
    grove(FAR.line, 1230, 16, 240, 12, { seed: 89 }),
    scatter(FAR.line, 180, 480, 7, 8, { seed: 109 }),
);
const THICKET = [1086, 1374] as const;
const FAR_RIM =
    litEdges(
        FAR.line.filter(([x]) => x < THICKET[0]),
        -1,
    ) +
    litEdges(
        FAR.line.filter(([x]) => x > THICKET[1]),
        -1,
    );
const MID_TREES = plant(
    grove(MID_W.line, 210, 18, 220, 17, { seed: 61 }),
    grove(MID_W.line, 610, 10, 135, 15, { seed: 97 }),
    grove(MID_E.line, 1220, 9, 100, 15, { seed: 101 }),
    grove(MID_E.line, 1560, 20, 240, 18, { seed: 67 }),
);
const NEAR_TREES = plant(
    grove(NEAR_W.line, 196, 8, 130, 56, { seed: 71, focal: 7 }),
    grove(NEAR_W.line, 610, 5, 56, 21, { seed: 73 }),
    scatter(NEAR_W.line, 500, 580, 3, 18, { seed: 113 }),
    grove(NEAR_E.line, 1290, 5, 46, 23, { seed: 103 }),
    grove(NEAR_E.line, 1630, 6, 64, 28, { seed: 107 }),
    grove(NEAR_E.line, 1730, 8, 130, 58, { seed: 79, focal: 0 }),
);

const VILLAGE = [
    house(NEAR_W.line, 300, 20, 9, 2, 1, MOON),
    house(NEAR_W.line, 330, 26, 12, 5, 1, MOON),
    house(NEAR_W.line, 368, 18, 9, 0, 1, MOON),
    house(NEAR_W.line, 404, 28, 13, 4, 2, MOON),
    house(NEAR_W.line, 444, 20, 10, 1, 1, MOON),
    house(NEAR_W.line, 474, 16, 8, 3, 1, MOON),
];

const HAMLET = [
    house(NEAR_E.line, 1330, 30, 16, 2, 2, MOON),
    house(NEAR_E.line, 1390, 42, 22, 0, 3, MOON),
    house(NEAR_E.line, 1452, 28, 15, 4, 2, MOON),
    house(NEAR_E.line, 1512, 36, 19, 1, 2, MOON),
    house(NEAR_E.line, 1580, 24, 13, 5, 1, MOON),
];

const NEAR_FOLDS = folds(NEAR_W.line, 110, 40, -1, 7) + folds(NEAR_E.line, 110, 40, -1, 8);
const NEAR_REEDS =
    reeds(
        NEAR_W.line,
        [
            [508, 18],
            [540, 25],
            [676, 24],
            [704, 17],
            [752, 22],
        ],
        -1,
        31,
    ) +
    reeds(
        NEAR_E.line,
        [
            [1258, 18],
            [1618, 20],
            [1664, 26],
            [1850, 24],
            [1884, 18],
        ],
        -1,
        33,
    );
const KNOLL_REEDS = reeds(
    KNOLL.line,
    [
        [262, 20],
        [286, 15],
        [512, 22],
        [538, 16],
    ],
    -1,
    35,
);

const STRING = { a: [1352, 246] as Pt, b: [1530, 240] as Pt, sag: 5 };
const STRING_WIRE = `M${pt(...STRING.a)}Q${pt((STRING.a[0] + STRING.b[0]) / 2, (STRING.a[1] + STRING.b[1]) / 2 + STRING.sag * 2)} ${pt(...STRING.b)}`;
const BULBS: Pt[] = Array.from({ length: 7 }, (_, i) => {
    const t = (i + 1) / 8;
    const u = 1 - t;
    const mid: Pt = [(STRING.a[0] + STRING.b[0]) / 2, (STRING.a[1] + STRING.b[1]) / 2 + STRING.sag * 2];
    return [
        n1(u * u * STRING.a[0] + 2 * u * t * mid[0] + t * t * STRING.b[0]),
        n1(u * u * STRING.a[1] + 2 * u * t * mid[1] + t * t * STRING.b[1] + 2),
    ];
});

const BULB_AT = BULBS.map(([x, y], k) => ({
    dx: n1(((x - W / 2) / W) * 100),
    b: n1(((H - y) / H) * 100),
    k,
}));

const SHORE: readonly Pt[] = [
    [720, yAt(MID_W.line, 720) - 4],
    [1262, yAt(MID_E.line, 1262) - 4],
];
const SHRINE: Pt = [W - BEACON[0], BEACON[1]];

const LIGHTS: readonly (readonly [number, number, number])[] = [
    [SHRINE[0], SHRINE[1], 1.3],
    ...VILLAGE.flatMap((c) => c.windows.map(([x, y]) => [x, y, 1.4] as const)),
    ...SHORE.map(([x, y]) => [x, y, 1.4] as const),
];

const REFLECTIONS: readonly (readonly [number, number])[] = [
    [SHORE[0][0], 22],
    [SHORE[1][0], 22],
];

const BOATS = [
    { x: 1011, y: 232, s: 1, cls: "fl-boat-near" },
    { x: 902, y: 222, s: 0.7, cls: "fl-boat-far" },
];

const SMOKE = HAMLET.filter((h) => h.chimney).map(({ chimney }, k) => ({
    dx: n1(((chimney![0] - W / 2) / W) * 100),
    b: n1(((H - chimney![1]) / H) * 100),
    k,
}));

const BAND = {
    viewBox: `0 0 ${W} ${H}`,
    preserveAspectRatio: "xMidYMax slice",
    "aria-hidden": true,
    focusable: "false",
} as const;

export function FinaleLandScene() {
    return (
        <>
            <div className="finale-land-scene">
                <svg {...BAND}>
                    <defs>
                        <Grad id="fl-far" top="var(--hero-land-far)" base="var(--hero-land-haze)" />
                        <Grad id="fl-mid" top="var(--hero-land-mid)" base="var(--hero-land-far)" />
                        <Grad id="fl-near" top="var(--hero-land-near)" base="var(--color-twilight-void)" />
                        <Grad
                            id="fl-knoll"
                            top="color-mix(in srgb, var(--hero-land-near) 60%, var(--color-twilight-void))"
                            base="var(--color-twilight-void)"
                        />
                        <Grad
                            id="fl-lake"
                            top="color-mix(in srgb, var(--hero-land-haze) 45%, var(--hero-land-far))"
                            base="var(--color-twilight-void)"
                        />
                        <Mist id="fl-mist" color="var(--hero-land-haze)" />
                        <radialGradient id="fl-dawn">
                            <stop offset="0" stopColor="var(--hero-lamp)" stopOpacity=".24" />
                            <stop offset="1" stopColor="var(--hero-lamp)" stopOpacity="0" />
                        </radialGradient>
                        <radialGradient id="fl-hearth">
                            <stop offset="0" stopColor="var(--hero-sigil-orange)" stopOpacity=".2" />
                            <stop offset=".45" stopColor="var(--hero-sigil-coral)" stopOpacity=".07" />
                            <stop offset="1" stopColor="var(--hero-sigil-coral)" stopOpacity="0" />
                        </radialGradient>
                        <radialGradient id="fl-moonwash">
                            <stop offset="0" stopColor="var(--hero-moon-halo)" stopOpacity=".14" />
                            <stop offset="1" stopColor="var(--hero-moon-halo)" stopOpacity="0" />
                        </radialGradient>
                    </defs>

                    <Massifs id="fl" flip cloud={0.6} />
                    <ellipse cx="1500" cy="130" rx="320" ry="56" fill="url(#fl-moonwash)" />
                    <path d={ridgeFill(FAR)} fill="url(#fl-far)" />
                    <Relief id="fl-far-r" land={[FAR]} moon={-1} depth={0.7} />
                    <path
                        d={FAR_RIM}
                        fill="none"
                        stroke="var(--hero-land-rim)"
                        strokeWidth="1.2"
                        strokeLinecap="round"
                        opacity=".18"
                    />
                    <Trees id="fl-far-foot" flora={FAR_TREES} tone="far" moon={MOON} />
                    <rect y="132" width={W} height="70" fill="url(#fl-mist)" opacity=".55" />

                    <Contact id="fl-mid-ao" land={[MID_W, MID_E]} />
                    <path d={ridgeFill(MID_W) + ridgeFill(MID_E)} fill="url(#fl-mid)" />
                    <Relief id="fl-mid-r" land={[MID_W, MID_E]} moon={-1} depth={0.6} />
                    <path d={MID_FOLDS} fill="var(--color-twilight-void)" opacity=".16" />

                    <Trees id="fl-mid-foot" flora={MID_TREES} tone="mid" moon={MOON} />
                    <rect y={WATER} width={W} height={H - WATER + 2} fill="url(#fl-lake)" />
                    <ellipse cx="1000" cy={WATER + 6} rx="380" ry="12" fill="url(#fl-dawn)" />
                    <ellipse cx="1110" cy="251" rx="175" ry="33" fill="url(#fl-hearth)" />
                    <ellipse
                        cx="980"
                        cy="215"
                        rx="300"
                        ry="7"
                        fill="var(--hero-land-rim)"
                        opacity=".1"
                        filter="url(#fl-cloud)"
                    />
                    <path
                        d={`M660,${WATER + 14}H880M1040,${WATER + 20}H1300M760,${WATER + 30}H960M1110,${WATER + 42}H1250M880,260H985M1045,272H1160M810,283H925`}
                        stroke="var(--hero-land-rim)"
                        strokeWidth=".8"
                        strokeLinecap="round"
                        opacity=".2"
                    />

                    <path
                        d="M1088,213.5H1132M1150,215.5H1206M1112,217.5H1168M1196,212.5H1232"
                        stroke="var(--hero-moon)"
                        strokeWidth="1"
                        strokeLinecap="round"
                        opacity=".4"
                    />

                    <Contact id="fl-near-ao" land={[NEAR_W, NEAR_E]} />
                    <path d={ridgeFill(NEAR_W) + ridgeFill(NEAR_E)} fill="url(#fl-near)" />
                    <Relief id="fl-near-r" land={[NEAR_W, NEAR_E]} moon={-1} depth={0.35} />
                    <path d={NEAR_FOLDS} fill="var(--color-twilight-void)" opacity=".4" />
                    <Trees id="fl-near-foot" flora={NEAR_TREES} tone="near" moon={MOON} />
                    <Houses houses={VILLAGE} light="lantern" />
                    <Houses houses={HAMLET} />
                    <Reeds d={NEAR_REEDS} />
                    <ellipse cx="390" cy="242" rx="155" ry="45" fill="url(#fl-hearth)" />
                    <ellipse cx="1435" cy="244" rx="190" ry="60" fill="url(#fl-hearth)" />
                    <path
                        d="M1325,272Q1410,254 1490,264T1610,256"
                        fill="none"
                        stroke="var(--hero-lamp)"
                        strokeWidth="1.2"
                        opacity=".18"
                    />
                    <path d={STRING_WIRE} fill="none" stroke="var(--hero-land-near)" strokeWidth=".9" opacity=".8" />
                    <Contact id="fl-knoll-ao" land={[KNOLL]} />
                    <path d={ridgeFill(KNOLL)} fill="url(#fl-knoll)" />
                    <Relief id="fl-knoll-r" land={[KNOLL]} moon={-1} depth={0.35} />
                    <Reeds d={KNOLL_REEDS} />
                </svg>

                <svg {...BAND} className="hero-lamps">
                    <defs>
                        <radialGradient id="fl-lamp">
                            <stop offset="0" stopColor="var(--hero-lamp)" stopOpacity=".55" />
                            <stop offset="1" stopColor="var(--hero-lamp)" stopOpacity="0" />
                        </radialGradient>
                    </defs>
                    {LIGHTS.map(([x, y, r], k) => (
                        <g key={k} className="fl-lamp" style={cssVars({ "--k": k })}>
                            <circle cx={x} cy={y} r={r * 5.5} fill="url(#fl-lamp)" />
                            <circle cx={x} cy={y} r={r} fill="var(--hero-lamp)" />
                        </g>
                    ))}
                    {HAMLET.flatMap((c, i) =>
                        c.windows.map(([x, y], j) => (
                            <g key={`${i}-${j}`} className="fl-lamp" style={cssVars({ "--k": LIGHTS.length + i })}>
                                <circle cx={x} cy={y + 1} r="9" fill="url(#fl-lamp)" />
                                <rect
                                    x={n1(x - 1.8)}
                                    y={n1(y - 1.4)}
                                    width="3.6"
                                    height="4.4"
                                    rx=".6"
                                    fill="var(--hero-lamp)"
                                />
                            </g>
                        )),
                    )}
                </svg>

                <div className="fl-bulbs">
                    {BULB_AT.map(({ dx, b, k }) => (
                        <span key={k} style={cssVars({ "--dx": `${dx}%`, "--b": `${b}%`, "--k": k })} />
                    ))}
                </div>

                {BOATS.map(({ x, y, s, cls }) => (
                    <div key={cls} className={`fl-boat ${cls}`}>
                        <svg {...BAND}>
                            <g transform={`translate(${x} ${y}) scale(${s})`}>
                                <rect
                                    x="-1.5"
                                    y="2"
                                    width="3"
                                    height="18"
                                    rx="1.5"
                                    fill="url(#fl-streak)"
                                    opacity=".7"
                                />
                                <path d="M-23,0Q0,7 24,0L18,5Q0,9 -17,5Z" fill="var(--hero-land-near)" />
                                <path d="M0,0V-10" stroke="var(--hero-land-near)" strokeWidth="1.4" />
                                <circle cy="-10" r="9" fill="url(#fl-lamp)" />
                                <circle cy="-10" r="1.6" fill="var(--hero-lamp)" />
                            </g>
                        </svg>
                    </div>
                ))}

                <div className="fl-reflect hero-lamps">
                    {REFLECTIONS.map(([x, len], k) => (
                        <svg key={x} {...BAND} className="fl-shimmer" style={cssVars({ "--k": k })}>
                            {k === 0 && (
                                <defs>
                                    <linearGradient id="fl-streak" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0" stopColor="var(--hero-lamp)" stopOpacity=".5" />
                                        <stop offset="1" stopColor="var(--hero-lamp)" stopOpacity="0" />
                                    </linearGradient>
                                </defs>
                            )}
                            <rect x={x - 1.5} y={WATER + 1} width="3" height={len} rx="1.5" fill="url(#fl-streak)" />
                        </svg>
                    ))}
                </div>

                <div className="fl-smoke">
                    {SMOKE.flatMap(({ dx, b, k }) =>
                        [0, 1, 2].map((i) => (
                            <span
                                key={`${k}-${i}`}
                                style={cssVars({ "--dx": `${dx}%`, "--b": `${b}%`, "--k": k * 3 + i })}
                            />
                        )),
                    )}
                </div>
            </div>
        </>
    );
}
