import { n1, pt, yAt, type Pt } from "./geometry";
import { pair, type Moon } from "./terrain";

export interface House {
    wall: string;
    roof: string;
    stack: string;
    eave: string;
    ridge: string;
    frame: string;
    foot: string;
    windows: Pt[];
    chimney?: Pt;
}

const TIERED = 15;

const curve = (points: readonly Pt[]): string =>
    points
        .map((p, i) => `${["L", "Q", " "][i % 3]}${pt(...p)}`)
        .join("")
        .replace("L", "M");

export function house(
    line: readonly Pt[],
    x: number,
    w: number,
    h: number,
    sink: number,
    panes: number,
    moon: Moon,
): House {
    const b = yAt(line, x) + 6 + sink;
    const top = b - h;
    const rise = h * 0.6;
    const roof = top - rise;
    const eave = w / 2 + 2.5;
    const windows: Pt[] = [];
    for (let i = 0; i < panes; i++) {
        windows.push([n1(x + w * ((i + 0.5) / panes - 0.5)), n1(top + h * 0.38)]);
    }
    const chimney: Pt | undefined = h >= 18 ? [n1(x + w * 0.26), n1(roof + h * 0.22)] : undefined;

    const cap = w * 0.09;
    const slope = (side: Moon): Pt[] => {
        const at = (dx: number, y: number): Pt => [x - dx * side, y];
        const tip = [at(eave + 1, top - 1.4), at(eave * 0.74, top - 0.6)];
        if (h < TIERED) return [...tip, at(cap, roof)];
        return [
            ...tip,
            at(eave * 0.52, top - rise * 0.36),
            at(eave * 0.64, top - rise * 0.42),
            at(eave * 0.32, top - rise * 0.5),
            at(cap, roof),
        ];
    };
    const outline = [...slope(1), ...slope(-1).reverse()];
    const stack = chimney ? `M${pt(chimney[0] - 1.3, chimney[1])}h2.6v${n1(h * 0.3)}h-2.6z` : "";

    return {
        wall: `M${pt(x - w / 2, b)}V${n1(top - 1)}h${w}V${n1(b)}z`,
        roof: `${curve(outline)}Q${pt(x, top + 1.8)} ${pt(...outline[0])}z`,
        stack,
        eave: `M${pt(x - w / 2, top - 0.6)}h${w}v${n1(h * 0.13 + 1)}q${pair(-w / 2, 1)} ${pair(-w, 0)}zM${pt(x - w / 2, b - h * 0.12)}h${w}V${n1(b)}h${-w}z`,
        ridge: `${curve(slope(moon))}H${n1(x + cap * moon)}`,
        frame: windows.map(([wx, wy]) => `M${pt(wx - 2.5, wy - 2.1)}h5v5.9h-5z`).join(""),
        foot: `M${pt(x - w / 2 - 1, b)}h${w + 2}`,
        windows,
        chimney,
    };
}
