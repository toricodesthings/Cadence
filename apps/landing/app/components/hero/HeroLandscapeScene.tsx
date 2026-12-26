import { cssVars, n1, pt, rng, yAt, type Pt } from "~/lib/geometry";
import {
    crag,
    faces,
    folds,
    LAND_H as H,
    LAND_W as W,
    litEdges,
    num,
    pair,
    reeds,
    ridge,
    ridgeFill,
    slopeTones,
    strata,
    trace,
    type Moon,
    type Ridge,
    type Summit,
} from "~/lib/terrain";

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
const FAR = ridge([
    [0, 136],
    [120, 124],
    [260, 116],
    [400, 134],
    [520, 144],
    [660, 126],
    [780, 132],
    [900, 152],
    [1040, 138],
    [1160, 126],
    [1300, 146],
    [1420, 132],
    [1540, 116],
    [1680, 128],
    [1800, 140],
    [1920, 120],
]);
const MID = ridge([
    [0, 178],
    [180, 166],
    [380, 192],
    [600, 172],
    [820, 200],
    [1000, 186],
    [1200, 202],
    [1420, 178],
    [1640, 198],
    [1920, 174],
]);
const TERRACE = ridge([
    [940, 300],
    [984, 246],
    [1036, 228],
    [1110, 220],
    [1200, 217],
    [1290, 221],
    [1372, 232],
    [1452, 252],
    [1530, 300],
]);
const NEAR = ridge([
    [0, 236],
    [200, 226],
    [440, 248],
    [640, 242],
    [820, 256],
    [960, 268],
    [1110, 266],
    [1260, 260],
    [1440, 250],
    [1660, 232],
    [1800, 240],
    [1920, 232],
]);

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

const chain = (pairs: readonly Pt[]) =>
    pairs
        .map(([x, y]) => pair(x, y))
        .join(" ")
        .replaceAll(" -", "-");

function spruce(x: number, b: number, h: number, w: number): string {
    return (
        `M${pt(x - w, b)}q` +
        chain([
            [w * 0.38, -h * 0.3],
            [w * 0.6, -h * 0.55],
            [w * 0.14, -h * 0.27],
            [w * 0.4, -h * 0.45],
            [w * 0.26, h * 0.18],
            [w * 0.4, h * 0.45],
            [w * 0.22, h * 0.25],
            [w * 0.6, h * 0.55],
        ]) +
        "Z"
    );
}

function fir(x: number, b: number, h: number, w: number): string {
    const left: string[] = [];
    const right: string[] = [];
    let at = 0;
    for (let i = 0; i < 3; i++) {
        const out = w * (1 - i * 0.26);
        const tuck = w * (0.46 - i * 0.12);
        const drop = i ? h * 0.02 : 0;
        const climb = chain([
            [out * 0.4, -h * 0.1],
            [out - tuck, -h * 0.25],
        ]);
        const fall = chain([
            [out * 0.6 - tuck, h * 0.15],
            [out - tuck, h * 0.25],
        ]);
        left.push(`l${pair(at - out, -drop)}q${climb}`);
        right.unshift(`q${fall}l${pair(at - out, drop)}`);
        at = tuck;
    }
    return `M${pt(x, b)}${left.join("")}l${pair(at, -h * 0.21)} ${pair(at, h * 0.21)}${right.join("")}Z`;
}

function canopy(x: number, b: number, h: number): string {
    const disc = (cx: number, cy: number, r: number) => {
        const arc = `a${num(r)},${num(r)} 0 1,1 `;
        return `M${pt(cx - r, cy)}${arc}${num(2 * r)},0${arc}${num(-2 * r)},0Z`;
    };
    const r = h * 0.34;
    return disc(x, b - h + r, r) + disc(x - r * 0.7, b - r * 0.8, r * 0.8) + disc(x + r * 0.75, b - r * 0.75, r * 0.78);
}

export function grove(
    line: readonly Pt[],
    cx: number,
    count: number,
    spread: number,
    hMax: number,
    seed: number,
): string {
    const rand = rng(seed);
    const x0 = cx - spread * 0.6;
    const x1 = cx + spread * 0.6;
    let d = `M${pt(x0, yAt(line, x0) + 6)}Q${pt(cx, yAt(line, cx) - hMax * 0.6)} ${pt(x1, yAt(line, x1) + 6)}V${H}H${n1(x0)}Z`;
    for (let i = 0; i < count; i++) {
        const u = (i + 0.5) / count - 0.5 + (rand() - 0.5) * 0.18;
        const x = cx + u * spread;
        const bell = 1 - Math.abs(u) * 1.3;
        const h = hMax * (0.45 + 0.55 * bell) * (0.85 + rand() * 0.3);
        const b = yAt(line, x) + 4 - hMax * 0.18 * bell;
        const w = h * (0.34 + rand() * 0.08);
        d += rand() < 0.4 ? canopy(x, b, h * 0.8) : h > 36 ? fir(x, b, h, w) : spruce(x, b, h, w);
    }
    return d;
}

export function scatter(line: readonly Pt[], x0: number, x1: number, count: number, h: number, seed: number): string {
    const rand = rng(seed);
    let d = "";
    for (let i = 0; i < count; i++) {
        const x = x0 + (x1 - x0) * rand();
        const th = h * (0.6 + rand() * 0.5);
        d += rand() < 0.35 ? canopy(x, yAt(line, x) + 3, th * 0.8) : spruce(x, yAt(line, x) + 3, th, th * 0.36);
    }
    return d;
}

export interface House {
    body: string;
    windows: Pt[];
    ridge: string;
    chimney?: Pt;
}

export function house(line: readonly Pt[], x: number, w: number, h: number, sink: number, panes: number): House {
    const b = yAt(line, x) + 6 + sink;
    const top = b - h;
    const roof = top - h * 0.6;
    const eave = w / 2 + 2.5;
    const windows: Pt[] = [];
    for (let i = 0; i < panes; i++) {
        windows.push([n1(x + w * ((i + 0.5) / panes - 0.5)), n1(top + h * 0.38)]);
    }
    return {
        body: `M${pt(x - w / 2, b)}L${pt(x - w / 2, top)}L${pt(x - eave, top)}L${pt(x, roof)}L${pt(x + eave, top)}L${pt(x + w / 2, top)}L${pt(x + w / 2, b)}Z`,
        ridge: `M${pt(x - eave, top)}L${pt(x, roof)}`,
        windows,
        chimney: h >= 18 ? [n1(x + w * 0.26), n1(roof + h * 0.22)] : undefined,
    };
}

const FAR_TREES =
    grove(FAR.line, 250, 14, 200, 10, 43) +
    grove(FAR.line, 1170, 12, 170, 9, 47) +
    grove(FAR.line, 1560, 16, 230, 11, 53) +
    scatter(FAR.line, 560, 860, 9, 7, 59);
const MID_TREES =
    grove(MID.line, 150, 20, 210, 18, 7) +
    grove(MID.line, 640, 12, 130, 15, 13) +
    grove(MID.line, 1430, 22, 230, 19, 17) +
    grove(MID.line, 1800, 16, 170, 16, 19) +
    scatter(MID.line, 300, 480, 5, 12, 61) +
    scatter(MID.line, 1020, 1280, 7, 12, 67);
const TERRACE_TREES =
    grove(TERRACE.line, 1030, 5, 46, 26, 31) +
    grove(TERRACE.line, 1166, 5, 76, 34, 71) +
    grove(TERRACE.line, 1330, 7, 80, 30, 37) +
    scatter(TERRACE.line, 1214, 1262, 2, 26, 73);
const NEAR_TREES =
    grove(NEAR.line, 70, 9, 190, 58, 23) +
    grove(NEAR.line, 330, 10, 170, 30, 79) +
    grove(NEAR.line, 1600, 12, 210, 34, 29) +
    grove(NEAR.line, 1860, 8, 170, 54, 83) +
    scatter(NEAR.line, 520, 900, 6, 17, 89) +
    scatter(NEAR.line, 1380, 1480, 3, 18, 97);

const HAMLET = [
    house(TERRACE.line, 1066, 22, 12, 4, 1),
    house(TERRACE.line, 1102, 32, 17, 0, 2),
    house(TERRACE.line, 1146, 24, 13, 6, 1),
    house(TERRACE.line, 1192, 38, 20, 1, 2),
    house(TERRACE.line, 1240, 26, 14, 6, 1),
    house(TERRACE.line, 1276, 20, 11, 2, 1),
];
const FARM = house(MID.line, 556, 20, 10, 3, 1);

const MID_FOLDS = folds(MID.line, 90, 34, 1, 5);
const NEAR_FOLDS = folds(NEAR.line, 110, 40, 1, 7);
const NEAR_REEDS = reeds(
    NEAR.line,
    [
        [214, 20],
        [246, 27],
        [452, 24],
        [488, 17],
        [566, 21],
        [664, 23],
        [700, 16],
        [764, 19],
        [1236, 18],
        [1268, 24],
        [1346, 17],
        [1500, 22],
        [1724, 26],
        [1752, 18],
    ],
    1,
    31,
);

const RIVER_FAR = "M236,165Q330,158 430,160T612,163Q700,165 772,172L772,175Q690,170 612,169T430,167Q330,166 236,169Z";
const RIVER_NEAR =
    "M520,207C650,203 770,206 852,219S944,250 950,290L1024,290C1016,256 976,230 904,215S660,209 520,210Z";
const GLITTER = "M352,161.5H392M404,163.5H452M372,165.5H424M438,161.5H470M462,165H500M318,164H342";
const RIPPLES = "M700,208.5H770M812,216H868M880,228H930M908,240H966M934,252H990";

const LANE: readonly Pt[] = [
    [1020, 237],
    [977, 251],
];
const WAYSIDE: Pt = [1392, yAt(MID.line, 1392) + 9];

export const BEACON: Pt = [1420, 8];

const BAND = {
    viewBox: `0 0 ${W} ${H}`,
    preserveAspectRatio: "xMidYMax slice",
    "aria-hidden": true,
    focusable: "false",
} as const;

export function Grad({ id, top, base }: { id: string; top: string; base: string }) {
    return (
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={top} />
            <stop offset="1" stopColor={base} />
        </linearGradient>
    );
}

export function Mist({ id, color }: { id: string; color: string }) {
    return (
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity="0" />
            <stop offset=".55" stopColor={color} stopOpacity=".55" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
    );
}

export function Relief({
    id,
    land,
    moon,
    depth = 1,
}: {
    id: string;
    land: readonly Ridge[];
    moon: Moon;
    depth?: number;
}) {
    return (
        <>
            <linearGradient
                id={id}
                gradientUnits="userSpaceOnUse"
                x1="0"
                x2={W}
                gradientTransform={`translate(${-140 * moon}) skewX(${40 * moon})`}
            >
                {slopeTones(land, moon).map(({ at, tone }) => (
                    <stop
                        key={at}
                        offset={Math.round((at / W) * 1000) / 1000}
                        stopColor={tone > 0 ? "var(--hero-land-rim)" : "var(--color-twilight-void)"}
                        stopOpacity={Math.round(Math.abs(tone) * (tone > 0 ? 0.12 : 0.34) * depth * 100) / 100}
                    />
                ))}
            </linearGradient>
            <path d={land.map(ridgeFill).join("")} fill={`url(#${id})`} />
        </>
    );
}

export function Contact({ id, land }: { id: string; land: readonly Ridge[] }) {
    return (
        <g
            fill="none"
            stroke="var(--color-twilight-void)"
            strokeOpacity=".12"
            strokeWidth="44"
            strokeLinecap="square"
            opacity=".42"
        >
            <path id={id} d={land.map(({ top }) => top).join("")} />
            {[34, 25, 17, 10, 4].map((width) => (
                <use key={width} href={`#${id}`} strokeWidth={width} />
            ))}
        </g>
    );
}

export function Reeds({ d }: { d: string }) {
    return (
        <path
            d={d}
            fill="var(--color-twilight-void)"
            stroke="var(--hero-land-rim)"
            strokeWidth=".35"
            strokeOpacity=".2"
        />
    );
}

function Light({ at, x, y, r = 1.6 }: { at: number; x: number; y: number; r?: number }) {
    return (
        <g className="hero-lamp" style={cssVars({ "--at": `${at}ms` })}>
            <circle cx={x} cy={y} r={r * 5.5} fill="url(#hl-lamp)" />
            <circle cx={x} cy={y} r={r} fill="var(--hero-lamp)" />
        </g>
    );
}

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
                <path d={PEAKS_FILL} fill={`url(#${id}-distant)`} />
                <path d={PEAKS_SHADE} fill={`url(#${id}-shade)`} />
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

function Pane({ at, x, y }: { at: number; x: number; y: number }) {
    return (
        <g className="hero-lamp" style={cssVars({ "--at": `${at}ms` })}>
            <circle cx={x} cy={y + 1} r="8" fill="url(#hl-lamp)" />
            <rect x={n1(x - 1.6)} y={n1(y - 1.2)} width="3.2" height="3.8" rx=".5" fill="var(--hero-lamp)" />
        </g>
    );
}

export function LandLayers() {
    return (
        <>
            <svg {...BAND}>
                <defs>
                    <Grad id="hl-far" top="var(--hero-land-far)" base="var(--hero-land-haze)" />
                    <Grad id="hl-mid" top="var(--hero-land-mid)" base="var(--hero-land-far)" />
                    <Grad
                        id="hl-terrace"
                        top="color-mix(in srgb, var(--hero-land-near) 70%, var(--hero-land-mid))"
                        base="var(--hero-land-near)"
                    />
                    <Grad id="hl-near" top="var(--hero-land-near)" base="var(--color-twilight-void)" />
                    <Mist id="hl-mist" color="var(--hero-land-haze)" />
                    <Mist id="hl-fog" color="var(--hero-land-mid)" />
                    <linearGradient id="hl-water" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0" stopColor="var(--hero-land-water)" stopOpacity=".1" />
                        <stop offset=".4" stopColor="var(--hero-land-water)" stopOpacity=".6" />
                        <stop offset="1" stopColor="var(--hero-land-water)" stopOpacity=".15" />
                    </linearGradient>
                    <Grad
                        id="hl-bend"
                        top="color-mix(in srgb, var(--hero-land-water) 55%, var(--hero-land-mid))"
                        base="var(--hero-land-mid)"
                    />
                    <radialGradient id="hl-moonwash">
                        <stop offset="0" stopColor="var(--hero-moon-halo)" stopOpacity=".16" />
                        <stop offset="1" stopColor="var(--hero-moon-halo)" stopOpacity="0" />
                    </radialGradient>
                    <radialGradient id="hl-village">
                        <stop offset="0" stopColor="var(--hero-lamp)" stopOpacity=".22" />
                        <stop offset="1" stopColor="var(--hero-lamp)" stopOpacity="0" />
                    </radialGradient>
                    <linearGradient id="hl-streak" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stopColor="var(--hero-lamp)" stopOpacity=".5" />
                        <stop offset="1" stopColor="var(--hero-lamp)" stopOpacity="0" />
                    </linearGradient>
                    <filter id="hl-haze" x="-20%" y="-150%" width="140%" height="400%">
                        <feGaussianBlur stdDeviation="7 3" />
                    </filter>
                </defs>

                <Massifs id="hl" rim="hero-land-rim" />
                <ellipse cx="430" cy="128" rx="330" ry="58" fill="url(#hl-moonwash)" />

                <path d={ridgeFill(FAR) + FAR_TREES} fill="url(#hl-far)" />
                <Relief id="hl-far-r" land={[FAR]} moon={1} />
                <path
                    className="hero-land-rim"
                    d={litEdges(FAR.line, 1)}
                    fill="none"
                    stroke="var(--hero-land-rim)"
                    strokeWidth="1.2"
                    strokeLinecap="round"
                    opacity=".2"
                />
                <rect y="124" width={W} height="80" fill="url(#hl-mist)" />

                <path d={RIVER_FAR} fill="url(#hl-water)" />
                <path
                    className="hero-land-rim"
                    d={GLITTER}
                    stroke="var(--hero-moon)"
                    strokeWidth="1"
                    strokeLinecap="round"
                    opacity=".55"
                />

                <Contact id="hl-mid-ao" land={[MID]} />
                <path d={ridgeFill(MID) + MID_TREES + FARM.body} fill="url(#hl-mid)" />
                <Relief id="hl-mid-r" land={[MID]} moon={1} />
                <path d={MID_FOLDS} fill="var(--color-twilight-void)" opacity=".16" />
                <path
                    className="hero-land-rim"
                    d={litEdges(MID.line, 1)}
                    fill="none"
                    stroke="var(--hero-land-rim)"
                    strokeWidth="1"
                    strokeLinecap="round"
                    opacity=".14"
                />
                <rect y="176" width={W} height="70" fill="url(#hl-mist)" opacity=".7" />
                <g filter="url(#hl-haze)" fill="var(--hero-land-haze)">
                    <ellipse cx="330" cy="212" rx="250" ry="6" opacity=".3" />
                    <ellipse cx="1560" cy="218" rx="270" ry="6" opacity=".3" />
                </g>

                <path d={RIVER_NEAR} fill="url(#hl-bend)" opacity=".8" />
                <path
                    className="hero-land-rim"
                    d={RIPPLES}
                    stroke="var(--hero-land-rim)"
                    strokeWidth=".8"
                    strokeLinecap="round"
                    opacity=".28"
                />

                <g className="hero-hamlet">
                    <ellipse className="hero-land-glow" cx="1166" cy="212" rx="240" ry="64" fill="url(#hl-village)" />

                    <Contact id="hl-terrace-ao" land={[TERRACE]} />
                    <path
                        d={ridgeFill(TERRACE) + TERRACE_TREES + HAMLET.map((c) => c.body).join("")}
                        fill="url(#hl-terrace)"
                    />
                    <Relief id="hl-terrace-r" land={[TERRACE]} moon={1} depth={0.7} />
                    <path
                        className="hero-land-rim"
                        d={HAMLET.map((c) => c.ridge).join("")}
                        fill="none"
                        stroke="var(--hero-land-rim)"
                        strokeWidth="1"
                        strokeLinecap="round"
                        opacity=".32"
                    />
                    <g className="hero-land-glow">
                        <ellipse cx="1170" cy="234" rx="160" ry="28" fill="url(#hl-village)" />
                        <rect x="969" y="255" width="3" height="13" rx="1.5" fill="url(#hl-streak)" />
                    </g>
                </g>

                <Contact id="hl-near-ao" land={[NEAR]} />
                <path d={ridgeFill(NEAR) + NEAR_TREES} fill="url(#hl-near)" />
                <Relief id="hl-near-r" land={[NEAR]} moon={1} depth={0.35} />
                <path d={NEAR_FOLDS} fill="var(--color-twilight-void)" opacity=".4" />
                <Reeds d={NEAR_REEDS} />
                <rect y="226" width={W} height="60" fill="url(#hl-fog)" opacity=".45" />
            </svg>

            <svg {...BAND} className="hero-lamps">
                <defs>
                    <radialGradient id="hl-lamp">
                        <stop offset="0" stopColor="var(--hero-lamp)" stopOpacity=".55" />
                        <stop offset="1" stopColor="var(--hero-lamp)" stopOpacity="0" />
                    </radialGradient>
                </defs>
                <Light at={1560} x={BEACON[0]} y={BEACON[1]} r={1.3} />
                <Light at={1620} x={FARM.windows[0][0]} y={FARM.windows[0][1] + 1} r={1.2} />
                <Light at={1660} x={WAYSIDE[0]} y={WAYSIDE[1]} r={1.4} />
                <g className="hero-hamlet">
                    {LANE.map(([x, y], i) => (
                        <Light key={x} at={1720 + i * 60} x={x} y={y} r={1.4} />
                    ))}
                    {HAMLET.flatMap((c, i) =>
                        c.windows.map(([x, y]) => <Pane key={x} at={1820 + i * 60} x={x} y={y} />),
                    )}
                </g>
            </svg>
        </>
    );
}
