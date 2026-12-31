import { useCallback } from "react";
import { hasPassed } from "@cadence/domain/task-temporal";
import type { Task } from "@cadence/contracts/task";
import { useMinuteClock } from "../ui/use-realtime-clock";
import { useUserZone } from "../../lib/utils/user-zone";

export function useHasPassed() {
    const now = useMinuteClock().toISOString();
    const zone = useUserZone();
    return useCallback((task: Task) => hasPassed(task, now, zone), [now, zone]);
}
