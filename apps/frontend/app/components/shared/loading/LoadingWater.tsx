import { MistPuffs, type Puffs } from "./MistPuffs";
import { LoadingRain } from "./LoadingRain";
import { cssVars, lightColumn, mirror, placed } from "./loading-geometry";

const BARS = [41, 47].map(
    (seed) =>
        lightColumn({ x: 0, y: 0, reach: 22, width: 3, seed }) +
        lightColumn({ x: 0, y: 0, reach: 30, width: 9, seed: seed + 1 }),
);
const GLADE = lightColumn({ x: 0, y: 0, reach: 30, width: 20, seed: 43 });

type Light = readonly [x: number, y: number, spread: number, glow: number];
const LAMPS: readonly Light[] = [
    [118, 1044, 2, 0.5],
    [403, 1026, 2, 0.6],
    [470, 1026, 3, 1],
    [540, 988, 1.8, 0.6],
    [578, 988, 2, 0.75],
    [616, 988, 1.8, 0.6],
    [868, 992, 2.6, 0.95],
    [1072, 992, 2.6, 0.95],
    [1428, 998, 2, 0.7],
    [1508, 998, 2.2, 0.75],
    [1548, 998, 1.8, 0.6],
    [1641, 998, 1.8, 0.5],
    [1727, 990, 1.8, 0.5],
];
const EMBERS: readonly Light[] = [
    [186, 1044, 2.2, 0.8],
    [335, 1030, 1.8, 0.7],
    [1380, 996, 2.2, 0.9],
    [1620, 996, 2.2, 0.8],
];
const Lights = ({ of }: { of: readonly Light[] }) =>
    of.map(([x, y, spread, glow], i) => (
        <use key={x} href={`#ls-bars-${i % 2}`} transform={`matrix(${spread} 0 0 3 ${x} ${y})`} opacity={glow} />
    ));

const FLOATING = [
    [660, 1012, 30, 0.55],
    [880, 1040, -70, 0.6],
    [1250, 1022, 110, 0.5],
] as const;

const VALLEY_PUFFS: Puffs = [
    [240, 44, 380, 26],
    [900, 46, 420, 24],
    [1560, 44, 400, 26],
];

export function LoadingWater() {
    return (
        <>
            <div className="ls-mist ls-mist-valley">
                <div className="ls-band" style={cssVars({ "--dur": "384s", "--delay": "-120s" })}>
                    <svg viewBox="0 0 3840 90" preserveAspectRatio="none">
                        <g id="ls-mist-valley-tile">
                            <rect width="1920" height="90" fill="url(#ls-mist-v-valley)" opacity=".22" />
                            <MistPuffs puffs={VALLEY_PUFFS} fill="url(#ls-mist-puff-valley)" opacity=".18" />
                        </g>
                        <use href="#ls-mist-valley-tile" x="-1920" />
                        <use href="#ls-mist-valley-tile" x="1920" />
                        <use href="#ls-mist-valley-tile" x="3840" />
                    </svg>
                </div>
            </div>

            <div className="ls-reflect ls-par-town">
                <svg viewBox="-8 975 1936 105" preserveAspectRatio="none">
                    <g mask="url(#ls-water-mask)">
                        <ellipse cx="1010" cy="990" rx="440" ry="46" fill="url(#ls-ember)" />
                        <g mask="url(#ls-reflect-mask)">
                            <g opacity=".85">
                                <g transform="matrix(1 0 0 -.4 0 1355)" opacity=".5">
                                    <use href="#ls-mid-town" />
                                </g>
                                <use href="#ls-hero-town" transform={mirror(985, 0.6)} />
                            </g>
                        </g>
                        <use href="#ls-sheen-0" stroke="var(--ls-ripple)" strokeWidth="1.2" opacity=".6" />
                        <use href="#ls-sheen-1" stroke="var(--loading-water-deep)" strokeWidth="1.6" opacity=".25" />
                        <g className="ls-key ls-key-move">
                            <ellipse cx="560" cy="1030" rx="60" ry="52" fill="url(#ls-key-halo)" />
                            <path
                                d={GLADE}
                                transform="translate(560 988) scale(1.4 3)"
                                stroke="url(#ls-glade)"
                                strokeWidth=".6"
                            />
                        </g>
                        <g className="ls-warm" strokeWidth=".6">
                            <defs>
                                {BARS.map((d, i) => (
                                    <g key={d} id={`ls-bars-${i}`}>
                                        <ellipse cy="9" rx="11" ry="22" fill="url(#ls-spill)" stroke="none" />
                                        <path d={d} />
                                    </g>
                                ))}
                            </defs>
                            <g stroke="url(#ls-lamp-bars)">
                                <Lights of={LAMPS} />
                            </g>
                            <g stroke="url(#ls-ember-bars)">
                                <Lights of={EMBERS} />
                            </g>
                        </g>
                    </g>
                    <g className="ls-autumn" fill="var(--ls-leaf-2)" opacity=".8">
                        {FLOATING.map(([x, y, turn, scale]) => (
                            <use key={x} href="#ls-maple" transform={placed(x, y, scale, turn)} />
                        ))}
                    </g>
                </svg>
            </div>
            <LoadingRain />
        </>
    );
}
