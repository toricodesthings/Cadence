import { cssVars } from "./loading-geometry";
import { RAIN_FLAT, RAIN_HITS } from "./rain-hits";

export function LoadingRain() {
    return (
        <div className="ls-layer ls-par ls-par-town ls-spring" style={cssVars({ "--flat": RAIN_FLAT })}>
            {RAIN_HITS.map(({ x, y, r, o, dur, delay }, i) => (
                <span
                    key={x}
                    className={i < 3 ? "ls-hit" : "ls-hit ls-rm-hide"}
                    style={cssVars({
                        "--x": x,
                        "--y": y,
                        "--r": r,
                        "--o": o,
                        "--dur": `${dur}s`,
                        "--delay": `${delay}s`,
                    })}
                >
                    <i />
                    <i />
                    <i />
                    <i />
                </span>
            ))}
        </div>
    );
}
