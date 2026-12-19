import type { Tx } from "../../../types/db";
import { routinesDue } from "@cadence/domain/routine-turns";
import type { Zone } from "@cadence/domain/time";
import { loadHabitsForCaller } from "../../habits/habits.service";

export { routinesDue };

export async function readSnapshotRoutines(tx: Tx, userId: string, zone?: Zone) {
    const { rows } = await loadHabitsForCaller(tx, userId, { archived: false, zone });
    return rows
        .filter((row) => row.access !== "view")
        .slice(0, 50)
        .map((row) => ({ ...row, callerId: userId }));
}

export type SnapshotRoutineReader = (tx: Tx) => Promise<Awaited<ReturnType<typeof readSnapshotRoutines>>>;
