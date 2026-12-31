export interface TaskCueAnalysis {
    heavy: boolean;
    light: boolean;
    effort: 1 | 3 | null;
}

const HEAVY_CUE =
    /\b(deep|hard|demanding|exam|midterm|final|interview|presentation|defen[cs]e|thesis|essay|paper|report|tax|taxes|audit|deploy|migration|release|workshop|lab)\b/i;
const LIGHT_CUE =
    /\b(quick|easy|light|check|reply|email|text|ping|call|water|tidy|order|buy|pick up|drop off|errand)\b/i;

export function analyzeTaskCues(title: string): TaskCueAnalysis {
    const heavy = HEAVY_CUE.test(title);
    const light = !heavy && LIGHT_CUE.test(title);
    return { heavy, light, effort: heavy ? 3 : light ? 1 : null };
}

export const cueEffortOf = (title: string) => analyzeTaskCues(title).effort;

export interface DayPulseItem {
    kind: "fixed" | "task";
    title: string;
    startMin: number | null;
    endMin: number | null;
    knownMinutes: number | null;
    effort: 1 | 2 | 3 | null;
    effortGuess: 1 | 2 | 3 | null;
    priority?: number;
    isHabit?: boolean;
}

export interface DayPulseInput {
    items: readonly DayPulseItem[];
    eventCount: number;
    dayStartMin: number;
    dayEndMin: number;
    nowMin: number | null;
    nlpCuesEnabled?: boolean;
}

export type DayPulseKind =
    | "wide_open"
    | "event_only"
    | "packed"
    | "free_after"
    | "open_morning"
    | "open_afternoon"
    | "focused"
    | "light"
    | "balanced";

export type DayPulseTone = "open" | "light" | "steady" | "full";

export interface DayPulse {
    kind: DayPulseKind;
    tone: DayPulseTone;
    anchorMinutes: number | null;
    bookedMinutes: number;
    unsizedCount: number;
    fixedCount: number;
    taskCount: number;
    eventCount: number;
    effectiveEffort: number;
}

const NOON = 720;
const SIX_PM = 1080;
const UNSIZED_SPAN = 60;
const UNKNOWN_EFFORT = 2;

const TONE: Record<DayPulseKind, DayPulseTone> = {
    wide_open: "open",
    event_only: "open",
    packed: "full",
    free_after: "light",
    open_morning: "light",
    open_afternoon: "light",
    focused: "steady",
    light: "light",
    balanced: "steady",
};

type Span = [number, number];

function merge(spans: Span[]): Span[] {
    const out: Span[] = [];
    for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) {
        const last = out[out.length - 1];
        if (last && a <= last[1]) last[1] = Math.max(last[1], b);
        else out.push([a, b]);
    }
    return out;
}

function openIn(busy: Span[], from: number, to: number) {
    if (to <= from) return 0;
    let covered = 0;
    for (const [a, b] of busy) covered += Math.max(0, Math.min(b, to) - Math.max(a, from));
    return to - from - covered;
}

const roundUpTo15 = (min: number) => Math.ceil(min / 15) * 15;

interface DayTally {
    spans: Span[];
    untimedMinutes: number;
    unsizedCount: number;
    effectiveEffort: number;
    heavyAny: boolean;
    heavyUntimed: boolean;
    untimedTasks: number;
    fixedCount: number;
    taskCount: number;
}

function spanOf({ startMin, endMin, knownMinutes }: DayPulseItem): number {
    if (startMin === null) return 0;
    return (endMin ?? startMin + (knownMinutes ?? UNSIZED_SPAN)) - startMin;
}

function taskWeight(item: DayPulseItem, span: number, cues: boolean): { effort: number; heavy: boolean } {
    const signs = cues ? [item.effort, item.effortGuess, cueEffortOf(item.title)] : [item.effort];
    const focus = (item.priority ?? 0) >= 3;
    const effort = signs.find((sign) => sign !== null) ?? UNKNOWN_EFFORT;
    return { effort: effort + (focus ? 0.5 : 0), heavy: signs.includes(3) || focus || span >= 120 };
}

function tallyTask(tally: DayTally, item: DayPulseItem, span: number, cues: boolean) {
    const { effort, heavy } = taskWeight(item, span, cues);
    tally.taskCount++;
    tally.effectiveEffort += effort;
    tally.heavyAny ||= heavy;
    if (item.startMin !== null) return;
    tally.untimedTasks++;
    tally.heavyUntimed ||= heavy;
    if (item.knownMinutes === null) tally.unsizedCount++;
    else tally.untimedMinutes += item.knownMinutes;
}

function tallyFixed(tally: DayTally, span: number) {
    tally.fixedCount++;
    tally.effectiveEffort += Math.max(1, Math.min(3, Math.ceil(span / 60)));
    tally.heavyAny ||= span >= 120;
}

function tallyDay(items: DayPulseItem[], from: number, to: number, cues: boolean): DayTally {
    const tally: DayTally = {
        spans: [],
        untimedMinutes: 0,
        unsizedCount: 0,
        effectiveEffort: 0,
        heavyAny: false,
        heavyUntimed: false,
        untimedTasks: 0,
        fixedCount: 0,
        taskCount: 0,
    };
    for (const item of items) {
        const span = spanOf(item);
        if (item.startMin !== null) {
            const visible: Span = [Math.max(item.startMin, from), Math.min(item.startMin + span, to)];
            if (visible[1] > visible[0]) tally.spans.push(visible);
        }
        if (item.kind === "fixed") tallyFixed(tally, span);
        else tallyTask(tally, item, span, cues);
    }
    return tally;
}

interface DayShape {
    busy: Span[];
    from: number;
    to: number;
    bookedMinutes: number;
}

function isFreeAfter({ taskCount, untimedTasks, heavyUntimed }: DayTally, { from, to }: DayShape, lastEnd: number) {
    const settled = taskCount <= 2 && untimedTasks <= 1 && !heavyUntimed;
    return settled && lastEnd <= to - 180 && lastEnd >= Math.max(from, 600);
}

function openHalf({ taskCount }: DayTally, { busy, from, to, bookedMinutes }: DayShape): DayPulseKind | null {
    if (!busy.length || taskCount > 2 || bookedMinutes >= 240) return null;
    if (busy[0][0] >= NOON && openIn(busy, from, NOON) >= 150) return "open_morning";
    const afternoonOpen = openIn(busy, Math.max(from, NOON), Math.min(to, SIX_PM));
    return afternoonOpen >= 150 && busy[busy.length - 1][1] <= 750 ? "open_afternoon" : null;
}

const isPacked = ({ taskCount, effectiveEffort }: DayTally, bookedMinutes: number) =>
    bookedMinutes >= 300 || taskCount >= 5 || effectiveEffort >= 10;

function restingKind({ heavyAny, taskCount, effectiveEffort }: DayTally, bookedMinutes: number): DayPulseKind {
    if (heavyAny) return "focused";
    return bookedMinutes <= 120 && taskCount <= 2 && effectiveEffort <= 4 ? "light" : "balanced";
}

export function analyzeDayPulse(input: DayPulseInput): DayPulse {
    const items = input.items.filter((item) => !item.isHabit);
    const from = Math.max(input.dayStartMin, input.nowMin ?? 0);
    const tally = tallyDay(items, from, input.dayEndMin, input.nlpCuesEnabled !== false);
    const busy = merge(tally.spans);
    const bookedMinutes = busy.reduce((sum, [a, b]) => sum + b - a, 0) + tally.untimedMinutes;
    const shape: DayShape = { busy, from, to: input.dayEndMin, bookedMinutes };
    const lastEnd = busy.at(-1)?.[1] ?? null;

    const pulse = (kind: DayPulseKind, anchorMinutes: number | null = null): DayPulse => ({
        kind,
        tone: TONE[kind],
        anchorMinutes,
        bookedMinutes,
        unsizedCount: tally.unsizedCount,
        fixedCount: tally.fixedCount,
        taskCount: tally.taskCount,
        eventCount: input.eventCount,
        effectiveEffort: tally.effectiveEffort,
    });

    if (items.length === 0) return pulse(input.eventCount > 0 ? "event_only" : "wide_open");
    if (isPacked(tally, bookedMinutes)) return pulse("packed");
    if (lastEnd !== null && isFreeAfter(tally, shape, lastEnd)) return pulse("free_after", roundUpTo15(lastEnd));
    return pulse(openHalf(tally, shape) ?? restingKind(tally, bookedMinutes));
}
