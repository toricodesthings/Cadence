import { grove, plant, scatter } from "~/lib/flora";
import { cssVars } from "~/lib/geometry";
import { folds, LAND_H as H, LAND_W as W, litEdges, ridge, ridgeFill } from "~/lib/terrain";

import { AirDefs, BAND, Contact, FOCAL, Grad, Mirror, Nursery, Pools, Relief, Shafts, Trees } from "./LandKit";
import { Massifs } from "./Massifs";
import { Boat, BOUNCE_LIGHTS, HORIZON, LAMP_LIGHTS, LampDefs, LightPatch, TownDefs, TownLife } from "./TownScene";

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
const MID_FOLDS = folds(MID.line, 90, 34, 1, 5, HORIZON);
const SHAFTS = [
    [8, 0.8, 0.4],
    [-4, 1.8, 0.6],
    [-13, 1, 0.5],
] as const;

export function LandLayers() {
    return (
        <div className="land-scene">
            <svg {...BAND}>
                <defs>
                    <Grad id="hl-far" top="var(--hero-land-far)" base="var(--hero-land-haze)" />
                    <Grad id="hl-mid" top="var(--hero-land-mid)" base="var(--hero-land-far)" />
                    <Grad id="hl-near" top="var(--hero-land-near)" base="var(--color-twilight-void)" />
                    <AirDefs />
                    <radialGradient id="hl-bloom" cx=".12" cy="-.02" r="1">
                        <stop offset="0" stopColor={FOCAL.through} />
                        <stop offset=".34" stopColor={FOCAL.lit} />
                        <stop offset="1" stopColor={FOCAL.leaf} />
                    </radialGradient>
                    <path id="hl-far-d" d={ridgeFill(FAR)} />
                    <path id="hl-mid-d" d={ridgeFill(MID)} />
                    <Nursery />
                    <TownDefs />
                </defs>

                <Massifs id="hl" />
            </svg>

            <div className="land-shafts">
                <svg {...BAND}>
                    <Shafts x={425} y={-600} turns={SHAFTS} />
                </svg>
            </div>

            <svg {...BAND}>
                <Pools land={[FAR]} lift={4} deep={26} />
                <ellipse cx="450" cy="128" rx="360" ry="54" fill="url(#hl-moonwash)" />

                <use id="hl-far-land" href="#hl-far-d" fill="url(#hl-far)" />
                <Relief id="hl-far-r" shape="hl-far-d" land={[FAR]} moon={1} />
                <path
                    d={litEdges(FAR.line, 1)}
                    fill="none"
                    stroke="var(--hero-land-rim)"
                    strokeWidth="1.2"
                    strokeLinecap="round"
                    opacity=".2"
                />
                <Trees id="hl-far-foot" flora={FAR_TREES} tone="far" moon={1} />
                <g id="hl-valley">
                    <use href="#hl-far-d" fill="url(#hl-far-fog)" />
                    <Pools land={[MID]} lift={8} deep={24} />
                </g>
                <ellipse cx="400" cy="184" rx="250" ry="22" fill="url(#hl-moonwash)" />

                <Contact id="hl-mid-ao" land={[MID]} />
                <use id="hl-mid-land" href="#hl-mid-d" fill="url(#hl-mid)" />
                <Relief id="hl-mid-r" shape="hl-mid-d" land={[MID]} moon={1} />
                <path d={MID_FOLDS} fill="var(--color-twilight-void)" opacity=".16" />
                <path
                    d={litEdges(MID.line, 1)}
                    fill="none"
                    stroke="var(--hero-land-rim)"
                    strokeWidth="1"
                    strokeLinecap="round"
                    opacity=".14"
                />
                <g id="hl-mid-trees">
                    <Trees id="hl-mid-foot" flora={MID_TREES} tone="mid" moon={1} />
                </g>
                <use href="#hl-mid-d" fill="url(#hl-mid-fog)" />

                <rect y={HORIZON} width={W} height={H - HORIZON + 2} fill="url(#hl-lake)" />
                <Mirror id="hl-lake-m" y={HORIZON} squash={0.5} strength={0.82}>
                    <rect width={W} height={HORIZON} fill="url(#hl-ghost)" opacity=".5" />
                    <use href="#hl-peaks" />
                    <use href="#hl-far-land" />
                    <use href="#hl-valley" />
                    <use href="#hl-mid-land" />
                    <use href="#hl-mid-trees" />
                </Mirror>
                <use href="#hl-town" />
            </svg>

            <div className="land-night">
                <span />
                <span />
                <span />
            </div>
            <span className="town-air" style={cssVars({ "--x": "31%", "--at": "380ms" })} />
            <span className="town-air" style={cssVars({ "--x": "73%", "--at": "520ms" })} />

            <svg {...BAND}>
                <defs>
                    <LampDefs />
                </defs>
            </svg>
            <div className="hero-lamps">
                {BOUNCE_LIGHTS.map((light, i) => (
                    <LightPatch key={light.id} light={light} className="hero-bounce" at={340 + i * 70} />
                ))}
                {LAMP_LIGHTS.map((light, i, all) => (
                    <LightPatch
                        key={light.id}
                        light={light}
                        className="hero-lamp"
                        at={220 + Math.round((((i * 7) % all.length) / all.length) * 760)}
                    />
                ))}
            </div>

            <div className="land-life hero-gleams">
                <TownLife id="hl" moon={424} />
            </div>
            <div className="land-life">
                <Boat id="hl" x={1118} y={243} s={0.8} k={0} />
            </div>
        </div>
    );
}
