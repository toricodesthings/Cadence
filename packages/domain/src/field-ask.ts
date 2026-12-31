import { daysBetween, type LocalDate } from "./time";

export type FieldAskKind = "priority" | "effort";

export interface FieldAskEntry {
    lastOn: LocalDate | null;
    misses: number;
    labels?: string[];
}

export type FieldAskState = Partial<Record<FieldAskKind, FieldAskEntry>>;

export function fieldAskOpen(entry: FieldAskEntry | undefined, today: LocalDate): boolean {
    if (!entry?.lastOn || entry.misses === 0) return true;
    return daysBetween(entry.lastOn, today) >= (entry.misses >= 2 ? 30 : 7);
}

const fold = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();

const answers = (labels: string[], said: string) =>
    labels.some((label) => fold(label) === said || said.includes(fold(label)));

export function settleFieldAsk(
    state: FieldAskState | null | undefined,
    reply: string,
): { state: FieldAskState; answered?: FieldAskKind[] } | null {
    if (!state || !reply.trim()) return null;
    const said = fold(reply);
    const asked = (["priority", "effort"] as const).flatMap((kind) => {
        const entry = state[kind];
        return entry?.labels ? [{ kind, entry, hit: answers(entry.labels, said) }] : [];
    });
    if (!asked.length) return null;
    const next: FieldAskState = { ...state };
    for (const { kind, entry, hit } of asked) next[kind] = { lastOn: entry.lastOn, misses: hit ? 0 : entry.misses + 1 };
    const answered = asked.filter(({ hit }) => hit).map(({ kind }) => kind);
    return { state: next, ...(answered.length && { answered }) };
}
