import { and, eq } from "drizzle-orm";
import { reanchoredOrder, turnFor, turnOrderOf, type TurnHabit } from "@cadence/domain/routine-turns";
import { type LocalDate, type Zone } from "@cadence/domain/time";
import type { RoutineAccess } from "../../platform/list-access";
import { habits } from "../../db/schema";
import type { Tx } from "../../types/db";

export { reanchoredOrder, turnFor, turnOrderOf, type TurnHabit };

export const turnHabitFrom = (access: RoutineAccess) => ({
    id: access.habitId,
    userId: access.ownerId,
    recurrenceRule: access.recurrenceRule,
    createdAt: access.createdAt,
    turnOrder: access.turnOrder,
    turnsFrom: access.turnsFrom,
});

export async function reorderTurns(
    tx: Tx,
    habit: TurnHabit & { id: string },
    oldParticipants: readonly string[],
    newParticipants: readonly string[],
    today: LocalDate,
    zone: Zone,
): Promise<string[]> {
    const next = reanchoredOrder(habit, oldParticipants, newParticipants, today, zone);
    await tx
        .update(habits)
        .set({ turnOrder: next, turnsFrom: today })
        .where(and(eq(habits.id, habit.id), eq(habits.userId, habit.userId)));
    return next;
}
