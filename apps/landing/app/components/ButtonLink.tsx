import type { ComponentProps } from "react";

import { cssVars } from "~/lib/geometry";

const VARIANTS = {
    primary: "button-lantern",
    ghost: "button-ghost",
    quiet: "button-quiet",
} as const;

const SIZES = {
    md: "button-md",
    lg: "button-lg",
} as const;

const STARS: readonly (readonly [number, number, number, number])[] = [
    [9, 6, 13, 0],
    [93, 24, 10, 520],
    [62, 98, 11, 1040],
];

const EMBERS: readonly (readonly [number, number, number])[] = [
    [18, -6, 0],
    [41, 4, 380],
    [64, -3, 760],
    [85, 7, 1140],
];

type ButtonLinkProps = ComponentProps<"a"> & {
    variant?: keyof typeof VARIANTS;
    size?: keyof typeof SIZES;
    gems?: boolean;
};

export function ButtonLink({
    variant = "primary",
    size = "md",
    gems = variant !== "quiet",
    className,
    children,
    ...props
}: ButtonLinkProps) {
    return (
        <a {...props} className={["button", SIZES[size], VARIANTS[variant], className].filter(Boolean).join(" ")}>
            {variant !== "quiet" && (
                <>
                    <span className="button-glow" aria-hidden="true" />
                    <span className="button-rim" aria-hidden="true" />
                    {gems && (
                        <>
                            <span className="button-gem button-gem-l" aria-hidden="true" />
                            <span className="button-gem button-gem-r" aria-hidden="true" />
                        </>
                    )}
                    <span className="button-aura" aria-hidden="true" />
                    <span className="button-stars" aria-hidden="true">
                        {STARS.map(([x, y, size, delay]) => (
                            <span
                                key={x}
                                style={cssVars({
                                    "--x": `${x}%`,
                                    "--y": `${y}%`,
                                    "--size": `${size}px`,
                                    "--d": `${delay}ms`,
                                })}
                            />
                        ))}
                    </span>
                </>
            )}
            {variant === "primary" && (
                <span className="button-embers" aria-hidden="true">
                    {EMBERS.map(([x, dx, delay]) => (
                        <span key={x} style={cssVars({ "--x": `${x}%`, "--dx": `${dx}px`, "--d": `${delay}ms` })} />
                    ))}
                </span>
            )}
            <span className="button-label">{children}</span>
        </a>
    );
}
