interface SnowfallProps {
    id: string;
    d: string;
    fill?: string;
    grain?: boolean;
}

export const Snowfall = ({ id, d, fill = "ls-snow-cap", grain }: SnowfallProps) => (
    <g className="ls-winter">
        <defs>
            <path id={id} d={d} />
        </defs>
        <use href={`#${id}`} y="1" fill="var(--ls-snow-shadow)" />
        <use href={`#${id}`} y="-1" fill={`url(#${fill})`} />
        {grain && <use href={`#${id}`} y="-1" fill="url(#ls-snow-grain)" />}
    </g>
);
