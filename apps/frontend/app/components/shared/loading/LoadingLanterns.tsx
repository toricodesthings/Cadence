import { cssVars } from "./loading-geometry";

interface LanternConfig {
    x: number;
    xp?: number;
    scale: number;
    opacity: number;
    blur?: "far" | "mid";
    color: "amber" | "honey" | "vermilion";
    duration: number;
    phase: number;
    pose: number;
    optional?: boolean;
    sway?: number;
    flicker?: number;
}

const FAR: readonly LanternConfig[] = [
    {
        x: 6,
        scale: 0.3,
        opacity: 0.35,
        blur: "far",
        color: "honey",
        duration: 43,
        phase: 0.18,
        pose: 330,
        optional: true,
    },
    {
        x: 78,
        scale: 0.35,
        opacity: 0.4,
        blur: "far",
        color: "amber",
        duration: 47,
        phase: 0.64,
        pose: 420,
        optional: true,
    },
    { x: 88, xp: 32, scale: 0.5, opacity: 0.55, blur: "mid", color: "vermilion", duration: 37, phase: 0.4, pose: 520 },
    { x: 33, xp: 35, scale: 0.55, opacity: 0.6, blur: "mid", color: "amber", duration: 41, phase: 0.86, pose: 380 },
    { x: 92, xp: 33.5, scale: 0.75, opacity: 0.75, color: "honey", duration: 36, phase: 0.52, pose: 590 },
    { x: 28, scale: 0.8, opacity: 0.8, color: "vermilion", duration: 33, phase: 0.08, pose: 450 },
];

const NEAR: readonly LanternConfig[] = [
    {
        x: 17,
        xp: 32.5,
        scale: 1.15,
        opacity: 1,
        color: "amber",
        duration: 23,
        phase: 0.36,
        pose: 800,
        sway: 6.1,
        flicker: 3.7,
    },
    {
        x: 77,
        xp: 35.5,
        scale: 1.35,
        opacity: 1,
        color: "vermilion",
        duration: 19,
        phase: 0.7,
        pose: 238,
        sway: 5.3,
        flicker: 4.3,
    },
    { x: 91, scale: 0.95, opacity: 1, color: "honey", duration: 21, phase: 0.08, pose: 520, sway: 5.7, flicker: 3.9 },
];

function driftX(near: boolean, scale: number) {
    if (near) return 90;
    return scale > 0.6 ? 50 : 30;
}

export function LoadingLanterns({ plane }: { plane: "far" | "near" }) {
    const near = plane === "near";
    return (
        <div
            className={`ls-lanterns ls-par ${near ? "ls-par-near" : "ls-par-far"}`}
            style={cssVars(near ? { "--y0": 900, "--s0": 0.4 } : { "--y0": 760, "--s0": 1 })}
        >
            {(near ? NEAR : FAR).map((l) => {
                const classes = ["ls-lan", l.optional && "ls-lan-opt", l.xp === undefined && "ls-p-hide"]
                    .filter(Boolean)
                    .join(" ");
                return (
                    <div
                        key={l.x}
                        className={classes}
                        style={cssVars({
                            "--x": `${l.x}%`,
                            ...(l.xp !== undefined ? { "--xp": `${l.xp}%` } : {}),
                            "--dx": driftX(near, l.scale),
                            "--dur": `${l.duration}s`,
                            "--delay": `${(-l.phase * l.duration).toFixed(2)}s`,
                            "--pose": l.pose,
                        })}
                    >
                        <div className="ls-lan-depth" style={cssVars({ "--s": l.scale, "--o": l.opacity })}>
                            {near && <div className="ls-lan-glow" style={cssVars({ "--fl": `${l.flicker}s` })} />}
                            <svg
                                className={near ? "ls-lan-sway" : undefined}
                                viewBox="-60 -60 120 150"
                                style={near ? cssVars({ "--swd": `${l.sway}s` }) : undefined}
                            >
                                {!near && <use href="#lan-glow" />}
                                <use href={`#lan-${l.color}`} filter={l.blur ? `url(#ls-blur-${l.blur})` : undefined} />
                            </svg>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
