import { useCallback, useMemo } from "react";
import type { Task } from "@cadence/contracts/task";
import type { LocalDate } from "@cadence/domain/time";
import { isLocalDate, getDaysInMonth, isoDay } from "@cadence/domain/time";
import { useTasks } from "../tasks/use-tasks";
import { useSettings } from "../core/use-settings";
import { useHolidayOverlay } from "../environment/use-holiday-overlay";
import { parseVirtualHabitId, useVirtualHabitTasks } from "../habits/use-virtual-habit-tasks";
import { useHabitsRange } from "../habits/use-habits";
import { usePersonalEvents } from "./use-personal-events";
import type { CalendarViewMode } from "../../components/calendar/ScheduleHeader";
import { SETTINGS_DEFAULTS } from "../../types/settings";
import { applyCalendarClutterFilters, recordByDay, scheduleRanges } from "../../lib/utils/calendar/schedule-model";
import { canDragScheduleTask } from "../../lib/utils/calendar/schedule-drop";
import { dayLoad, groupByDate, scheduleKind, taskDays } from "../../lib/utils/calendar/schedule-day";
import { useLoadShare } from "../sharing/use-load-share";
import { getWeekDays, WEEK_START_INDEX } from "../../lib/utils/date-format";
import { parseYMD } from "../../lib/utils/calendar/calendar-math";
import { isPassiveTimetableTask } from "../../lib/utils/task/task-scheduling";

const EMPTY_TASKS: Task[] = [];

function scheduleSettings(settings: ReturnType<typeof useSettings>["data"]) {
    return {
        weekStartsOn: WEEK_START_INDEX[settings?.dateTime?.weekStart ?? "Sunday"],
        calendarClutter: settings?.calendar?.clutter ?? SETTINGS_DEFAULTS.calendar.clutter,
        birthday: settings?.profile?.birthday,
    };
}

export function useScheduleData({
    currentDate,
    viewMode,
    todayIso,
    isPhone,
}: {
    currentDate: LocalDate;
    viewMode: CalendarViewMode;
    todayIso: LocalDate;
    isPhone: boolean;
}) {
    const { y: year, m: month } = parseYMD(currentDate);
    const isPhoneDay = isPhone && viewMode === "day";
    const { data: userSettings } = useSettings();
    const { weekStartsOn, calendarClutter, birthday } = scheduleSettings(userSettings);
    const ranges = useMemo(() => scheduleRanges(currentDate, weekStartsOn), [currentDate, weekStartsOn]);
    const periodRange = ranges[viewMode];
    const queryRange = isPhoneDay ? ranges.week : periodRange;
    const { data: tasks = EMPTY_TASKS, isLoading: tasksLoading } = useTasks({
        state: "ACTIVE",
        range: { from: queryRange.start, to: queryRange.end },
    });
    const weekDates = useMemo(() => getWeekDays(currentDate, weekStartsOn), [currentDate, weekStartsOn]);
    const holidayOverlay = useHolidayOverlay({ ...queryRange, viewMode });
    const birthdayDate = useMemo<LocalDate | null>(() => {
        if (!birthday || !isLocalDate(birthday)) return null;
        const { m, d } = parseYMD(birthday);
        return isoDay(year, m, Math.min(d, getDaysInMonth(year, m)));
    }, [birthday, year]);

    const personalEvents = usePersonalEvents(year, month);

    const personalEventsByDateRecord = useMemo<
        Record<string, import("@cadence/contracts/personal-event").PersonalEvent[]>
    >(() => {
        return Object.fromEntries(personalEvents.eventsByDate.entries());
    }, [personalEvents.eventsByDate]);

    const personalEventDateCounts = useMemo<Record<string, number>>(() => {
        return Object.fromEntries(
            Array.from(personalEvents.eventsByDate.entries()).map(([dateStr, events]) => [dateStr, events.length]),
        );
    }, [personalEvents.eventsByDate]);

    const habitRange = viewMode === "year" ? { start: "", end: "", enabled: false } : { ...queryRange, enabled: true };
    const virtualHabitTasks = useVirtualHabitTasks(habitRange);
    const { data: rawHabits = [], isLoading: habitsLoading } = useHabitsRange(habitRange);
    const isLoading = tasksLoading || (habitRange.enabled && habitsLoading);
    const habitById = useMemo(() => new Map(rawHabits.map((habit) => [habit.id, habit])), [rawHabits]);
    const visibleTasks = useMemo(() => applyCalendarClutterFilters(tasks, calendarClutter), [tasks, calendarClutter]);
    const visibleHabitTasks = useMemo(
        () => (calendarClutter.showHabitAnchors === false ? EMPTY_TASKS : virtualHabitTasks),
        [calendarClutter.showHabitAnchors, virtualHabitTasks],
    );
    const { datesWithTasks, tasksByDay } = useMemo(() => {
        const byDay = recordByDay(visibleTasks);
        const withTasks = new Set<LocalDate>(Object.keys(byDay));
        for (const h of visibleHabitTasks) {
            for (const day of taskDays(h)) withTasks.add(day);
        }
        return { datesWithTasks: withTasks, tasksByDay: byDay };
    }, [visibleHabitTasks, visibleTasks]);

    const holidaysByDateRecord = useMemo<Record<string, import("@cadence/contracts/proxy").HolidayRecord[]>>(() => {
        return Object.fromEntries(holidayOverlay.holidaysByDate.entries());
    }, [holidayOverlay.holidaysByDate]);

    const weekTasksByDate = useMemo(
        () => recordByDay([...visibleTasks, ...visibleHabitTasks]),
        [visibleHabitTasks, visibleTasks],
    );

    const allVisibleTasks = useMemo(
        () => new Map([...visibleTasks, ...visibleHabitTasks].map((task) => [task.id, task])),
        [visibleTasks, visibleHabitTasks],
    );
    const phoneGroups = useMemo(() => {
        if (!isPhone || viewMode === "year") return new Map<LocalDate, Task[]>();
        return groupByDate([...visibleTasks, ...visibleHabitTasks]);
    }, [isPhone, viewMode, visibleHabitTasks, visibleTasks]);

    const phoneMarkers = useMemo(() => {
        const map = new Map<LocalDate, string[]>();
        if (!isPhone) return map;
        const add = (iso: LocalDate, name: string) => map.set(iso, [...(map.get(iso) ?? []), name]);
        if (holidayOverlay.enabled) {
            for (const [iso, holidays] of Object.entries(holidaysByDateRecord))
                holidays.forEach((holiday) => add(iso, holiday.name));
        }
        if (birthdayDate) add(birthdayDate, "Your birthday");
        if (personalEvents.enabled) {
            for (const [iso, events] of Object.entries(personalEventsByDateRecord))
                events.forEach((event) => add(iso, event.label));
        }
        return map;
    }, [
        birthdayDate,
        holidayOverlay.enabled,
        holidaysByDateRecord,
        personalEvents.enabled,
        personalEventsByDateRecord,
        isPhone,
    ]);

    const shareOf = useLoadShare();
    const weekLoads = useMemo(
        () => new Map(weekDates.map((day) => [day, dayLoad(phoneGroups.get(day) ?? [], shareOf)])),
        [phoneGroups, weekDates, shareOf],
    );

    const routineEmoji = useCallback(
        (task: Task) =>
            task.isHabit ? (habitById.get(parseVirtualHabitId(task.id)?.habitId ?? "")?.emoji ?? null) : null,
        [habitById],
    );

    const { data: holdingTasks = EMPTY_TASKS } = useTasks({
        state: "ACTIVE",
        hasNoProject: true,
        hasNoDate: true,
        enabled: isPhoneDay,
    });
    const readyTasks = useMemo(() => holdingTasks.filter((task) => !isPassiveTimetableTask(task)), [holdingTasks]);

    const lightenCandidates = useMemo(
        () =>
            (phoneGroups.get(todayIso) ?? []).filter(
                (task) => scheduleKind(task) === "task" && task.state !== "COMPLETE" && canDragScheduleTask(task),
            ),
        [phoneGroups, todayIso],
    );

    return {
        isLoading,
        visibleTasks,
        visibleHabitTasks,
        allVisibleTasks,
        tasksByDay,
        datesWithTasks,
        weekTasksByDate,
        weekDates,
        weekStartsOn,
        periodRange,
        holidayOverlay,
        holidaysByDateRecord,
        birthdayDate,
        personalEvents,
        personalEventsByDateRecord,
        personalEventDateCounts,
        userSettings,
        calendarClutter,
        phoneGroups,
        phoneMarkers,
        weekLoads,
        habitById,
        routineEmoji,
        readyTasks,
        lightenCandidates,
    };
}
export type ScheduleData = ReturnType<typeof useScheduleData>;
