import { getYearDateRange } from "@cadence/domain/time";
import type { UserSettings } from "../../../types/settings";
import type { Task } from "@cadence/contracts/task";
import type { CalendarViewMode } from "../../../components/calendar/ScheduleHeader";
import type { LocalDate } from "@cadence/domain/time";
import { getMonthDateRange, getWeekDateRange } from "../date-format";
import { parseYMD } from "./calendar-math";
import { groupByDate } from "./schedule-day";
import { temporalOf } from "@cadence/domain/task-temporal";
import { isPassiveTimetableTask } from "../task/task-scheduling";

export { temporalOf };

function hiddenByClutter(task: Task, clutter: UserSettings["calendar"]["clutter"]) {
    if (task.isHabit) return clutter.showHabitAnchors === false;
    if (isPassiveTimetableTask(task) && clutter.showFixed === false) return true;
    if (task.scheduledStart) return clutter.showTimedTasks === false;
    return clutter.showAllDay === false;
}

export function applyCalendarClutterFilters(tasks: Task[], clutter: UserSettings["calendar"]["clutter"]) {
    return tasks.filter((task) => !hiddenByClutter(task, clutter));
}

export const recordByDay = (tasks: Task[]): Record<LocalDate, Task[]> => Object.fromEntries(groupByDate(tasks));

export function isCalendarViewModeValue(value: string | null): value is CalendarViewMode {
    return value === "day" || value === "week" || value === "month" || value === "year";
}

export function scheduleRanges(currentDate: LocalDate, weekStartsOn?: 0 | 1 | 6) {
    const { y, m } = parseYMD(currentDate);
    return {
        day: { start: currentDate, end: currentDate },
        week: getWeekDateRange(currentDate, weekStartsOn),
        month: getMonthDateRange(y, m),
        year: getYearDateRange(y),
    };
}
