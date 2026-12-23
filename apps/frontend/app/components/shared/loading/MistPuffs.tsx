export function MistPuffs({
    puffs,
    fill,
    opacity,
}: {
    puffs: readonly (readonly number[])[];
    fill: string;
    opacity: string;
}) {
    return puffs.map(([cx, cy, rx, ry]) => (
        <ellipse key={cx} cx={cx} cy={cy} rx={rx} ry={ry} fill={fill} opacity={opacity} />
    ));
}
