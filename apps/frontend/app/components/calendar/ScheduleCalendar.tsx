import { useMemo, useState } from "react";
import { CalendarChipActionsContext, type CalendarChipActions } from "./CalendarItem";
import { AnimatePresence, m } from "framer-motion";
import { slideVariants, type SlideCustom, SPRINGS } from "../../lib/constants/motion";
import { daysBetween, isoMonthStart } from "@cadence/domain/time";
import { CalendarGrid } from "./CalendarGrid";
import { WeekView } from "./WeekView";
import { DayView } from "./DayView";
import { YearView } from "./YearView";
import {
    ScheduleDaySkeleton,
    ScheduleMonthSkeleton,
    ScheduleWeekSkeleton,
    ScheduleYearSkeleton,
} from "./ScheduleSkeleton";
import { ScheduleHeader } from "./ScheduleHeader";
import { PeriodDock } from "../layout/PeriodNav";
import { ScheduleOptions } from "./ScheduleOptions";
import { DayStrip } from "./phone/DayStrip";
import { DayAgenda } from "./phone/DayAgenda";
import { MonthFold } from "./phone/MonthFold";
import { MONTH_NAMES } from "../../lib/utils/date-format";
import { dayHeading, parseYMD } from "../../lib/utils/calendar/calendar-math";
import { monthZoom } from "../../lib/utils/calendar/month-zoom";
import { dayLoad, taskDays } from "../../lib/utils/calendar/schedule-day";
import { loadWord } from "../../lib/utils/task/day-load";
import { useLoadShare } from "../../hooks/sharing/use-load-share";
import type { useShellMode } from "../../hooks/ui/use-shell-mode";
import type { usePeriodSwipe } from "../../hooks/ui/use-period-swipe";
import type { ScheduleNavigation } from "../../hooks/calendar/use-schedule-navigation";
import type { ScheduleData } from "../../hooks/calendar/use-schedule-data";
import type { ScheduleSelection } from "../../hooks/calendar/use-schedule-selection";
import type { ScheduleTaskActions } from "../../hooks/calendar/use-schedule-task-actions";
import type { ScheduleDrag } from "../../hooks/calendar/use-schedule-drag";
import type { ScheduleCreation } from "../../hooks/calendar/use-schedule-creation";

type ScheduleCalendarProps = {
    shell: ReturnType<typeof useShellMode>;
    navigation: ScheduleNavigation;
    data: ScheduleData;
    selection: ScheduleSelection;
    actions: ScheduleTaskActions;
    drag: ScheduleDrag;
    creation: ScheduleCreation;
    swipe: ReturnType<typeof usePeriodSwipe>;
};

function relativeDay(days: number) {
    if (days === 0) return "Today";
    if (days === 1) return "Tomorrow";
    if (days === -1) return "Yesterday";
    return days > 0 ? `In ${days} days` : `${-days} days ago`;
}

function usePhoneHeader(navigation: ScheduleNavigation, phoneGroups: ScheduleData["phoneGroups"]) {
    const shareOf = useLoadShare();
    const { year, month, currentDate, todayIso, viewMode, handleViewMode } = navigation;
    const { y: todayYear } = parseYMD(todayIso);
    return useMemo(() => {
        if (viewMode === "year") return { title: String(year) };
        if (viewMode === "month") {
            return {
                title: year === todayYear ? MONTH_NAMES[month] : `${MONTH_NAMES[month]} ${year}`,
                backLabel: String(year),
                onZoomOut: () => handleViewMode("year"),
            };
        }
        const relation = relativeDay(daysBetween(todayIso, currentDate));
        const items = phoneGroups.get(currentDate) ?? [];
        return {
            title: dayHeading(currentDate),
            meta: items.length ? `${relation} · ${loadWord(dayLoad(items, shareOf))}` : relation,
            backLabel: MONTH_NAMES[month],
            onZoomOut: () => handleViewMode("month"),
        };
    }, [currentDate, handleViewMode, month, phoneGroups, shareOf, todayIso, todayYear, viewMode, year]);
}

function useMonthZoom(navigation: ScheduleNavigation, enabled: boolean) {
    const [cut, setCut] = useState(0);
    const zoom = (month: string, change: () => void) => {
        const started =
            enabled &&
            monthZoom(month, () => {
                setCut((n) => n + 1);
                change();
            });
        if (!started) change();
    };
    return {
        cut,
        navigation: {
            ...navigation,
            handleYearSelectMonth: (month: number, year = navigation.year) =>
                zoom(`${year}-${month}`, () => navigation.handleYearSelectMonth(month, year)),
            handleViewMode: (mode: ScheduleNavigation["viewMode"]) => {
                const toYear = navigation.viewMode === "month" && mode === "year";
                if (toYear) zoom(`${navigation.year}-${navigation.month}`, () => navigation.handleViewMode(mode));
                else navigation.handleViewMode(mode);
            },
        },
    };
}

function viewKeyOf({ viewMode, year, month, currentDate }: ScheduleNavigation, weekDates: string[], phone: boolean) {
    // The phone year scrolls through years itself; a new key would remount it mid-scroll.
    if (viewMode === "year" && phone) return "year";
    if (viewMode === "month") return `month-${year}-${month}`;
    if (viewMode === "week") return `week-${weekDates[0]}`;
    return viewMode === "day" ? `day-${currentDate}` : `year-${year}`;
}

function dayExtras(data: ScheduleData, day: string) {
    return {
        holidays: data.holidayOverlay.enabled ? (data.holidayOverlay.holidaysByDate.get(day) ?? []) : [],
        isBirthday: data.birthdayDate === day,
        personalEvents: data.personalEvents.enabled ? data.personalEvents.getEventsForDate(day) : [],
    };
}

const agendaProps = ({ actions, drag, swipe }: Pick<ScheduleCalendarProps, "actions" | "drag" | "swipe">) => ({
    dragActive: Boolean(drag.activeDragTask),
    reducedMotion: Boolean(swipe.reducedMotion),
    ...actions.rowHandlers,
});

const gridProps = ({
    selection,
    actions,
    drag,
    creation,
}: Pick<ScheduleCalendarProps, "selection" | "actions" | "drag" | "creation">) => ({
    activeDropPreview: drag.activeDropPreview,
    draftPlacement: creation.popover?.draftPlacement ?? null,
    onSelectTask: selection.handleSelectTask,
    onResizeTask: actions.handleResizeTask,
    onGridClick: creation.handleGridClick,
});

function MonthPane({ shell, navigation, data, selection, actions, drag, creation, swipe }: ScheduleCalendarProps) {
    const { year, month, currentDate } = navigation;
    if (data.isLoading)
        return (
            <ScheduleMonthSkeleton year={year} month={month} phone={shell.isPhone} weekStartsOn={data.weekStartsOn} />
        );
    if (shell.isPhone) {
        return (
            <MonthFold
                weekStartsOn={data.weekStartsOn}
                year={year}
                month={month}
                selectedIso={currentDate}
                groups={data.phoneGroups}
                markers={data.phoneMarkers}
                routineEmoji={data.routineEmoji}
                onSelect={navigation.setCurrentDate}
                onOpenDay={navigation.openDay}
                onNextMonth={() => navigation.handleNavigate(1)}
                {...agendaProps({ actions, drag, swipe })}
            />
        );
    }
    return (
        <div className="flex-1 min-h-0 overflow-hidden p-3 sm:p-4">
            <CalendarGrid
                weekStartsOn={data.weekStartsOn}
                year={year}
                month={month}
                selectedDate={currentDate}
                datesWithTasks={data.datesWithTasks}
                holidayDays={data.holidayOverlay.enabled ? data.holidayOverlay.holidayDateSet : undefined}
                birthdayDate={data.birthdayDate}
                personalEventDays={data.personalEvents.enabled ? data.personalEvents.eventDateSet : undefined}
                personalEventsByDay={data.personalEvents.eventsByDate}
                onSelectDate={navigation.handleSelectDate}
                variant="full"
                tasksByDay={data.tasksByDay}
                onSelectTask={selection.handleSelectTask}
                onContextAdd={creation.handleGridClick}
            />
        </div>
    );
}

function WeekPane({ navigation, data, selection, actions, drag, creation }: ScheduleCalendarProps) {
    if (data.isLoading) {
        return (
            <ScheduleWeekSkeleton
                weekDates={data.weekDates}
                startHour={data.userSettings?.calendar?.timelineStartHour}
            />
        );
    }
    return (
        <WeekView
            weekDates={data.weekDates}
            tasksByDate={data.weekTasksByDate}
            holidaysByDate={data.holidayOverlay.enabled ? data.holidayOverlay.holidaysByDate : undefined}
            birthdayDate={data.birthdayDate}
            personalEventsByDate={data.personalEvents.enabled ? data.personalEvents.eventsByDate : undefined}
            {...gridProps({ selection, actions, drag, creation })}
            onJumpToDay={navigation.handleSelectDate}
            startHour={data.userSettings?.calendar?.timelineStartHour}
        />
    );
}

function DayPane({ shell, navigation, data, selection, actions, drag, creation, swipe }: ScheduleCalendarProps) {
    const { currentDate } = navigation;
    if (data.isLoading) {
        return <ScheduleDaySkeleton phone={shell.isPhone} startHour={data.userSettings?.calendar?.timelineStartHour} />;
    }
    const extras = dayExtras(data, currentDate);
    if (shell.isPhone) {
        return (
            <DayAgenda
                dateIso={currentDate}
                tasks={data.phoneGroups.get(currentDate) ?? []}
                {...extras}
                routineEmoji={data.routineEmoji}
                hasReady={data.readyTasks.length > 0}
                onOpenReady={() => actions.setReadyOpen(true)}
                onAddAt={creation.handleAddAt}
                {...agendaProps({ actions, drag, swipe })}
            />
        );
    }
    return (
        <DayView
            currentDate={currentDate}
            tasks={[...data.visibleTasks, ...data.visibleHabitTasks.filter((t) => taskDays(t).includes(currentDate))]}
            {...extras}
            {...gridProps({ selection, actions, drag, creation })}
            startHour={data.userSettings?.calendar?.timelineStartHour}
        />
    );
}

function YearPane({ shell, navigation, data }: ScheduleCalendarProps) {
    // The phone zoom lands on a real month, so its grid shows while the dots load.
    if (data.isLoading && !shell.isPhone) return <ScheduleYearSkeleton />;
    return (
        <div className="flex-1 min-h-0 p-4">
            <YearView
                weekStartsOn={data.weekStartsOn}
                year={navigation.year}
                focusMonth={navigation.month}
                onYearChange={(year) => navigation.setCurrentDate(isoMonthStart(year, navigation.month))}
                tasks={data.visibleTasks}
                holidayDateSet={data.holidayOverlay.enabled ? data.holidayOverlay.holidayDateSet : undefined}
                birthdayDate={data.birthdayDate}
                personalEventDateSet={data.personalEvents.enabled ? data.personalEvents.eventDateSet : undefined}
                personalEventsByDay={data.personalEvents.eventsByDate}
                onSelectMonth={navigation.handleYearSelectMonth}
                onSelectDay={navigation.handleSelectDate}
                compact={shell.isPhone}
            />
        </div>
    );
}

const PANES = { month: MonthPane, week: WeekPane, day: DayPane, year: YearPane };

export function ScheduleCalendar(props: ScheduleCalendarProps) {
    const { shell, data, selection, actions, swipe } = props;
    const { cut, navigation } = useMonthZoom(props.navigation, shell.isPhone && !swipe.reducedMotion);
    const {
        year,
        month,
        currentDate,
        todayIso,
        viewMode,
        isPhoneDay,
        direction,
        zoom,
        handleViewMode,
        handleNavigate,
        handleToday,
        selectStripDay,
        shiftStripWeek,
    } = navigation;
    const { periodRange, weekDates, weekStartsOn, weekLoads, phoneGroups, phoneMarkers } = data;
    const { reducedMotion, dragProps } = swipe;
    const { resolveRoutine } = actions;
    const chipActions = useMemo<CalendarChipActions>(
        () => ({
            complete: actions.completeTask,
            resolveRoutine: (task, status) => void resolveRoutine(task, status)?.catch(() => {}),
            moveToTomorrow: actions.moveToTomorrow,
            pickDay: actions.setPlaceTask,
            openInRoutines: selection.openInRoutines,
        }),
        [actions.completeTask, resolveRoutine, actions.moveToTomorrow, actions.setPlaceTask, selection.openInRoutines],
    );
    const slideCustom = useMemo<SlideCustom>(
        () => ({ direction, distance: reducedMotion || zoom ? 0 : 32, zoom: reducedMotion ? 0 : zoom }),
        [direction, reducedMotion, zoom],
    );
    const phoneHeader = usePhoneHeader(navigation, phoneGroups);
    const isCurrentPeriod = todayIso >= periodRange.start && todayIso <= periodRange.end;
    const Pane = PANES[viewMode];

    return (
        <CalendarChipActionsContext.Provider value={chipActions}>
            <div className="h-full flex flex-col overflow-hidden">
                <ScheduleHeader
                    year={year}
                    month={month}
                    currentDate={currentDate}
                    viewMode={viewMode}
                    weekStartsOn={weekStartsOn}
                    onViewMode={handleViewMode}
                    onNavigate={handleNavigate}
                    onToday={handleToday}
                    isCurrentPeriod={isCurrentPeriod}
                    onAddTask={props.creation.handleAddTaskToolbar}
                    hidePeriodNav={shell.isLaptop}
                    overflowContent={
                        <ScheduleOptions phone={shell.isPhone} navigation={navigation} data={data} actions={actions} />
                    }
                    compact={shell.isCompact}
                    phone={shell.isPhone ? phoneHeader : undefined}
                />

                {isPhoneDay ? (
                    <DayStrip
                        weekDates={weekDates}
                        selectedIso={currentDate}
                        loads={weekLoads}
                        markedDays={new Set(phoneMarkers.keys())}
                        onSelect={selectStripDay}
                        onShiftWeek={shiftStripWeek}
                    />
                ) : null}

                <div data-zoom-stage className="flex-1 min-h-0 relative flex overflow-hidden">
                    <m.div
                        {...dragProps}
                        className={`flex-1 min-w-0 relative overflow-hidden ${shell.isCompact ? "select-none" : ""}`}
                    >
                        <AnimatePresence key={cut} initial={false} custom={slideCustom} mode="wait">
                            <m.div
                                key={viewKeyOf(navigation, weekDates, shell.isPhone)}
                                custom={slideCustom}
                                variants={slideVariants}
                                initial="enter"
                                animate="center"
                                exit="exit"
                                transition={
                                    reducedMotion
                                        ? { duration: 0 }
                                        : {
                                              x: SPRINGS.GLIDE,
                                              scale: SPRINGS.GLIDE,
                                              opacity: { duration: 0.18 },
                                          }
                                }
                                className="absolute inset-0 flex flex-col"
                            >
                                <Pane {...props} navigation={navigation} />
                            </m.div>
                        </AnimatePresence>
                    </m.div>
                </div>
                {shell.isLaptop ? (
                    <PeriodDock
                        unit={viewMode}
                        isCurrent={isCurrentPeriod}
                        onNavigate={handleNavigate}
                        onToday={handleToday}
                    />
                ) : null}
            </div>
        </CalendarChipActionsContext.Provider>
    );
}
