import { BAND, Contact, Grad, Mirror, Mist, Relief, Trees } from "~/components/hero/LandKit";
import { Massifs, SHRINE_LIGHT } from "~/components/hero/Massifs";
import { Boat, DISTRICT_IDS, TownLife } from "~/components/hero/TownScene";
import { grove, plant, scatter } from "~/lib/flora";
import { cssVars } from "~/lib/geometry";
import { folds, LAND_H as H, LAND_W as W, litEdges, ridge, ridgeFill, type Moon } from "~/lib/terrain";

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
const MIRROR = `matrix(-1 0 0 1 ${W} 0)`;
const BOATS = [
    { x: 1011, y: 240, s: 1 },
    { x: 902, y: 222, s: 0.7 },
];

export function FinaleLandScene() {
    return (
        <div className="land-scene">
            <svg {...BAND}>
                <defs>
                    <Grad id="fl-far" top="var(--hero-land-far)" base="var(--hero-land-haze)" />
                    <Grad id="fl-mid" top="var(--hero-land-mid)" base="var(--hero-land-far)" />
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
                    <radialGradient id="fl-moonwash">
                        <stop offset="0" stopColor="var(--hero-moon-halo)" stopOpacity=".14" />
                        <stop offset="1" stopColor="var(--hero-moon-halo)" stopOpacity="0" />
                    </radialGradient>
                </defs>

                <Massifs id="fl" flip cloud={0.6} />
                <ellipse cx="1500" cy="130" rx="320" ry="56" fill="url(#fl-moonwash)" />
                <path id="fl-far-land" d={ridgeFill(FAR)} fill="url(#fl-far)" />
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
                <path id="fl-mid-land" d={ridgeFill(MID_W) + ridgeFill(MID_E)} fill="url(#fl-mid)" />
                <Relief id="fl-mid-r" land={[MID_W, MID_E]} moon={-1} depth={0.6} />
                <path d={MID_FOLDS} fill="var(--color-twilight-void)" opacity=".16" />

                <g id="fl-mid-trees">
                    <Trees id="fl-mid-foot" flora={MID_TREES} tone="mid" moon={MOON} />
                </g>
                <rect y={WATER} width={W} height={H - WATER + 2} fill="url(#fl-lake)" />
                <Mirror id="fl-lake-m" y={WATER} squash={0.5} strength={0.82}>
                    <rect width={W} height={WATER} fill="url(#fl-ghost)" opacity=".35" />
                    <g transform={MIRROR}>
                        <use href="#fl-peaks" />
                    </g>
                    <use href="#fl-far-land" />
                    <rect y="132" width={W} height="70" fill="url(#fl-mist)" opacity=".55" />
                    <use href="#fl-mid-land" />
                    <use href="#fl-mid-trees" />
                </Mirror>
                <ellipse cx="1000" cy={WATER + 6} rx="380" ry="12" fill="url(#fl-dawn)" />
                <ellipse
                    cx="980"
                    cy="215"
                    rx="300"
                    ry="7"
                    fill="var(--hero-land-rim)"
                    opacity=".1"
                    filter="url(#fl-cloud)"
                />
                <use href="#hl-town" transform={MIRROR} />
            </svg>

            <svg {...BAND} className="hero-lamps">
                <g transform={MIRROR}>
                    <use
                        href="#hl-lamp-dot"
                        className="fl-lamp"
                        style={cssVars({ "--k": 0 })}
                        transform={`translate(${SHRINE_LIGHT.join(" ")})scale(1.1)`}
                    />
                    {DISTRICT_IDS.map((id, i) => (
                        <use key={id} href={`#${id}`} className="fl-lamp" style={cssVars({ "--k": i * 2 + 1 })} />
                    ))}
                </g>
            </svg>

            <div className="land-life is-mirrored">
                <TownLife id="fl" moon={385} />
            </div>
            {BOATS.map((boat, k) => (
                <Boat key={boat.x} id="fl" {...boat} k={k} />
            ))}
        </div>
    );
}
