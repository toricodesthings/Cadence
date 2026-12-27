import { starPath } from "@cadence/geometry";
import { STARS, TWINKLE_PAIRS } from "./stars";

export function StarField({ className = "" }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 1920 620" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <path d={starPath(STARS.filter((s) => !s.warm))} fill="#dfe8ff" opacity=".85" />
            <path d={starPath(STARS.filter((s) => s.warm))} fill="#ffe9c4" opacity=".85" />
            <defs>
                <radialGradient id="star-field-glow">
                    <stop offset="0" stopColor="#fff" stopOpacity=".45" />
                    <stop offset="1" stopColor="#fff" stopOpacity="0" />
                </radialGradient>
            </defs>
            {TWINKLE_PAIRS.map(({ a, b, dur }) => (
                <g key={dur}>
                    <circle cx={a[0]} cy={a[1]} r="7" fill="url(#star-field-glow)" />
                    <circle cx={b[0]} cy={b[1]} r="6" fill="url(#star-field-glow)" />
                    <circle cx={a[0]} cy={a[1]} r="1.4" fill="#dfe8ff" />
                    <circle cx={b[0]} cy={b[1]} r="1.2" fill="#ffe9c4" />
                </g>
            ))}
        </svg>
    );
}
