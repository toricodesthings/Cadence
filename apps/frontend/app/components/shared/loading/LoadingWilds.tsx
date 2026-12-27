import { ground, n1, smoothThrough, yAt, type Pt } from "./loading-geometry";
import { MistPuffs, type Puffs } from "./MistPuffs";

const HILL_KEYS: readonly Pt[] = [
    [0, 836],
    [420, 838],
    [560, 822],
    [680, 806],
    [790, 822],
    [900, 846],
    [1010, 848],
    [1100, 826],
    [1180, 796],
    [1250, 802],
    [1340, 830],
    [1500, 836],
    [1920, 838],
];
const HILLS = smoothThrough(HILL_KEYS, 8);

type Grove = readonly [x: number, y: number, scale: number];
const onHill = (x: number, drop: number, scale: number): Grove => [x, n1(yAt(HILLS, x) + drop), scale];

const CREST_GROVES: readonly Grove[] = [
    onHill(664, 5, 0.3),
    onHill(742, 5, 0.24),
    onHill(852, 4, 0.2),
    onHill(1082, 4, 0.2),
    onHill(1286, 5, 0.27),
    onHill(1392, 5, 0.3),
];
const SLOPE_GROVES: readonly Grove[] = [
    onHill(704, 34, 0.36),
    onHill(806, 32, 0.3),
    onHill(930, 18, 0.24),
    onHill(1004, 24, 0.27),
    onHill(1132, 34, 0.32),
    onHill(1222, 44, 0.38),
    onHill(1330, 30, 0.36),
];
const LONE_TREE: Grove = onHill(1184, -2, 0.42);

const ROCKS: readonly Grove[] = [
    [1148, 822, 0.7],
    [888, 868, 0.7],
    [1040, 862, 0.55],
    [1270, 846, 0.9],
];
const BANK_ROCKS: readonly Grove[] = [
    [1162, 912, 0.8],
    [1134, 938, 0.7],
    [900, 926, 0.9],
];
const PUFFS: Puffs = [
    [760, 868, 230, 16],
    [1060, 872, 260, 14],
    [1330, 862, 220, 16],
];

const place = ([x, y, scale]: Grove, i: number) => `translate(${x} ${y}) scale(${i % 2 ? -scale : scale} ${scale})`;
const Scatter = ({ href, spots }: { href: string; spots: readonly Grove[] }) =>
    spots.map((spot, i) => <use key={spot[0]} href={href} transform={place(spot, i)} />);

export const TownRim = ({ x, crown, y }: { x: number; crown: string; y?: string }) => (
    <use className="ls-warm" href={`${crown}-shape`} y={y} fill={`url(#ls-rim-${x < 960 ? "l" : "r"})`} />
);

export const BankRocks = () => <Scatter href="#ls-rock" spots={BANK_ROCKS} />;

export function LoadingWilds() {
    return (
        <>
            <defs>
                <path id="ls-hills" d={ground(HILL_KEYS)} />
                <g id="ls-grove">
                    <use href="#ls-crown-b" transform="translate(-74 -4) scale(.72)" />
                    <use href="#ls-crown-a" transform="translate(82 2) scale(.62)" />
                    <use href="#ls-trunk" />
                    <use href="#ls-crown-a" y="-14" />
                </g>
                <g id="ls-rock">
                    <path
                        d="M-24,3Q-25,-7 -15,-11Q-7,-16 2,-11Q8,-9 9,-4Q17,-7 22,-1L23,3Z"
                        fill="color-mix(in srgb, var(--ls-stone) 45%, var(--ls-wood-rim))"
                    />
                    <path
                        d="M-23,-2Q-22,-8 -15,-11Q-7,-16 2,-11Q-8,-9 -11,-3ZM9,-4Q17,-7 22,-1Q15,-3 10,-1Z"
                        fill="var(--loading-rim)"
                        opacity=".2"
                    />
                    <path
                        className="ls-winter"
                        d="M-24,-3Q-23,-9 -15,-12Q-7,-17 2,-12Q8,-10 9,-5Q17,-8 22,-2Q14,-4 8,-2Q0,-7 -8,-5Q-16,-6 -24,-3Z"
                        fill="var(--ls-snow)"
                        opacity=".9"
                    />
                </g>
            </defs>
            <g className="ls-crowns" opacity=".6">
                <Scatter href="#ls-grove" spots={CREST_GROVES} />
            </g>
            <use href="#ls-hills" fill="url(#ls-hill)" />
            <use href="#ls-hills" fill="url(#ls-turf)" />
            <g opacity=".75">
                <Scatter href="#ls-rock" spots={ROCKS} />
            </g>
            <g className="ls-crowns" opacity=".8">
                <g transform={place(LONE_TREE, 0)}>
                    <use href="#ls-trunk" />
                    <use href="#ls-crown-b" y="-20" />
                </g>
                <Scatter href="#ls-grove" spots={SLOPE_GROVES} />
                {[SLOPE_GROVES[0], SLOPE_GROVES[6]].map((grove) => (
                    <g key={grove[0]} transform={place(grove, 0)}>
                        <TownRim x={grove[0]} crown="#ls-crown-a" y="-14" />
                    </g>
                ))}
            </g>
            <MistPuffs puffs={PUFFS} fill="url(#ls-mist-puff-valley)" opacity=".22" />
        </>
    );
}
