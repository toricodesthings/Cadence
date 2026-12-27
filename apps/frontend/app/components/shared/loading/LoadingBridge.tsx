import { n1, pt, type Pt } from "./loading-geometry";

const [LEFT, RIGHT, FOOT, RISE] = [868, 1072, 957, 27];
const SPAN = RIGHT - LEFT;
const RAIL = 19;

const deckY = (x: number) => FOOT - RISE * (1 - ((2 * (x - LEFT)) / SPAN - 1) ** 2);
const arc = (lift: number) =>
    `M${pt(LEFT, FOOT - lift)}Q${pt(LEFT + SPAN / 2, FOOT - lift - 2 * RISE)} ${pt(RIGHT, FOOT - lift)}`;
const band = (top: number, bottom: number) =>
    `${arc(top)}V${FOOT - bottom}Q${pt(LEFT + SPAN / 2, FOOT - bottom - 2 * RISE)} ${pt(LEFT, FOOT - bottom)}Z`;
const along = (count: number, inset = 0) =>
    Array.from({ length: count }, (_, i) => LEFT + inset + ((SPAN - 2 * inset) * i) / (count - 1));

const POSTS = along(9)
    .map((x) => `M${n1(x)},${n1(deckY(x) + 2)}v${-RAIL - 3}`)
    .join("");
const PLANKS = along(35, 3)
    .map((x) => `M${n1(x)},${n1(deckY(x) - 2.5)}v3`)
    .join("");
const PILES = [918, 970, 1022].map((x) => `M${x - 2.5},${n1(deckY(x) + 6)}h5V984h-5Z`).join("");
const LAMPS: readonly Pt[] = [
    [LEFT, FOOT],
    [RIGHT, FOOT],
];

export function LoadingBridge() {
    return (
        <g>
            <g transform="translate(5 -6)" fill="none" stroke="var(--loading-building-back-top)" opacity=".75">
                <path d={POSTS} strokeWidth="2" />
                <path d={arc(RAIL)} strokeWidth="2.4" />
            </g>
            <path d={PILES} fill="var(--loading-building-back-top)" />
            <path d={band(4, -7)} fill="var(--loading-building-back-base)" />
            <path d={band(0, -7)} fill="var(--loading-building-back-top)" opacity=".55" />
            <path d={PLANKS} stroke="var(--loading-building-front-top)" strokeWidth=".9" opacity=".7" />
            <g fill="none" stroke="var(--loading-building-back-base)">
                <path d={POSTS} strokeWidth="3" />
                <path d={arc(RAIL / 2)} strokeWidth="1.8" />
                <path d={arc(RAIL)} strokeWidth="3.4" />
            </g>
            <path d={arc(RAIL + 1.6) + arc(4)} fill="none" stroke="var(--loading-rim)" opacity=".35" />
            <path
                className="ls-winter"
                d={arc(RAIL + 2)}
                fill="none"
                stroke="var(--ls-snow)"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeDasharray="22 9 38 14 12 7"
                opacity=".3"
            />
            {LAMPS.map(([x, y]) => (
                <g key={x} transform={`translate(${x} ${y})`}>
                    <circle cy="-36" r="42" fill="url(#ls-bulb-glow)" />
                    <path d="M-2.5,3V-29H2.5V3Z" fill="var(--loading-building-back-base)" />
                    <rect x="-5.5" y="-42" width="11" height="13" rx="1.5" fill="url(#lan-body-honey)" />
                    <path d="M-8,-42.5H8M-6.5,-29H6.5" stroke="var(--loading-building-front-top)" strokeWidth="2" />
                </g>
            ))}
        </g>
    );
}
