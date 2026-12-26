import { n1, pt, yAt, type Pt } from "./geometry";
import { num, pair } from "./terrain";

export interface Plan {
    x: number;
    w: number;
    h: number;
    sink: number;
    panes: string;
    side?: number;
    upper?: { h: number; panes: string };
    chimney?: boolean;
}

export interface Pane {
    x: number;
    y: number;
    size: number;
    lit: boolean;
    side: boolean;
}

interface Eave {
    d: string;
    points: readonly Pt[];
}

interface Storey {
    wall: string;
    flank: string;
    roof: string;
    gable: string;
    eave: string;
    ridge: string;
    panes: Pane[];
    litEaves: Eave[];
}

export interface House extends Storey {
    foot: string;
    stack: string;
    chimney?: Pt;
    hides: (point: Pt) => boolean;
}

interface Block {
    x: number;
    b: number;
    w: number;
    h: number;
    side: number;
    panes: string;
}

const PITCH = 0.42;
const pitch = (w: number, h: number) => Math.min(w * PITCH, h * 0.95);

const LIT_FRONT = "1";
const LIT_SIDE = "s";
const DARK_SIDE = "d";

function windows({ x, w, h, side, panes }: Block, top: number): Pane[] {
    const size = n1(Math.min(h * 0.34, w * 0.16));
    const front = [...panes].filter((p) => p !== LIT_SIDE && p !== DARK_SIDE);
    const y = n1(top + h * 0.56);
    const rows = front.map((p, i): Pane => ({
        x: n1(x + w * ((i + 0.5) / front.length - 0.5) * 0.92),
        y,
        size,
        lit: p === LIT_FRONT,
        side: false,
    }));
    if (rows.length === panes.length) return rows;
    const flank = { x: n1(x + w / 2 + side * 0.5), y: n1(y - side * 0.25), size, side: true };
    return [...rows, { ...flank, lit: panes.includes(LIT_SIDE) }];
}

function storey(block: Block): Storey {
    const { x, b, w, h, side } = block;
    const top = b - h;
    const rise = pitch(w, h);
    const over = 1.6 + w * 0.09;
    const lift = rise * 0.2;
    const up = side / 2;
    const [l, r] = [x - w / 2, x + w / 2];
    const [tipL, tipR] = [l - over, r + over];
    const [capL, capR] = [l + w * 0.12, r - w * 0.12];
    const slopeL = `M${pt(tipL, top - lift)}Q${pt(l + w * 0.03, top - rise * 0.24)} ${pt(capL, top - rise)}`;
    const comb = `Q${pt(x, top - rise * 0.88)} ${pt(capR, top - rise)}`;
    const back = `l${pair(side, -up)}`;
    const brow = `Q${pt(x, top + h * 0.2)} ${pt(tipL, top - lift)}`;
    const panes = windows(block, top);
    const points = Array.from({ length: 9 }, (_, i): Pt => {
        const t = i / 8;
        return [tipR + (tipL - tipR) * t, top - lift + 2 * t * (1 - t) * (h * 0.2 + lift)];
    });
    return {
        wall: `M${pt(l, b)}V${n1(top - 1)}h${num(w)}V${n1(b)}z`,
        flank: side ? `M${pt(r, b)}l${pair(side, -up)}V${n1(top - up - 1)}l${pair(-side, up)}z` : "",
        roof: `${slopeL}${comb}Q${pt(r - w * 0.03, top - rise * 0.24)} ${pt(tipR, top - lift)}${brow}z`,
        gable: side
            ? `M${pt(capR, top - rise)}${back}Q${pt(r + side - w * 0.03, top - up - rise * 0.24)} ${pt(tipR + side, top - up - lift)}Q${pt(r + over * 0.4 + side / 2, top - up / 2 + 1)} ${pt(tipR, top - lift)}Q${pt(r - w * 0.03, top - rise * 0.24)} ${pt(capR, top - rise)}z`
            : "",
        eave: `M${pt(l, top - 0.6)}h${num(w)}v${num(h * 0.13 + 1)}q${pair(-w / 2, 1)} ${pair(-w, 0)}zM${pt(l, b - h * 0.1)}h${num(w)}V${n1(b)}h${num(-w)}z`,
        ridge: `${slopeL}${comb}${side ? back : ""}`,
        panes,
        litEaves: panes.some(({ lit }) => lit) ? [{ d: `M${pt(tipR, top - lift)}${brow}`, points }] : [],
    };
}

const join = (a: Storey, b: Storey): Storey => ({
    wall: a.wall + b.wall,
    flank: a.flank + b.flank,
    roof: a.roof + b.roof,
    gable: a.gable + b.gable,
    eave: a.eave + b.eave,
    ridge: a.ridge + b.ridge,
    panes: [...a.panes, ...b.panes],
    litEaves: [...a.litEaves, ...b.litEaves],
});

function stack(block: Block, upper: Plan["upper"]): { body: Storey; peak: number } {
    const { x, b, w, h, side } = block;
    const crown = b - h - pitch(w, h);
    const ground = storey(block);
    if (!upper) return { body: ground, peak: crown };
    const loft: Block = { ...upper, x: x + w * 0.02, b: crown + 1.5, w: w * 0.72, side: side * 0.75 };
    return { body: join(ground, storey(loft)), peak: loft.b - loft.h - pitch(loft.w, loft.h) };
}

export function house(line: readonly Pt[], { x, w, h, sink, panes, side = 0, upper, chimney }: Plan): House {
    const b = yAt(line, x) + 6 + sink;
    const { body, peak } = stack({ x, b, w, h, side, panes }, upper);
    const vent: Pt | undefined = chimney ? [n1(x + w * 0.2), n1(peak - 3)] : undefined;
    return {
        ...body,
        hides: ([px, py]) => px > x - w * 0.56 && px < x + w / 2 + side + 2 && py < b && py > peak - side * 0.3,
        foot: `M${pt(x - w / 2 - 1, b)}h${num(w + 2)}${side ? `l${pair(side, -side / 2)}` : ""}`,
        stack: vent ? `M${pt(vent[0] - 1.6, vent[1])}h3.2v7h-3.2z` : "",
        chimney: vent,
    };
}

export const PAGODA =
    "M-9 0v-4h3v-10h-6.5l-2.5-1.5q6-1 8.5-5.5h13q2.5 4.5 8.5 5.5l-2.5 1.5h-6.5v10h3v4z" +
    "M-4.5-21v-7h-5l-2.5-1.3q5.5-1.2 8-5.7h8q2.5 4.5 8 5.7l-2.5 1.3h-5v7z" +
    "M-.6-35v-12h1.2v12z";
