import { Fragment, type ReactNode } from "react";

import { SPECIES, stand, type Flora } from "~/lib/flora";
import { cssVars } from "~/lib/geometry";
import { basins, LAND_H as H, LAND_W as W, slopeTones, type Moon, type Ridge } from "~/lib/terrain";
import { mirror, ripples } from "~/lib/water";

export const BAND = {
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

export function HeightFog({
    id,
    tone,
    from,
    to,
    density,
}: {
    id: string;
    tone: string;
    from: number;
    to: number;
    density: number;
}) {
    return (
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1={from} x2="0" y2={to}>
            <stop offset="0" stopColor={tone} stopOpacity="0" />
            <stop offset=".32" stopColor={tone} stopOpacity={density * 0.36} />
            <stop offset=".62" stopColor={tone} stopOpacity={density} />
            <stop offset="1" stopColor={tone} stopOpacity="0" />
        </linearGradient>
    );
}

export function Glow({
    id,
    tiers,
}: {
    id: string;
    tiers: readonly (readonly [at: number, color: string, o: number])[];
}) {
    return (
        <radialGradient id={id}>
            {tiers.map(([at, color, o]) => (
                <stop key={at} offset={at} stopColor={color} stopOpacity={o} />
            ))}
            <stop offset="1" stopColor={tiers[tiers.length - 1][1]} stopOpacity="0" />
        </radialGradient>
    );
}

export function AirDefs() {
    return (
        <>
            <HeightFog id="hl-far-fog" tone="var(--hero-land-haze)" from={118} to={206} density={0.62} />
            <HeightFog id="hl-mid-fog" tone="var(--hero-land-water)" from={170} to={240} density={0.34} />
            <Glow
                id="hl-pool"
                tiers={[
                    [0, "var(--hero-land-haze)", 0.54],
                    [0.35, "var(--hero-land-haze)", 0.32],
                    [0.68, "var(--hero-land-haze)", 0.1],
                ]}
            />
            <Glow
                id="hl-moonwash"
                tiers={[
                    [0, "var(--hero-moon-halo)", 0.2],
                    [0.4, "var(--hero-moon-halo)", 0.09],
                ]}
            />
            <ellipse id="hl-shaft" cy="690" rx="34" ry="180" fill="url(#hl-moonwash)" />
        </>
    );
}

export function Shafts({
    x,
    y,
    turns,
}: {
    x: number;
    y: number;
    turns: readonly (readonly [deg: number, wide: number, o: number])[];
}) {
    return (
        <>
            {turns.map(([deg, wide, o]) => (
                <use
                    key={deg}
                    href="#hl-shaft"
                    opacity={o}
                    transform={`translate(${x} ${y})rotate(${deg})scale(${wide} 1)`}
                />
            ))}
        </>
    );
}

export function Pools({ land, lift, deep }: { land: readonly Ridge[]; lift: number; deep: number }) {
    return (
        <>
            {land.flatMap(basins).map(({ x, y, rx }) => (
                <ellipse key={x} cx={x} cy={y - lift} rx={rx} ry={deep} fill="url(#hl-pool)" />
            ))}
        </>
    );
}

export function Relief({
    id,
    land,
    moon,
    shape,
    depth = 1,
}: {
    id: string;
    shape: string;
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
            <use href={`#${shape}`} fill={`url(#${id})`} />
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

export function Mirror({
    id,
    y,
    squash,
    strength,
    children,
}: {
    id: string;
    y: number;
    squash: number;
    strength: number;
    children: ReactNode;
}) {
    const water = { y, width: W, height: H + 2 - y };
    return (
        <>
            <clipPath id={`${id}-water`}>
                <rect {...water} />
            </clipPath>
            <linearGradient id={`${id}-fresnel`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#fff" stopOpacity={strength} />
                <stop offset=".5" stopColor="#fff" stopOpacity={strength * 0.68} />
                <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <mask id={`${id}-depth`} maskUnits="userSpaceOnUse" x="0" {...water}>
                <rect {...water} fill={`url(#${id}-fresnel)`} />
                <path d={ripples([0, W], [y + 3, H], 44, y)} stroke="#000" strokeWidth=".9" strokeOpacity=".32" />
            </mask>
            <g clipPath={`url(#${id}-water)`} mask={`url(#${id}-depth)`}>
                <g transform={mirror(y, squash)}>{children}</g>
            </g>
        </>
    );
}

export function ShoreContact({ id, d }: { id: string; d: string }) {
    return (
        <g fill="none" stroke="var(--color-twilight-void)" strokeOpacity=".3" strokeWidth="11" opacity=".6">
            <path id={id} d={d} />
            {[7, 3].map((width) => (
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

type Tone = "far" | "mid" | "terrace" | "near";

export const blend = (a: string, share: number, b: string) => `color-mix(in srgb, var(${a}) ${share}%, var(${b}))`;

const TONES: Record<Tone, { shade: string; leaf: string; rim: string; foot: number }> = {
    far: {
        shade: blend("--hero-land-far", 75, "--hero-land-mid"),
        leaf: blend("--hero-land-far", 70, "--hero-land-distant"),
        rim: blend("--hero-land-rim", 26, "--hero-land-distant"),
        foot: 0.3,
    },
    mid: {
        shade: blend("--hero-land-mid", 45, "--hero-land-near"),
        leaf: blend("--hero-land-mid", 62, "--hero-land-distant"),
        rim: blend("--hero-land-rim", 36, "--hero-land-distant"),
        foot: 0.5,
    },
    terrace: {
        shade: blend("--hero-land-near", 80, "--color-twilight-void"),
        leaf: blend("--hero-land-mid", 82, "--hero-land-distant"),
        rim: blend("--hero-land-rim", 44, "--hero-land-mid"),
        foot: 0.8,
    },
    near: {
        shade: "var(--color-twilight-void)",
        leaf: blend("--hero-land-near", 40, "--hero-land-mid"),
        rim: blend("--hero-land-rim", 40, "--hero-land-mid"),
        foot: 1,
    },
};
export const FOCAL = {
    lit: blend("--hero-land-mid", 66, "--hero-petal-shade"),
    leaf: blend("--hero-land-mid", 88, "--hero-petal-shade"),
    wood: blend("--hero-land-mid", 64, "--hero-land-haze"),
    rim: blend("--hero-petal", 70, "--hero-land-mid"),
    through: `color-mix(in srgb, ${blend("--hero-petal", 60, "--hero-moon-halo")} 34%, var(--hero-petal-shade))`,
};

export function Nursery() {
    return SPECIES.map(({ id, shade, wood, puffs }) => (
        <g key={id} id={id}>
            <path id={`${id}-s`} d={shade} fill="var(--s)" />
            {wood && <path d={wood} fill={FOCAL.wood} />}
            {puffs.map(({ leaf, rim }) => (
                <Fragment key={leaf}>
                    <path d={leaf} fill={wood ? "url(#hl-bloom)" : "var(--l)"} />
                    <path d={rim} fill={wood ? FOCAL.rim : "var(--r)"} />
                </Fragment>
            ))}
        </g>
    ));
}

export function Ground({ d }: { d: string }) {
    return (
        <g fill="none" stroke="var(--color-twilight-void)" strokeLinecap="round" opacity=".16">
            {[7, 3].map((width) => (
                <path key={width} d={d} strokeWidth={width} />
            ))}
        </g>
    );
}

export function Trees({
    id,
    flora,
    tone,
    moon,
    ground,
}: {
    id: string;
    flora: Flora;
    tone: Tone;
    moon: Moon;
    ground?: string;
}) {
    const { shade, leaf, rim, foot } = TONES[tone];
    return (
        <>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                <stop offset=".4" stopColor={shade} stopOpacity={foot} />
                <stop offset="1" stopColor={shade} stopOpacity="0" />
            </linearGradient>
            {flora.feet.map((d) => (
                <path key={d} d={d} fill={`url(#${id})`} clipPath={ground && `url(#${ground})`} />
            ))}
            <g
                transform={moon === -1 ? "scale(-1 1)" : undefined}
                style={cssVars({ "--s": shade, "--l": leaf, "--r": rim })}
            >
                {flora.trees.map((tree) => (
                    <use key={tree.x} href={`#${tree.id}`} transform={stand(tree, moon)} />
                ))}
            </g>
        </>
    );
}
