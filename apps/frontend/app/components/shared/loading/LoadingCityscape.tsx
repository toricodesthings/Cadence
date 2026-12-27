import {
    cssVars,
    ground,
    MAPLE_LEAF,
    n1,
    num,
    pair,
    pt,
    risingEdges,
    rng,
    trace,
    PIER_EDGES,
    PIER_PLANKS,
    PIER_SHADE,
    placeShape,
    smoothThrough,
    TERRACE_CAPS,
    TERRACE_SHADE,
    yAt,
    type Pt,
} from "./loading-geometry";

const MID_KEYS: readonly Pt[] = [
    [0, 862],
    [200, 838],
    [330, 860],
    [450, 918],
    [600, 988],
    [720, 1000],
    [800, 962],
    [880, 908],
    [960, 856],
    [1040, 816],
    [1110, 792],
    [1180, 786],
    [1240, 802],
    [1290, 838],
    [1330, 890],
    [1370, 948],
    [1420, 1000],
    [1560, 1010],
    [1680, 902],
    [1750, 842],
    [1840, 880],
    [1920, 950],
];
const MID = smoothThrough(MID_KEYS, 8);

const TRAIL_LINE: readonly Pt[] = smoothThrough(
    [
        [1030, 1000],
        [1088, 966],
        [1120, 940],
        [1078, 918],
        [1096, 896],
        [1168, 880],
        [1196, 860],
        [1160, 840],
        [1152, 822],
        [1184, 804],
        [1190, 787],
    ],
    5,
);
const trailWidth = (y: number) => 2.5 + ((y - 787) / 213) * 13;
const TRAIL = `${trace([
    ...TRAIL_LINE.map(([x, y]): Pt => [x - trailWidth(y), y]),
    ...[...TRAIL_LINE].reverse().map(([x, y]): Pt => [x + trailWidth(y), y + 1]),
])}Z`;

const KNOLL_RIM = risingEdges(MID.filter(([x]) => x > 640 && x < 1190));
const KNOLL = (() => {
    const rand = rng(61);
    const onTrail = (x: number, y: number) =>
        TRAIL_LINE.some(([tx, ty]) => Math.abs(ty - y) < 9 && Math.abs(tx - x) < trailWidth(y) + 5);
    const inside = (x: number, y: number) => y > yAt(MID, x) + 4 && y < 985 && !onTrail(x, y);
    const grass = ["", "", ""];
    let [swales, steps] = ["", ""];
    const tuft = (x: number, y: number, h: number) => {
        const [w, a, b] = [h * 0.3, h * (0.7 + rand() * 0.4), h * (0.8 + rand() * 0.5)].map(Math.round);
        return `M${pair(Math.round(x), Math.round(y))}l${pair(-w, -a)} ${pair(w + 1, a)} ${pair(1, -b)} ${pair(1, b)} ${pair(w + 1, 1 - a)} ${pair(-w, a)}Z`;
    };
    for (let i = 0; i < 95; i++) {
        const x = 650 + rand() * 760;
        const y = yAt(MID, x) + 6 + rand() * (975 - yAt(MID, x));
        if (inside(x, y)) grass[i % 2] += tuft(x, y, 4 + Math.max(0, y - 800) / 32 + rand() * 3);
    }
    for (let x = 660; x < 1410; x += 6 + rand() * 15) grass[2] += tuft(x, yAt(MID, x) + 2, 5 + rand() * 4);
    for (let i = 0; i < 26; i++) {
        const x = 700 + rand() * 660;
        const y = yAt(MID, x) + 10 + rand() * 130;
        const w = 34 + rand() * 60;
        const tilt = (yAt(MID, x + w) - yAt(MID, x)) * 0.35;
        if (inside(x, y) && inside(x + w, y + tilt))
            swales += `M${pt(x, y)}q${pair(w * 0.45, tilt * 0.3 - 5)} ${pair(w, tilt)}q${pair(-w * 0.5, 5 - tilt * 0.2)} ${pair(-w, -tilt)}Z`;
    }
    TRAIL_LINE.forEach(([x, y], i) => {
        if (i % 2) steps += `M${pt(x - trailWidth(y), y)}h${num(trailWidth(y) * 2)}`;
    });
    return { grass, swales, steps };
})();

const MAPLES: readonly (readonly [x: number, scale: number, flip: boolean])[] = [
    [1012, 0.4, true],
    [1058, 0.58, false],
    [1128, 0.72, true],
    [1178, 0.5, false],
    [1236, 0.82, false],
    [1296, 0.56, true],
    [700, 0.66, false],
    [772, 0.48, true],
    [226, 0.64, true],
    [318, 0.52, false],
    [560, 0.5, false],
    [625, 0.6, true],
    [1345, 0.44, false],
    [1450, 0.45, true],
];

const SLOPE_MAPLES: readonly (readonly [x: number, y: number, scale: number, flip: boolean])[] = [
    [1070, 848, 0.56, false],
    [1262, 862, 0.54, true],
    [982, 906, 0.38, true],
];
const SAKURA_X = SLOPE_MAPLES[0][0];
const SAKURA = cssVars({
    "--ls-leaf-shade": "var(--ls-sakura-shade)",
    "--ls-leaf-body": "color-mix(in srgb, var(--ls-sakura-lit) 62%, var(--ls-sakura-shade))",
    "--ls-leaf-lit": "var(--ls-sakura-lit)",
});
const crown = (flip: boolean) => (flip ? "#ls-crown-b" : "#ls-crown-a");
const SCRUB: readonly (readonly [x: number, y: number, size: number])[] = [
    [735, 1000, 0.3],
    [822, 953, 0.24],
    [858, 930, 0.18],
    [936, 879, 0.22],
    [1030, 827, 0.26],
    [1092, 806, 0.2],
    [1226, 806, 0.22],
    [1268, 830, 0.28],
    [1306, 872, 0.24],
    [1008, 912, 0.16],
    [1106, 854, 0.17],
    [1230, 868, 0.2],
    [1352, 940, 0.26],
];
const FALLEN_PETALS =
    "M1092,872l5,-1.6l-1,3.4ZM1118,880l4.6,1l-3,2.4ZM1060,884l4,-2.4l.6,3.4ZM1140,866l4.4,.4l-2.4,2.8ZM1104,896l4.6,-1l-1.6,3.2Z";

const HEARTHS: readonly (readonly [number, number, number, number, number, number])[] = [
    [330, 870, 900, 440, 7.5, -2],
    [1610, 860, 860, 430, 9.5, -6],
];

const CHOCHIN: readonly (readonly [number, number])[] = [
    [186, 876],
    [162, 732],
    [445, 897],
    [335, 897],
    [1380, 902],
    [1620, 902],
];
const HOSHIGAKI: readonly (readonly [number, number])[] = [
    [355, 901],
    [425, 901],
    [1447, 908],
    [1528, 909],
];

const SETTLED: readonly (readonly [number, number, number, number])[] = [
    [362, 884, 30, 1],
    [398, 876, -50, 2],
    [430, 888, 80, 1],
    [1432, 886, 20, 2],
    [1510, 874, -35, 1],
    [1590, 890, 70, 2],
    [80, 1031, 10, 1],
    [210, 1027, -60, 2],
    [1560, 1021, 45, 1],
    [1760, 1029, -20, 2],
];
const settledPath = (tone: number) =>
    SETTLED.filter((l) => l[3] === tone)
        .map(([x, y, r]) => placeShape(MAPLE_LEAF, x, y, 0.55, r))
        .join(" ");

export function LoadingCityscape() {
    return (
        <div className="ls-layer ls-par ls-par-town">
            <svg className="ls-layer" viewBox="0 0 1920 1080">
                <defs>
                    <path id="ls-knoll" d={ground(MID_KEYS)} />
                </defs>
                <g className="ls-crowns">
                    {MAPLES.map(([x, s, flip]) => (
                        <use
                            key={x}
                            href={crown(flip)}
                            transform={`translate(${x} ${n1(yAt(MID, x) + 13 * s)}) scale(${s})`}
                        />
                    ))}
                </g>
                <use href="#ls-knoll" fill="url(#mountain-mid)" />
                <use className="ls-key" href="#ls-knoll" fill="url(#ls-moonlight)" opacity=".55" />
                <use href="#ls-knoll" fill="url(#ls-town-bounce)" />
                <use className="ls-winter" href="#ls-knoll" fill="url(#ls-snow-knoll)" />
                <use href="#ls-knoll" fill="url(#ls-lee)" />
                <path d={KNOLL.swales} fill="var(--loading-mountain-near)" opacity=".3" />
                <path d={TRAIL} fill="var(--ls-trail)" opacity=".55" />
                <path d={KNOLL.steps} stroke="var(--loading-mountain-near)" strokeWidth="1.2" opacity=".6" />
                <path d={KNOLL.grass[0]} fill="var(--loading-mountain-near)" opacity=".5" />
                <path d={KNOLL.grass[1]} fill="var(--ls-turf-lit)" opacity=".5" />
                <path d={KNOLL.grass[2]} fill="var(--loading-mountain-near)" />
                <path d={KNOLL_RIM} fill="none" stroke="var(--loading-rim)" strokeWidth="1.2" opacity=".22" />
                <g className="ls-crowns">
                    {SCRUB.map(([x, y, size], i) => (
                        <use
                            key={x}
                            href={crown(i % 2 === 0)}
                            transform={`translate(${x} ${y}) scale(${size} ${n1(size * 70) / 100})`}
                        />
                    ))}
                </g>
                <g className="ls-crowns">
                    <g fill="url(#ls-contact)">
                        {SLOPE_MAPLES.map(([x, y, sc]) => (
                            <ellipse key={x} cx={n1(x + 30 * sc)} cy={y + 12 * sc} rx={84 * sc} ry={13 * sc} />
                        ))}
                    </g>
                    {SLOPE_MAPLES.map(([x, y, sc, flip]) => (
                        <g key={x} transform={`translate(${x} ${y}) scale(${sc})`}>
                            <use href="#ls-trunk" />
                            <use href={crown(flip)} y="-14" style={x === SAKURA_X ? SAKURA : undefined} />
                        </g>
                    ))}
                    <path d={FALLEN_PETALS} fill="var(--ls-sakura-lit)" opacity=".7" />
                </g>

                <g className="ls-spring">
                    <rect x="0" y="850" width="1920" height="230" fill="var(--loading-sky-horizon)" opacity="0.12" />
                    <ellipse cx="960" cy="900" rx="800" ry="80" fill="var(--loading-sky-horizon)" opacity="0.08" />
                </g>

                <g transform="scale(0.85) translate(100, 150)" opacity="0.7">
                    <use href="#building-a-alt" x="-100" y="850" />
                    <use href="#building-c-alt" x="150" y="820" />
                    <use href="#building-b-alt" x="500" y="750" />
                    <g filter="url(#ls-shade-r)">
                        <use href="#building-b" x="1800" y="700" />
                        <use href="#building-c-alt" x="1500" y="810" />
                    </g>
                </g>

                <g fill="var(--ls-ground)">
                    <path d="M-20,922 Q150,914 330,926 T700,934 C770,938 800,982 880,995 L-20,995 Z" />
                    <path d="M1150,995 C1230,988 1255,936 1330,930 Q1500,918 1700,928 T1940,924 L1940,995 Z" />
                </g>

                <g transform="scale(0.95) translate(50, 40)" opacity="0.9">
                    <use href="#building-b" x="-50" y="720" />
                    <use href="#building-a-alt" x="250" y="830" />
                    <use href="#building-c" x="450" y="880" />
                    <use href="#string-light" x="100" y="780" transform="rotate(10 100 780)" />
                    <use href="#string-light" x="400" y="860" transform="rotate(-5 400 860)" />
                    <g
                        className="ls-key"
                        fill="none"
                        stroke="var(--loading-key-edge)"
                        strokeWidth="5"
                        strokeLinecap="round"
                        opacity=".2"
                    >
                        <use href="#bb-ridge" x="-50" y="720" />
                        <use href="#ba-ridge" x="250" y="830" />
                        <use href="#bc-ridge" x="450" y="880" />
                    </g>
                    <g filter="url(#ls-shade-r)">
                        <use href="#building-a" x="1400" y="860" />
                        <use href="#building-b-alt" x="1650" y="720" />
                        <use href="#building-c-alt" x="1850" y="880" />
                        <use href="#string-light" x="1350" y="850" transform="rotate(-8 1350 850)" />
                        <use href="#string-light" x="1600" y="780" transform="rotate(12 1600 750)" />
                    </g>
                </g>
                <g fill="url(#ls-spill)">
                    <ellipse cx="300" cy="930" rx="110" ry="16" />
                    <ellipse cx="590" cy="936" rx="90" ry="14" />
                    <ellipse cx="1480" cy="930" rx="110" ry="14" />
                    <ellipse cx="1720" cy="922" rx="90" ry="14" />
                </g>

                <use href="#ls-water-shape" fill="url(#water-grad)" />
                <g fill="url(#ls-spill)">
                    <ellipse cx="420" cy="1000" rx="110" ry="10" />
                    <ellipse cx="1520" cy="1000" rx="150" ry="10" />
                    <ellipse cx="130" cy="1062" rx="120" ry="10" />
                </g>

                <use href="#ls-terrace-shape" fill="url(#ls-ishigaki)" />
                <path d={TERRACE_CAPS} stroke="var(--loading-rim)" strokeWidth="1" opacity=".3" fill="none" />
                <path d={PIER_SHADE} fill="url(#ls-pier-shade)" />
                <path d={TERRACE_SHADE} fill="var(--loading-building-back-top)" opacity=".42" />

                <g id="ls-hero-town">
                    <use href="#building-b" x="0" y="680" transform="scale(1.2) translate(-20, -50)" />
                    <use href="#building-a-alt" x="350" y="900" />
                    <use href="#string-light" x="-50" y="850" transform="rotate(5 -50 850)" />
                    <g transform="translate(205 745) rotate(25.6) scale(0.89)">
                        <use href="#string-light" />
                    </g>
                    {CHOCHIN.filter(([x]) => x < 960).map(([x, y]) => (
                        <use key={`${x}-${y}`} href="#ls-chochin" x={x} y={y} />
                    ))}
                    <g
                        className="ls-key"
                        fill="none"
                        stroke="var(--loading-key-edge)"
                        strokeWidth="5"
                        strokeLinecap="round"
                        opacity=".2"
                    >
                        <use href="#bb-ridge" x="0" y="680" transform="scale(1.2) translate(-20, -50)" />
                        <use href="#ba-ridge" x="350" y="900" />
                    </g>
                    <g filter="url(#ls-shade-r2)">
                        <use href="#building-b" x="1600" y="680" transform="scale(1.3) translate(50, -50)" />
                        <use href="#building-c" x="1400" y="900" />
                        <use href="#string-light" x="1500" y="900" transform="rotate(10 1500 900)" />
                        {CHOCHIN.filter(([x]) => x >= 960).map(([x, y]) => (
                            <use key={`${x}-${y}`} href="#ls-chochin" x={x} y={y} />
                        ))}
                    </g>
                </g>

                <use href="#ls-pier-shape" fill="url(#wood-side)" />
                <path d={PIER_PLANKS} stroke="var(--loading-building-front-top)" strokeWidth=".8" opacity=".7" />
                <path d={PIER_EDGES} stroke="var(--loading-rim)" strokeWidth="1" opacity=".3" fill="none" />
                <circle cx="470" cy="971" r="30" fill="url(#ls-bulb-glow)" />
                <rect x="463" y="964" width="14" height="15" rx="2" fill="url(#lan-body-honey)" />
                <path d="M461,964h18M463,979h14" stroke="var(--loading-building-front-top)" strokeWidth="2" />

                <g className="ls-autumn">
                    {HOSHIGAKI.map(([x, y]) => (
                        <use key={x} href="#ls-hoshigaki" x={x} y={y} />
                    ))}
                    <path d={settledPath(1)} fill="var(--ls-leaf-1)" />
                    <path d={settledPath(2)} fill="var(--ls-leaf-2)" />
                </g>

                <g className="ls-winter" fill="none" stroke="var(--loading-particle-color)" strokeLinecap="round">
                    <g opacity="0.35">
                        <path d="M-50,1026 Q200,1016 470,1015" strokeWidth="4" />
                        <path d="M1460,1014 Q1700,1016 1950,1027" strokeWidth="4" />
                    </g>
                </g>
            </svg>
            {HEARTHS.map(([x, y, w, h, dur, delay]) => (
                <div
                    key={x}
                    className="ls-hearth"
                    style={cssVars({
                        "--x": x - w / 2,
                        "--y": y - h / 2,
                        "--w": w,
                        "--h": h,
                        "--dur": `${dur}s`,
                        "--delay": `${delay}s`,
                    })}
                >
                    <div />
                </div>
            ))}
        </div>
    );
}
