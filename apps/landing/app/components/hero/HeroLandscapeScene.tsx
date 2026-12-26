import { grove, plant, scatter } from "~/lib/flora";
import { cssVars } from "~/lib/geometry";
import { folds, LAND_H as H, LAND_W as W, litEdges, ridge, ridgeFill } from "~/lib/terrain";

import { BAND, FOCAL, Grad, Mist, Nursery, Relief, Contact, Trees } from "./LandKit";
import { Massifs, SHRINE_LIGHT } from "./Massifs";
import { Boat, DISTRICT_IDS, LampDefs, TownDefs, TownLife } from "./TownScene";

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
const FAR_TREES = plant(
    grove(FAR.line, 250, 14, 200, 10, { seed: 43 }),
    grove(FAR.line, 1170, 12, 170, 9, { seed: 47 }),
    grove(FAR.line, 1560, 16, 230, 11, { seed: 53 }),
    scatter(FAR.line, 560, 860, 9, 7, { seed: 59 }),
);
const MID_TREES = plant(
    grove(MID.line, 150, 20, 210, 18, { seed: 7 }),
    grove(MID.line, 640, 12, 130, 15, { seed: 13 }),
    grove(MID.line, 1430, 22, 230, 19, { seed: 17 }),
    grove(MID.line, 1800, 16, 170, 16, { seed: 19 }),
    scatter(MID.line, 300, 480, 5, 12, { seed: 61 }),
    scatter(MID.line, 1020, 1280, 7, 12, { seed: 67 }),
);
const WATER = 212;
const MID_FOLDS = folds(MID.line, 90, 34, 1, 5, WATER);
const GLITTER = "M862 216.5H916M884 219.5H944M850 222.5H888M905 225.5H932";
const RIPPLES = "M800 232H880M1010 238H1100M846 252H920M1030 262H1130M800 284H900M1000 290H1090";
const MOONPATH = "M398 272H438M406 277H430M392 282H446M402 288H434M394 294H450";

export function LandLayers() {
    return (
        <div className="land-scene">
            <svg {...BAND}>
                <defs>
                    <Grad id="hl-far" top="var(--hero-land-far)" base="var(--hero-land-haze)" />
                    <Grad id="hl-mid" top="var(--hero-land-mid)" base="var(--hero-land-far)" />
                    <Grad id="hl-near" top="var(--hero-land-near)" base="var(--color-twilight-void)" />
                    <Mist id="hl-mist" color="var(--hero-land-haze)" />
                    <radialGradient id="hl-moonwash">
                        <stop offset="0" stopColor="var(--hero-moon-halo)" stopOpacity=".16" />
                        <stop offset="1" stopColor="var(--hero-moon-halo)" stopOpacity="0" />
                    </radialGradient>
                    <Grad id="hl-bloom" top={FOCAL.lit} base={FOCAL.leaf} />
                    <Nursery />
                    <TownDefs />
                </defs>

                <Massifs id="hl" rim="hero-land-rim" />
                <ellipse cx="430" cy="128" rx="330" ry="58" fill="url(#hl-moonwash)" />

                <path d={ridgeFill(FAR)} fill="url(#hl-far)" />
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
                <Trees id="hl-far-foot" flora={FAR_TREES} tone="far" moon={1} />
                <rect y="124" width={W} height="80" fill="url(#hl-mist)" />

                <Contact id="hl-mid-ao" land={[MID]} />
                <path d={ridgeFill(MID)} fill="url(#hl-mid)" />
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
                <Trees id="hl-mid-foot" flora={MID_TREES} tone="mid" moon={1} />
                <rect y="176" width={W} height="60" fill="url(#hl-mist)" opacity=".5" />

                <rect y={WATER} width={W} height={H - WATER + 2} fill="url(#hl-lake)" />
                <path
                    className="hero-land-rim"
                    d={GLITTER + MOONPATH}
                    stroke="var(--hero-moon)"
                    strokeWidth="1"
                    strokeLinecap="round"
                    opacity=".4"
                />
                <path
                    className="hero-land-rim"
                    d={RIPPLES}
                    stroke="var(--hero-land-rim)"
                    strokeWidth=".8"
                    strokeLinecap="round"
                    opacity=".16"
                />
                <use href="#hl-town" />
            </svg>

            <svg {...BAND} className="hero-lamps">
                <defs>
                    <LampDefs />
                </defs>
                <use
                    href="#hl-lamp-dot"
                    className="hero-lamp"
                    style={cssVars({ "--at": "1560ms" })}
                    transform={`translate(${SHRINE_LIGHT.join(" ")})scale(1.1)`}
                />
                {DISTRICT_IDS.map((id, i) => (
                    <use
                        key={id}
                        href={`#${id}`}
                        className="hero-lamp"
                        style={cssVars({ "--at": `${1680 + i * 90}ms` })}
                    />
                ))}
            </svg>

            <div className="land-life hero-land-glow">
                <TownLife />
                <Boat x={1118} y={243} s={0.8} k={0} />
            </div>
        </div>
    );
}
