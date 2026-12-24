import type { Habit } from "@cadence/contracts/habit";
import type { LocalDate } from "@cadence/domain/time";
import { fromTimeValue } from "../../lib/utils/date-format";
import { getTaskRecurrenceSummary } from "../../lib/utils/task/task-scheduling";

export function scheduleLabel(habit: Habit, today: LocalDate) {
    const summary = getTaskRecurrenceSummary({
        recurrenceRule: habit.recurrenceRule,
        scheduledStart: habit.targetTime ? fromTimeValue(today, habit.targetTime) : null,
        scheduledEnd: null,
    });
    return summary?.label ?? "Repeats";
}
