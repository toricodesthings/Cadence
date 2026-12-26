import { Fragment, type ReactNode } from "react";

import { SPECIES, stand, type Flora } from "~/lib/flora";
import { cssVars } from "~/lib/geometry";
import { LAND_H as H, LAND_W as W, ridgeFill, slopeTones, type Moon, type Ridge } from "~/lib/terrain";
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
                <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <mask id={`${id}-depth`} maskUnits="userSpaceOnUse" x="0" {...water}>
                <rect {...water} fill={`url(#${id}-fresnel)`} />
                <path d={ripples([0, W], [y + 3, H], 44, y)} stroke="#000" strokeWidth="1.1" strokeOpacity=".45" />
            </mask>
            <g clipPath={`url(#${id}-water)`} mask={`url(#${id}-depth)`}>
                <g transform={mirror(y, squash)}>{children}</g>
            </g>
        </>
    );
}

export function ShoreContact({ id, d }: { id: string; d: string }) {
    return (
        <g
            fill="none"
            stroke="var(--color-twilight-void)"
            strokeOpacity=".3"
            strokeWidth="11"
            strokeLinecap="round"
            opacity=".6"
        >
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
    rim: blend("--hero-petal", 58, "--hero-land-mid"),
};

export function Nursery() {
    return SPECIES.map(({ id, shade, wood, puffs }) => (
        <g key={id} id={id}>
            <path d={shade} fill="var(--s)" />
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
