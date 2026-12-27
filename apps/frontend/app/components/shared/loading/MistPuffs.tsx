export type Puffs = readonly (readonly [cx: number, cy: number, rx: number, ry: number])[];

export function MistPuffs({ puffs, fill, opacity }: { puffs: Puffs; fill: string; opacity?: string }) {
    return (
        <g fill={fill} fillOpacity={opacity}>
            {puffs.map(([cx, cy, rx, ry]) => (
                <ellipse key={cx} cx={cx} cy={cy} rx={rx} ry={ry} />
            ))}
        </g>
    );
}
