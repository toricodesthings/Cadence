import { isRoutineActiveForCallerOn } from "@cadence/domain/routine-turns";
import { useHabitsRange } from "./use-habits";
import { useAuthState } from "../auth/use-auth-state";
import { useSettings } from "../core/use-settings";
import { getUserZone, useToday } from "../../lib/utils/user-zone";

export function useRoutineDueCount() {
    const today = useToday();
    const { session } = useAuthState();
    const me = session?.user.id;
    const { data: settings } = useSettings();
    const enabled = settings?.notifications?.showHabitNavDueCount !== false;
    const { data: routines = [] } = useHabitsRange({ start: today, end: today, enabled });
    if (!enabled) return 0;
    const zone = getUserZone();
    return routines.filter(
        (routine) =>
            isRoutineActiveForCallerOn(
                { ...routine, turnHolder: routine.today?.turn ?? null },
                today,
                today,
                me,
                zone,
            ) && routine.logs?.some((log) => log.targetDate === today && log.status === "PENDING"),
    ).length;
}
