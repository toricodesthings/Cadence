import { EmberBud, EmberCore } from "~/components/hero/HeroBoughScene";
import { growBough, type Bough } from "~/lib/bough";
import { cssVars, n1 } from "~/lib/geometry";

import {
    CLOCK,
    CROSSING_H,
    crossing as crossingSpec,
    FEATURES,
    FOLIAGE,
    SEGMENTS,
    W,
    type FeatureName,
    type SegmentName,
} from "./boughSpecs";
import { Foliage } from "./Foliage";

const BUILT = Object.fromEntries(
    Object.entries(SEGMENTS).map(([name, spec]) => [name, growBough({ dur: CLOCK, ...spec, id: `js-${name}` })]),
) as Record<SegmentName, Bough>;

const CROSSINGS = Object.fromEntries(
    FEATURES.map((name, i) => [name, growBough({ dur: CLOCK, ...crossingSpec(i), id: `js-${name}-crossing` })]),
) as Record<FeatureName, Bough>;

const n3 = (v: number) => Math.round(v * 1000) / 1000;
const span = (from: number, to: number) => cssVars({ "--t0": n3(from / CLOCK), "--t1": n3(to / CLOCK) });
const WOOD_HEART = "color-mix(in srgb, var(--hero-wood-heart) 75%, var(--hero-wood))";
const HALO = [
    [38, 0.03],
    [25, 0.05],
    [15, 0.07],
] as const;

const CROWN_GLOW = [
    [0, "var(--ember-prev)"],
    [0.4, "var(--hero-ember)"],
    [0.7, "var(--hero-ember)"],
    [1, "transparent"],
] as const;

type Paint = {
    x: readonly [number, number];
    y: readonly [number, number];
    stops: readonly (readonly [number, string])[];
};
const even = (...colors: string[]) => colors.map((color, i) => [i / (colors.length - 1), color] as const);

type Paints = Record<"halo" | "grain" | "heart", Paint>;

function paintsFor(name: SegmentName, crossing: boolean): Paints {
    const h = SEGMENTS[name].h;
    const flat = (color: string): Paint => ({
        x: [0, 1],
        y: [0, 0],
        stops: even(color, color),
    });
    if (crossing) {
        const arrive = { x: [320, 0], y: [0, 0] } as const;
        return {
            halo: { ...arrive, stops: even("var(--hero-ember)", "transparent") },
            grain: {
                ...arrive,
                stops: even("var(--hero-wood-lit)", "var(--accent-primary)", "var(--color-twilight-text)"),
            },
            heart: {
                ...arrive,
                stops: even(
                    "color-mix(in srgb, var(--hero-wood-heart) 75%, var(--hero-wood-lit))",
                    "color-mix(in srgb, var(--accent-primary) 70%, white)",
                    "var(--color-twilight-text)",
                ),
            },
        };
    }
    const crown = name.startsWith("finale");
    const halo: Paint = {
        x: [0, 0],
        y: [0, crown ? 370 : n1(h * 0.3)],
        stops: crown ? CROWN_GLOW : even("var(--ember-prev)", "var(--hero-ember)"),
    };
    if (name !== "finale") {
        return {
            halo,
            grain: {
                x: [400, 600],
                y: [0, 0],
                stops: even("var(--hero-wood-lit)", "var(--hero-wood)"),
            },
            heart: flat(WOOD_HEART),
        };
    }
    return {
        halo,
        grain: {
            x: [0, 0],
            y: [0, 60],
            stops: even(
                "color-mix(in srgb, var(--hero-branch-lit) 50%, var(--hero-branch-wood))",
                "color-mix(in srgb, var(--hero-wood-lit) 50%, var(--hero-wood))",
            ),
        },
        heart: {
            x: [0, 0],
            y: [0, 60],
            stops: even("color-mix(in srgb, var(--hero-branch-heart) 75%, var(--hero-branch-wood))", WOOD_HEART),
        },
    };
}

export function SegmentDrawing({ name, crossing = false }: { name: SegmentName; crossing?: boolean }) {
    const { id, wood, heart, limbs, buds, flowers } = crossing ? CROSSINGS[name as FeatureName] : BUILT[name];
    const h = crossing ? CROSSING_H : SEGMENTS[name].h;
    const leaf = FOLIAGE[name];
    const phone = crossing || name === "finale-mobile";
    const [trunk] = limbs;

    return (
        <svg
            className="bough-seg"
            viewBox={`0 0 ${W} ${h}`}
            preserveAspectRatio={phone ? "xMinYMin meet" : "xMidYMin meet"}
            focusable="false"
        >
            <defs>
                {Object.entries(paintsFor(name, crossing)).map(([part, { x, y, stops }]) => (
                    <linearGradient
                        key={part}
                        id={`${id}-${part}`}
                        gradientUnits="userSpaceOnUse"
                        x1={x[0]}
                        y1={y[0]}
                        x2={x[1]}
                        y2={y[1]}
                    >
                        {stops.map(([offset, color], i) => (
                            <stop key={i} offset={offset} stopColor={color} />
                        ))}
                    </linearGradient>
                ))}
                <EmberBud id={`${id}-bud`} />
                <Foliage id={`${id}-ume`} kind={leaf} />
                <path id={`${id}-trunk`} d={trunk.spine} pathLength={1} />
                <mask id={`${id}-grown`}>
                    <g fill="none" stroke="#fff" strokeLinecap="round">
                        {limbs.map((limb) => (
                            <path
                                key={limb.spine}
                                className="seg-grow"
                                d={limb.spine}
                                pathLength={1}
                                strokeWidth={n1(limb.w * 1.3 + 2)}
                                style={span(limb.start, limb.start + limb.dur)}
                            />
                        ))}
                    </g>
                </mask>
            </defs>

            <g fill="none" stroke={`url(#${id}-halo)`}>
                {HALO.map(([width, opacity]) => (
                    <use
                        key={width}
                        href={`#${id}-trunk`}
                        className="seg-grow"
                        strokeWidth={width}
                        opacity={opacity}
                        style={span(0, trunk.dur)}
                    />
                ))}
            </g>

            <g mask={`url(#${id}-grown)`}>
                <path d={wood} fill={`url(#${id}-grain)`} />
                <path d={heart} fill={`url(#${id}-heart)`} />
            </g>

            {buds.map((bud) => (
                <g key={`${bud.x},${bud.y}`} className="seg-bud" style={span(bud.at, bud.at + 260)}>
                    <use href={`#${id}-bud`} x={bud.x} y={bud.y} />
                </g>
            ))}

            {flowers.map((f, k) => (
                <g
                    key={`${f.x},${f.y}`}
                    transform={`translate(${f.x} ${f.y}) rotate(${leaf === "wisteria" ? n1(f.rot / 4 - 9) : f.rot})`}
                >
                    <g className="seg-flower" style={span(f.at, f.at + 300)}>
                        <use
                            href={`#${id}-ume${leaf === "maple" && k % 3 === 1 ? "-b" : ""}`}
                            x={n1(-f.size * 0.8)}
                            y={n1(-f.size * 0.8)}
                            width={n1(f.size * 1.6)}
                            height={n1(f.size * 1.6)}
                        />
                    </g>
                </g>
            ))}

            {!phone && (
                <g
                    className="seg-ember"
                    fill="var(--hero-ember)"
                    style={{ ...span(0, trunk.dur), offsetPath: `path("${trunk.spine}")` }}
                >
                    <EmberCore />
                </g>
            )}
        </svg>
    );
}
