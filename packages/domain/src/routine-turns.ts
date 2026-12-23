import { habitOccurrences, isPausedOn } from "./repeats";
import { addDays, type LocalDate, type Zone } from "./time";

/** What a shared routine's row says about when it falls and whose turn it is. */
export interface TurnScheduleFields {
    recurrenceRule: string;
    createdAt: string;
    pausedUntil: string | null;
    shareMode?: "together" | "turns" | null;
    turnOrder?: string[] | null;
    turnsFrom?: string | null;
    participants?: string[];
}

export type TurnHabit = {
    userId: string;
    recurrenceRule: string;
    createdAt: string;
    turnOrder: string[] | null;
    turnsFrom: string | null;
};

export function turnOrderOf(
    habit: { userId: string; turnOrder: string[] | null },
    participants: readonly string[],
): string[] {
    const allowed = new Set(participants);
    return [...new Set([...(habit.turnOrder ?? []).filter((id) => allowed.has(id)), ...participants])];
}

export function turnFor(
    habit: { recurrenceRule: string; createdAt: string; turnsFrom: string | null },
    order: readonly string[],
    date: LocalDate,
    zone: Zone,
): string | null {
    const n = order.length;
    if (n === 0) return null;
    if (!habit.turnsFrom) return order[0] ?? null;

    if (date >= habit.turnsFrom) {
        const occurrences = habitOccurrences(
            habit.recurrenceRule,
            String(habit.createdAt),
            habit.turnsFrom,
            date,
            zone,
        );
        const k = occurrences.length;
        if (k === 0) return order[0] ?? null;
        return order[(k - 1) % n] ?? null;
    }

    const before = habitOccurrences(
        habit.recurrenceRule,
        String(habit.createdAt),
        date,
        addDays(habit.turnsFrom, -1),
        zone,
    );
    const k = before.length;
    return order[((-k % n) + n) % n] ?? null;
}

export function reanchoredOrder(
    habit: TurnHabit,
    oldParticipants: readonly string[],
    newParticipants: readonly string[],
    today: LocalDate,
    zone: Zone,
): string[] {
    const prevOrder = turnOrderOf(habit, oldParticipants);
    const todayHolder = habit.turnsFrom ? turnFor(habit, prevOrder, today, zone) : (prevOrder[0] ?? null);
    const next = turnOrderOf({ userId: habit.userId, turnOrder: prevOrder }, newParticipants);
    if (todayHolder) {
        const idx = next.indexOf(todayHolder);
        if (idx > 0) return [...next.slice(idx), ...next.slice(0, idx)];
    }
    return next;
}

export function isRoutineActiveForCallerOn(
    habit: {
        userId?: string;
        access?: string | null;
        pausedUntil?: string | null;
        shareMode?: "together" | "turns" | null;
        recurrenceRule: string;
        createdAt: string;
        turnOrder?: string[] | null;
        turnsFrom?: string | null;
        participants?: readonly string[];
        turnHolder?: string | null;
    },
    day: LocalDate,
    today: LocalDate,
    callerId: string | null | undefined,
    zone: Zone,
): boolean {
    if (habit.access === "view") return false;
    if (isPausedOn(habit.pausedUntil, day, today)) return false;
    if (habit.shareMode !== "turns" || !callerId) return true;
    if (habit.turnHolder !== undefined) return !habit.turnHolder || habit.turnHolder === callerId;
    if (!habit.participants?.length) return true;
    const order = turnOrderOf({ userId: habit.userId ?? "", turnOrder: habit.turnOrder ?? null }, habit.participants);
    const holder = turnFor(
        { recurrenceRule: habit.recurrenceRule, createdAt: habit.createdAt, turnsFrom: habit.turnsFrom ?? null },
        order,
        day,
        zone,
    );
    return holder === callerId;
}

export function routinesDue(
    rows: (TurnScheduleFields & {
        id: string;
        userId?: string;
        callerId?: string;
        title: string;
        targetTime: string | null;
        times?: string[] | null;
    })[],
    from: string,
    to: string,
    today: string,
    timeZone: Zone = "UTC",
) {
    return rows.flatMap((row) => {
        const days = habitOccurrences(row.recurrenceRule, String(row.createdAt), from, to, timeZone).filter((day) =>
            isRoutineActiveForCallerOn(row, day, today, row.callerId, timeZone),
        );
        return days.length
            ? [
                  {
                      id: row.id,
                      title: row.title,
                      days,
                      ...(row.times?.length ? { times: row.times } : { targetTime: row.targetTime }),
                  },
              ]
            : [];
    });
}
