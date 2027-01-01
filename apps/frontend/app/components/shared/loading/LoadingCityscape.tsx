import {
    cssVars,
    ground,
    mirror,
    n1,
    pair,
    rng,
    trace,
    PIER_EDGES,
    PIER_FEET,
    PIER_PLANKS,
    PIER_SHADE,
    PIER_SNOW,
    SUNK_POSTS,
    SUNK_STONES,
    placed,
    smoothThrough,
    TERRACE_CAPS,
    TERRACE_SHADE,
    TERRACE_SNOW,
    yAt,
    type Pt,
} from "./loading-geometry";
import { LoadingBridge } from "./LoadingBridge";
import { BankRocks, LoadingWilds, TownRim } from "./LoadingWilds";
import { Snowfall } from "./Snowfall";
import { MistPuffs, type Puffs } from "./MistPuffs";

const BANK_KEYS: readonly Pt[] = [
    [0, 862],
    [200, 838],
    [330, 860],
    [480, 876],
    [640, 868],
    [780, 872],
    [900, 878],
    [1040, 881],
    [1160, 877],
    [1280, 866],
    [1420, 860],
    [1560, 880],
    [1680, 880],
    [1750, 842],
    [1840, 880],
    [1920, 950],
];
const BANK = smoothThrough(BANK_KEYS, 8);

const STREAM_LINE: readonly Pt[] = smoothThrough(
    [
        [968, 992],
        [976, 966],
        [1018, 944],
        [1088, 926],
        [1112, 912],
        [1072, 900],
        [1052, 890],
        [1076, 880],
    ],
    6,
);
const streamReach = (y: number) => 4 + 92 * (Math.max(0, y - 880) / 112) ** 1.3;
const stream = (margin: number) =>
    `${trace([
        ...STREAM_LINE.map(([x, y]): Pt => [x - streamReach(y) - margin, y]),
        ...[...STREAM_LINE].reverse().map(([x, y]): Pt => [x + streamReach(y) + margin, y]),
    ])}Z`;
const STREAM = stream(0);
const STREAM_EDGE = stream(3);
const STREAM_RIPPLES = "M1084,914h30M1078,923h24M1100,928h16M936,957h34M990,961h34M918,970h30M962,975h52M906,982h34";

const TUFTS = (() => {
    const rand = rng(61);
    const tones = ["", ""];
    const tuft = (x: number, y: number, h: number) => {
        const [w, a, b] = [h * 0.3, h * (0.7 + rand() * 0.4), h * (0.8 + rand() * 0.5)].map(Math.round);
        return `M${pair(Math.round(x), Math.round(y))}l${pair(-w, -a)} ${pair(w + 1, a)} ${pair(1, -b)} ${pair(1, b)} ${pair(w + 1, 1 - a)} ${pair(-w, a)}Z`;
    };
    for (let i = 0; i < 110; i++) {
        const y = 900 + rand() * 82;
        const middle = yAt(
            [...STREAM_LINE].reverse().map(([sx, sy]): Pt => [sy, sx]),
            y,
        );
        const away = streamReach(y) + 5 + rand() * rand() * 190;
        tones[i % 2] += tuft(middle + (i % 4 < 2 ? -away : away), y, 4 + (y - 890) / 14 + rand() * 3);
    }
    return tones;
})();
const PATHS = "M690,931Q780,934 872,953L872,961Q776,943 690,931ZM1068,953Q1160,938 1330,931Q1170,946 1068,961Z";

const MAPLES: readonly (readonly [x: number, scale: number, flip: boolean])[] = [
    [226, 0.64, true],
    [318, 0.52, false],
    [560, 0.5, false],
    [625, 0.6, true],
    [742, 0.62, false],
    [806, 0.46, true],
    [858, 0.32, false],
    [1112, 0.28, true],
    [1156, 0.4, false],
    [1214, 0.54, true],
    [1284, 0.7, false],
    [1345, 0.5, true],
    [1450, 0.45, true],
];

const BANK_MAPLES: readonly (readonly [x: number, y: number, scale: number, flip: boolean])[] = [
    [706, 906, 0.4, false],
    [752, 926, 0.52, true],
    [884, 908, 0.3, false],
    [1226, 902, 0.38, false],
    [1192, 928, 0.5, false],
    [1262, 932, 0.66, true],
];
const SAKURA = cssVars({
    "--ls-leaf-shade": "var(--ls-sakura-shade)",
    "--ls-leaf-body": "color-mix(in srgb, var(--ls-sakura-lit) 62%, var(--ls-sakura-shade))",
    "--ls-leaf-lit": "var(--ls-sakura-top, var(--ls-sakura-lit))",
});
const crown = (flip: boolean) => (flip ? "#ls-crown-b" : "#ls-crown-a");
const SCRUB: readonly (readonly [x: number, y: number, size: number])[] = [
    [706, 932, 0.24],
    [934, 906, 0.14],
    [1026, 906, 0.13],
    [1146, 922, 0.18],
    [1218, 938, 0.2],
    [1312, 938, 0.26],
];
const FALLEN_PETALS =
    "M900,972l5,-1.6l-1,3.4ZM926,984l4.6,1l-3,2.4ZM884,990l4,-2.4l.6,3.4ZM948,975l4.4,.4l-2.4,2.8ZM912,1000l4.6,-1l-1.6,3.2ZM974,996l4.4,.6l-2.6,2.4Z";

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
const POOLS: Puffs = [
    [270, 932, 210, 30],
    [445, 916, 90, 26],
    [600, 940, 180, 24],
    [1380, 922, 90, 26],
    [1500, 934, 210, 26],
    [1720, 924, 170, 28],
];
const SHADOWS: Puffs = [
    [250, 1000, 150, 22],
    [500, 986, 110, 16],
    [748, 936, 90, 13],
    [1700, 946, 110, 14],
    [1900, 942, 130, 14],
];
const DOORSTEPS: Puffs = [
    [550, 946, 170, 26],
    [868, 962, 95, 20],
    [1072, 962, 95, 20],
    [1500, 970, 210, 30],
    [1770, 944, 150, 26],
];
const FACADES: Puffs = [
    [70, 935, 190, 80],
    [400, 940, 90, 50],
    [570, 900, 150, 44],
    [1500, 928, 160, 44],
    [1740, 885, 120, 56],
    [1890, 905, 80, 40],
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
const RANGES = [
    ["distant", "var(--ls-distant-base)", ".7"],
    ["far", "var(--loading-mountain-far)", ".85"],
    ["midfar", "var(--loading-mountain-mid)", ".9"],
] as const;

export function LoadingCityscape() {
    return (
        <div className="ls-layer ls-par ls-par-town">
            <svg className="ls-layer" viewBox="0 0 1920 1080">
                <defs>
                    <path id="ls-banks" d={ground(BANK_KEYS)} />
                    <path id="ls-stream-shape" d={STREAM} />
                </defs>
                <LoadingWilds />
                <g className="ls-crowns">
                    {MAPLES.map(([x, s, flip]) => (
                        <g key={x} transform={`translate(${x} ${n1(yAt(BANK, x) + 13 * s)}) scale(${s})`}>
                            <use href={crown(flip)} />
                            {x > 700 && <TownRim x={x} crown={crown(flip)} />}
                        </g>
                    ))}
                </g>
                <use href="#ls-banks" fill="url(#ls-bank)" />
                <use href="#ls-banks" fill="url(#ls-turf)" />
                <use className="ls-winter" href="#ls-banks" fill="url(#ls-snow-bank)" />
                <path d={STREAM_EDGE} fill="var(--loading-mountain-near)" opacity=".5" />
                {["stream", "sky-mirror", "stream-tint"].map((paint) => (
                    <use key={paint} href="#ls-stream-shape" fill={`url(#ls-${paint})`} />
                ))}
                <path d={STREAM_RIPPLES} stroke="var(--ls-ripple)" strokeLinecap="round" opacity=".45" />
                <BankRocks />
                <path d={TUFTS[0]} fill="var(--loading-mountain-near)" opacity=".6" />
                <path d={TUFTS[1]} fill="var(--ls-turf-lit)" opacity=".6" />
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
                        {BANK_MAPLES.map(([x, y, sc]) => (
                            <ellipse key={x} cx={n1(x + 30 * sc)} cy={y + 12 * sc} rx={84 * sc} ry={13 * sc} />
                        ))}
                    </g>
                    {BANK_MAPLES.map(([x, y, sc, flip]) => (
                        <g key={x} transform={`translate(${x} ${y}) scale(${sc})`}>
                            <use href="#ls-trunk" />
                            <use href={crown(flip)} y="-14" />
                            <TownRim x={x} crown={crown(flip)} y="-14" />
                        </g>
                    ))}
                </g>

                <ellipse className="ls-unlit" cx="980" cy="880" rx="520" ry="110" fill="url(#ls-contact)" />

                <g className="ls-spring">
                    <rect x="0" y="850" width="1920" height="230" fill="var(--loading-sky-horizon)" opacity="0.12" />
                    <ellipse cx="960" cy="900" rx="800" ry="80" fill="var(--loading-sky-horizon)" opacity="0.08" />
                </g>

                <g transform="scale(0.85) translate(100, 150)" opacity="0.7">
                    <use className="ls-phone-hide" href="#building-a-alt" x="-100" y="850" />
                    <use className="ls-phone-hide" href="#building-c-alt" x="150" y="820" />
                    <use href="#building-b-alt" x="500" y="750" />
                    <g className="ls-phone-hide" filter="url(#ls-shade-r)">
                        <use href="#building-b" x="1800" y="700" />
                        <use href="#building-c-alt" x="1500" y="810" />
                    </g>
                </g>

                <g fill="var(--ls-ground)">
                    <path d="M-20,922 Q150,914 330,926 T700,934 C790,937 846,944 876,958 Q892,974 902,995 L-20,995 Z" />
                    <path d="M1038,995 Q1048,972 1066,958 C1110,938 1230,934 1330,930 Q1500,918 1700,928 T1940,924 L1940,995 Z" />
                </g>
                <path d={PATHS} fill="var(--ls-trail)" opacity=".5" />

                <g id="ls-mid-town" className="ls-mid-town" transform="scale(0.95) translate(50, 40)">
                    <use className="ls-phone-hide" href="#building-b" x="-50" y="720" />
                    <use className="ls-phone-hide" href="#building-a-alt" x="250" y="830" />
                    <use href="#building-c" x="450" y="880" />
                    <use
                        className="ls-phone-hide"
                        href="#string-light"
                        x="100"
                        y="780"
                        transform="rotate(10 100 780)"
                    />
                    <use href="#string-light" x="400" y="860" transform="rotate(-5 400 860)" />
                    <g
                        className="ls-key ls-ridge-lit"
                        fill="none"
                        stroke="var(--loading-key-edge)"
                        strokeWidth="5"
                        strokeLinecap="round"
                    >
                        <use className="ls-phone-hide" href="#bb-ridge" x="-50" y="720" />
                        <use className="ls-phone-hide" href="#ba-ridge" x="250" y="830" />
                        <use href="#bc-ridge" x="450" y="880" />
                    </g>
                    <g className="ls-phone-hide" filter="url(#ls-shade-r)">
                        <use href="#building-a" x="1400" y="860" />
                        <use href="#building-b-alt" x="1650" y="720" />
                        <use href="#building-c-alt" x="1850" y="880" />
                        <use href="#string-light" x="1350" y="850" transform="rotate(-8 1350 850)" />
                        <use href="#string-light" x="1600" y="780" transform="rotate(12 1600 750)" />
                    </g>
                </g>
                <MistPuffs puffs={POOLS} fill="url(#ls-mist-puff-valley)" opacity=".2" />
                <g className="ls-warm">
                    <MistPuffs puffs={POOLS} fill="url(#ls-spill)" />
                </g>

                <MistPuffs puffs={SHADOWS} fill="url(#ls-contact)" />

                <use href="#ls-water-shape" fill="url(#water-grad)" />
                <use href="#ls-water-shape" fill="url(#ls-sky-mirror)" />
                <g mask="url(#ls-reflect-mask)" opacity=".62">
                    {RANGES.map(([range, fill, opacity]) => (
                        <use
                            key={range}
                            href={`#ls-${range}-ridge`}
                            transform={mirror(985, 0.2)}
                            fill={fill}
                            opacity={opacity}
                        />
                    ))}
                </g>
                <g mask="url(#ls-reflect-mask)" fill="none" stroke="var(--loading-building-back-top)">
                    <use href="#ls-waterline" strokeWidth="14" opacity=".12" />
                    <use href="#ls-waterline" strokeWidth="5" opacity=".2" />
                    <use href="#ls-terrace-shape" y="3" strokeWidth="12" opacity=".16" />
                    <use href="#ls-terrace-shape" y="4" strokeWidth="5" opacity=".26" />
                </g>
                <path d={PIER_FEET} fill="var(--loading-building-back-top)" opacity=".36" />
                <g opacity=".9">
                    {SUNK_STONES.map((d) => (
                        <g key={d}>
                            <path d={d} fill="url(#ls-ishigaki)" />
                            <path d={d} fill="url(#ls-sunk)" />
                        </g>
                    ))}
                    {SUNK_POSTS.map((d) => (
                        <path key={d} d={d} fill="url(#ls-sunk-post)" />
                    ))}
                </g>

                <use href="#ls-terrace-shape" fill="url(#ls-ishigaki)" />
                <path d={TERRACE_CAPS} stroke="var(--loading-rim)" strokeWidth="1" opacity=".3" fill="none" />
                <path
                    className="ls-warm"
                    d={TERRACE_CAPS}
                    stroke="var(--loading-flame-edge)"
                    strokeWidth="2"
                    strokeOpacity=".4"
                    fill="none"
                />
                <path d={PIER_SHADE} fill="url(#ls-pier-shade)" />
                <path d={TERRACE_SHADE} fill="var(--loading-building-back-top)" opacity=".42" />
                <Snowfall id="ls-terrace-snow" d={TERRACE_SNOW} />
                <use className="ls-warm" href="#ls-terrace-shape" fill="url(#ls-lantern-spill)" />

                <g className="ls-warm">
                    <MistPuffs puffs={DOORSTEPS} fill="url(#ls-spill)" />
                </g>
                <use
                    href="#ls-waterline"
                    fill="none"
                    stroke="var(--ls-lake-far)"
                    strokeWidth="1.6"
                    opacity=".7"
                    mask="url(#ls-water-mask)"
                />

                <path className="ls-crowns" d={FALLEN_PETALS} fill="var(--ls-sakura-lit)" opacity=".7" />

                <g id="ls-hero-town">
                    <g className="ls-crowns" transform="translate(818 948) rotate(8) scale(.78)">
                        <use href="#ls-trunk" />
                        <use href="#ls-crown-a" y="-22" style={SAKURA} />
                    </g>
                    <LoadingBridge />
                    <use
                        className="ls-phone-hide"
                        href="#building-b"
                        x="0"
                        y="680"
                        transform="scale(1.2) translate(-20, -50)"
                    />
                    <use href="#building-a-alt" x="350" y="900" />
                    <use className="ls-phone-hide" href="#string-light" x="-50" y="850" transform="rotate(5 -50 850)" />
                    <g className="ls-phone-hide" transform="translate(205 745) rotate(25.6) scale(0.89)">
                        <use href="#string-light" />
                    </g>
                    {CHOCHIN.filter(([x]) => x < 960).map(([x, y]) => (
                        <use key={`${x}-${y}`} href="#ls-chochin" x={x} y={y} />
                    ))}
                    <g
                        className="ls-key ls-ridge-lit ls-phone-hide"
                        fill="none"
                        stroke="var(--loading-key-edge)"
                        strokeWidth="5"
                        strokeLinecap="round"
                    >
                        <use href="#bb-ridge" x="0" y="680" transform="scale(1.2) translate(-20, -50)" />
                        <use href="#ba-ridge" x="350" y="900" />
                    </g>
                    <g className="ls-phone-hide" filter="url(#ls-shade-r2)">
                        <use href="#building-b" x="1600" y="680" transform="scale(1.3) translate(50, -50)" />
                        <use href="#building-c" x="1400" y="900" />
                        <use href="#string-light" x="1500" y="900" transform="rotate(10 1500 900)" />
                        {CHOCHIN.filter(([x]) => x >= 960).map(([x, y]) => (
                            <use key={`${x}-${y}`} href="#ls-chochin" x={x} y={y} />
                        ))}
                    </g>
                </g>

                <g className="ls-warm">
                    <MistPuffs puffs={FACADES} fill="url(#ls-spill)" opacity=".6" />
                </g>

                <use href="#ls-pier-shape" fill="url(#wood-side)" />
                <path d={PIER_PLANKS} stroke="var(--loading-building-front-top)" strokeWidth=".8" opacity=".7" />
                <path d={PIER_EDGES} stroke="var(--loading-rim)" strokeWidth="1" opacity=".3" fill="none" />
                <Snowfall id="ls-pier-snow" d={PIER_SNOW} />
                <use className="ls-warm" href="#ls-pier-shape" fill="url(#ls-lantern-spill)" />
                <circle cx="470" cy="971" r="44" fill="url(#ls-bulb-glow)" />
                <rect x="463" y="964" width="14" height="15" rx="2" fill="url(#lan-body-honey)" />
                <path d="M461,964h18M463,979h14" stroke="var(--loading-building-front-top)" strokeWidth="2" />

                <g className="ls-autumn">
                    {HOSHIGAKI.map(([x, y]) => (
                        <use key={x} href="#ls-hoshigaki" x={x} y={y} />
                    ))}
                    {SETTLED.map(([x, y, turn, tone]) => (
                        <use
                            key={x}
                            href="#ls-maple"
                            transform={placed(x, y, 0.55, turn)}
                            fill={`var(--ls-leaf-${tone})`}
                        />
                    ))}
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
