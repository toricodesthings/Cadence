import type { Habit } from "@cadence/contracts/habit";
import { HeaderAddButton } from "../components/shared/HeaderAddButton";
import { useState, useMemo, useCallback, useEffect } from "react";
import { useSearchParams } from "react-router";
import { AnimatePresence, m } from "framer-motion";
export { RouteErrorBoundary as ErrorBoundary } from "../components/shared/RouteErrorBoundary";
import { MainLayout } from "../components/layout/MainLayout";
import { addDays, weekdayOf, type LocalDate, isoMonthStart } from "@cadence/domain/time";
import {
    getWeekDays,
    getMonthDateRange,
    formatMonthYear,
    formatMonthName,
    formatShortDate,
    weekdayLabels,
    WEEK_START_INDEX,
} from "../lib/utils/date-format";
import { useToday } from "../lib/utils/user-zone";
import { slideVariants, SPRINGS } from "../lib/constants/motion";
import { HabitsCanvas } from "../components/habits/HabitsCanvas";
import { HabitsMonthView } from "../components/habits/HabitsMonthView";
import { RoutinesMonthSkeleton, RoutinesWeekSkeleton } from "../components/habits/RoutinesSkeleton";
import { RoutineTodayBand } from "../components/habits/RoutineTodayBand";
import type { RoutineDay } from "../components/habits/RoutineWeekRow";
import { EditSidePanel } from "../components/shared/EditSidePanel";
import { CreateHabitDialog } from "../components/habits/CreateHabitDialog";
import { EditSidePanelRail } from "../components/shared/EditSidePanelRail";
import { ContextualAddOrb } from "../components/shared/ContextualAddOrb";
import * as DropdownMenu from "../components/primitives/DropdownMenu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../components/primitives/Select";
import { EmptyState } from "../components/tasks/EmptyState";
import { SegmentedControl } from "../components/primitives/SegmentedControl";
import { MENU_SEGMENT } from "../components/primitives/menu-styles";
import { useRightPanelStore } from "../stores/right-panel-store";
import { useHabitsRange } from "../hooks/habits/use-habits";
import { useSettings, useUpdateSettings } from "../hooks/core/use-settings";
import { ResponsiveOverlayPanel } from "../components/shared/ResponsiveOverlayPanel";
import {
    ChevronLeft,
    ChevronRight,
    Flame,
    EllipsisVertical,
    CalendarPlus,
    Clock,
    ArrowDownAZ,
    GripVertical,
    type LucideIcon,
} from "lucide-react";
import type { RoutineSort } from "../lib/utils/habits";
import { useShellMode } from "../hooks/ui/use-shell-mode";
import { useReducedMotionSetting } from "../hooks/ui/use-reduced-motion";
import { useRouteFocus } from "../hooks/search/use-route-focus";
import {
    HEADER_ICON_BUTTON,
    HEADER_SELECT_TRIGGER,
    PageHeader,
    PhonePageHeader,
} from "../components/layout/PageHeader";
import { PeriodDock, PeriodNav, PeriodTodayPill } from "../components/layout/PeriodNav";
import { LayoutScaleMenuRow } from "../components/layout/LayoutScaleMenu";
import { useUrlState } from "../hooks/ui/use-url-state";

const HABITS_ACCENT = "var(--accent-nav-habits, var(--accent-primary))";
const NAV_BUTTON =
    "btn-icon cursor-pointer rounded-xl text-twilight-text-muted hover:bg-wash/[0.06] hover:text-twilight-text";

type DisplayMode = "week" | "month";

const ROUTINE_SORTS: { value: RoutineSort; label: string; icon: LucideIcon }[] = [
    { value: "created", label: "Date added", icon: CalendarPlus },
    { value: "time", label: "Time of day", icon: Clock },
    { value: "name", label: "Name", icon: ArrowDownAZ },
    { value: "custom", label: "Custom", icon: GripVertical },
];

type RoutinesMenuProps = {
    phone: boolean;
    display: DisplayMode;
    onDisplayChange: (mode: DisplayMode) => void;
    show: ViewMode;
    onShowChange: (mode: ViewMode) => void;
    sort: RoutineSort;
    onSortChange: (sort: RoutineSort) => void;
    streaks: boolean;
    onStreaksChange: (on: boolean) => void;
};

function RoutinesMenu({
    phone,
    display,
    onDisplayChange,
    show,
    onShowChange,
    sort,
    onSortChange,
    streaks,
    onStreaksChange,
}: RoutinesMenuProps) {
    return (
        <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
                <button
                    type="button"
                    aria-label="Page options"
                    className={
                        phone
                            ? "btn-icon touch-target rounded-full text-twilight-text-muted hover:bg-wash/[0.06] hover:text-twilight-text"
                            : HEADER_ICON_BUTTON
                    }
                >
                    <EllipsisVertical size={18} aria-hidden="true" />
                </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="end" className="w-[min(17rem,calc(100vw-2rem))]">
                <DropdownMenu.Label>View</DropdownMenu.Label>
                <div className={`space-y-2 ${MENU_SEGMENT}`}>
                    {phone ? (
                        <SegmentedControl
                            ariaLabel="Routine view"
                            className="flex w-full [&>button]:flex-1"
                            value={display}
                            onChange={onDisplayChange}
                            options={[
                                { value: "week", label: "Week" },
                                { value: "month", label: "Month" },
                            ]}
                        />
                    ) : null}
                    <SegmentedControl
                        ariaLabel="Which routines"
                        className="flex w-full [&>button]:flex-1"
                        value={show}
                        onChange={onShowChange}
                        options={[
                            { value: "active", label: "Active" },
                            { value: "archived", label: "Archived" },
                        ]}
                    />
                </div>
                <DropdownMenu.Separator />
                <DropdownMenu.Label>Sort by</DropdownMenu.Label>
                {ROUTINE_SORTS.map(({ value, label, icon }) => (
                    <DropdownMenu.CheckItem
                        key={value}
                        icon={icon}
                        label={label}
                        checked={sort === value}
                        onSelect={() => onSortChange(value)}
                    />
                ))}
                <DropdownMenu.Separator />
                <DropdownMenu.Label>Show</DropdownMenu.Label>
                <DropdownMenu.SwitchItem
                    icon={Flame}
                    label="Streaks"
                    checked={streaks}
                    onCheckedChange={onStreaksChange}
                />
                <LayoutScaleMenuRow />
            </DropdownMenu.Content>
        </DropdownMenu.Root>
    );
}

type ViewMode = "active" | "archived";

function weekRange(weekDays: LocalDate[]) {
    const [first, last] = [weekDays[0], weekDays[6]];
    const end = first.slice(5, 7) === last.slice(5, 7) ? String(Number(last.slice(8))) : formatShortDate(last);
    return `${formatShortDate(first)} – ${end}`;
}

function useRoutineSettings() {
    const { data: settings } = useSettings();
    const updateSettings = useUpdateSettings();
    const reducedMotion = useReducedMotionSetting();
    return {
        settings,
        updateSettings,
        weekStartsOn: WEEK_START_INDEX[settings?.dateTime?.weekStart ?? "Sunday"],
        showStreaks: settings?.tasks?.showStreaks !== false,
        reducedMotion,
        bloom: !settings?.tasks?.intelligence?.lowStimulationMode && !reducedMotion,
    };
}

const inRange = (day: LocalDate, range: { start: LocalDate; end: LocalDate }) => day >= range.start && day <= range.end;

type Shell = ReturnType<typeof useShellMode>;

type RoutinesHeaderProps = {
    shell: Shell;
    titles: Omit<ReturnType<typeof periodTitles>, "meta">;
    meta: string | undefined;
    isCurrentPeriod: boolean;
    displayMode: DisplayMode;
    onDisplayMode: (mode: DisplayMode) => void;
    onNavigate: (delta: number) => void;
    onToday: () => void;
    onAdd: () => void;
    menu: (phone: boolean) => React.ReactNode;
};

function RoutinesHeader({
    shell,
    titles,
    meta,
    isCurrentPeriod,
    displayMode,
    onDisplayMode,
    onNavigate,
    onToday,
    onAdd,
    menu,
}: RoutinesHeaderProps) {
    if (shell.isPhone) {
        return (
            <PhonePageHeader
                pageName="Routines"
                title={titles.phoneTitle}
                actions={
                    <div className="flex shrink-0 items-center gap-2">
                        {[-1, 1].map((delta) => (
                            <button
                                key={delta}
                                type="button"
                                onClick={() => onNavigate(delta)}
                                className={`${NAV_BUTTON} touch-target rounded-full`}
                                aria-label={`${delta < 0 ? "Previous" : "Next"} ${titles.periodWord}`}
                            >
                                {delta < 0 ? (
                                    <ChevronLeft size={15} aria-hidden="true" />
                                ) : (
                                    <ChevronRight size={15} aria-hidden="true" />
                                )}
                            </button>
                        ))}
                        {menu(true)}
                    </div>
                }
            />
        );
    }
    return (
        <PageHeader
            icon={<Flame size={18} aria-hidden="true" />}
            accentColor={HABITS_ACCENT}
            pageName="Routines"
            title={titles.heading}
            meta={meta}
            actions={
                <>
                    {shell.isLaptop ? null : (
                        <PeriodNav
                            unit={titles.periodWord}
                            isCurrent={isCurrentPeriod}
                            onNavigate={onNavigate}
                            onToday={onToday}
                        />
                    )}
                    <Select value={displayMode} onValueChange={(value) => onDisplayMode(value as DisplayMode)}>
                        <SelectTrigger aria-label="Routine view" className={HEADER_SELECT_TRIGGER}>
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent align="end">
                            <SelectItem value="week">Week</SelectItem>
                            <SelectItem value="month">Month</SelectItem>
                        </SelectContent>
                    </Select>
                    {shell.isCompact ? null : <HeaderAddButton label="Add routine" onClick={onAdd} />}
                    {menu(false)}
                </>
            }
        />
    );
}

const parseRoutineSort = (raw: string | null): RoutineSort | null =>
    ROUTINE_SORTS.find((option) => option.value === raw)?.value ?? null;

const showsTodayBand = (viewMode: ViewMode, displayMode: DisplayMode, compact: boolean) =>
    viewMode === "active" && (displayMode === "month" || compact);

function ownsArrows(target: EventTarget | null) {
    if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
    )
        return true;
    return (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
            Boolean(target.closest('[role="grid"], [role="menu"], [role="dialog"], [role="listbox"]')))
    );
}

function useArrowPeriods(onNavigate: (delta: number) => void) {
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            if (ownsArrows(event.target)) return;
            event.preventDefault();
            onNavigate(event.key === "ArrowLeft" ? -1 : 1);
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [onNavigate]);
}

function periodTitles(displayMode: DisplayMode, weekDates: LocalDate[], currentDate: LocalDate, todayIso: LocalDate) {
    const week = displayMode === "week";
    const headingDate = week ? weekDates[0] : currentDate;
    const heading = formatMonthYear(headingDate);
    const inThisYear = headingDate.slice(0, 4) === todayIso.slice(0, 4);
    const weekTitle = inThisYear ? weekRange(weekDates) : `${weekRange(weekDates)}, ${headingDate.slice(0, 4)}`;
    const monthTitle = inThisYear ? formatMonthName(headingDate) : heading;
    const meta = week ? weekRange(weekDates) : undefined;
    return { heading, periodWord: week ? "week" : "month", phoneTitle: week ? weekTitle : monthTitle, meta };
}

function routinesPeriod({
    isLoading,
    displayMode,
    days,
    today,
    shell,
    todayBand,
    direction,
    bloom,
    periodStart,
    shared,
    year,
    month,
    weekStartsOn,
}: {
    isLoading: boolean;
    displayMode: DisplayMode;
    days: RoutineDay[];
    today: LocalDate;
    shell: ReturnType<typeof useShellMode>;
    todayBand: boolean;
    direction: number;
    bloom: boolean;
    periodStart: LocalDate;
    shared: Omit<React.ComponentProps<typeof HabitsCanvas>, "days" | "stacked" | "showWeekCount">;
    year: number;
    month: number;
    weekStartsOn: React.ComponentProps<typeof HabitsMonthView>["weekStartsOn"];
}) {
    if (isLoading) {
        return displayMode === "week" ? (
            <RoutinesWeekSkeleton
                days={days}
                today={today}
                stacked={shell.isPhone}
                showWeekCount={shell.isWide}
                showTodayBand={todayBand}
            />
        ) : (
            <RoutinesMonthSkeleton showTodayBand={todayBand} />
        );
    }
    return (
        <AnimatePresence initial={false} custom={{ direction, distance: bloom ? 28 : 0 }} mode="wait">
            <m.div
                key={`${displayMode}-${periodStart}`}
                custom={{ direction, distance: direction && bloom ? 28 : 0 }}
                variants={slideVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={bloom ? { x: SPRINGS.GLIDE, opacity: { duration: 0.18 } } : { duration: 0 }}
                className="flex min-h-0 flex-1"
            >
                {displayMode === "week" ? (
                    <HabitsCanvas {...shared} days={days} stacked={shell.isPhone} showWeekCount={shell.isWide} />
                ) : (
                    <HabitsMonthView
                        {...shared}
                        trimEarlyWeeks={shell.isPhone}
                        year={year}
                        month={month}
                        weekStartsOn={weekStartsOn}
                    />
                )}
            </m.div>
        </AnimatePresence>
    );
}

function routineRailPanel(
    wide: boolean,
    habit: React.ComponentProps<typeof RoutineTodayBand>["habits"][number] | undefined,
    onClose: () => void,
) {
    return wide && habit ? <EditSidePanel kind="habit" habit={habit} onClose={onClose} /> : null;
}

function routineOverlay({
    wide,
    habit,
    mode,
    onModeChange,
    onClose,
}: {
    wide: boolean;
    habit: React.ComponentProps<typeof RoutineTodayBand>["habits"][number] | undefined;
    mode: "peek" | "focus";
    onModeChange: (mode: "peek" | "focus") => void;
    onClose: () => void;
}) {
    if (wide || !habit) return null;
    return (
        <ResponsiveOverlayPanel
            ariaLabel={`Routine details for ${habit.title}`}
            open
            onClose={onClose}
            mode={mode}
            fill
        >
            <EditSidePanel
                kind="habit"
                habit={habit}
                detailMode={mode}
                onDetailModeChange={onModeChange}
                onClose={onClose}
            />
        </ResponsiveOverlayPanel>
    );
}

function useSelectedHabit(visible: Habit[], loaded: boolean) {
    const [selectedHabitId, setSelectedHabitId] = useState<string | null>(null);
    const selectedHabit = visible.find((habit) => habit.id === selectedHabitId);
    if (selectedHabitId && loaded && !selectedHabit) setSelectedHabitId(null);
    return { selectedHabitId, setSelectedHabitId, selectedHabit };
}

export default function Routines() {
    const shell = useShellMode();
    const setRailView = useRightPanelStore((s) => s.setRailView);
    const todayIso = useToday();
    const [currentDate, setCurrentDate] = useState<LocalDate>(todayIso);
    const [isCreateOpen, setIsCreateOpen] = useState(false);
    const [mobileDetailMode, setMobileDetailMode] = useState<"peek" | "focus">("peek");
    const [direction, setDirection] = useState(0);
    const [displayMode, setDisplayMode] = useState<DisplayMode>("week");
    const [viewMode, setViewMode] = useState<ViewMode>("active");

    const { settings, updateSettings, weekStartsOn, showStreaks, reducedMotion, bloom } = useRoutineSettings();
    const [routineSort, setRoutineSort] = useUrlState<RoutineSort>("sort", {
        parse: parseRoutineSort,
        fallback: "created",
        deviceKey: "cadence:routines:sort",
    });

    const periodYear = Number(currentDate.slice(0, 4));
    const periodMonth = Number(currentDate.slice(5, 7)) - 1;
    const weekDates = useMemo(() => getWeekDays(currentDate, weekStartsOn), [currentDate, weekStartsOn]);
    const range =
        displayMode === "week"
            ? { start: weekDates[0], end: weekDates[6] }
            : getMonthDateRange(periodYear, periodMonth);
    const isCurrentPeriod = inRange(todayIso, range);

    const { data: habits = [], isLoading: habitsLoading } = useHabitsRange({
        ...range,
        archived: viewMode === "archived",
        enabled: Boolean(settings),
    });
    const isLoading = !settings || habitsLoading;
    const visibleHabits = useMemo(
        () => habits.filter((habit) => habit.archived === (viewMode === "archived")),
        [habits, viewMode],
    );
    const { selectedHabitId, setSelectedHabitId, selectedHabit } = useSelectedHabit(visibleHabits, habits.length > 0);

    const days = useMemo<RoutineDay[]>(
        () =>
            weekDates.map((date) => {
                const short = weekdayLabels(3, 0)[weekdayOf(date)];
                return { iso: date, short, initial: short[0], dayNum: Number(date.slice(8)) };
            }),
        [weekDates],
    );

    const handleNavigate = useCallback(
        (delta: number) => {
            setDirection(delta);
            setCurrentDate((prev) => {
                if (displayMode === "week") return addDays(prev, delta * 7);
                const index = Number(prev.slice(0, 4)) * 12 + Number(prev.slice(5, 7)) - 1 + delta;
                return isoMonthStart(Math.floor(index / 12), index % 12);
            });
        },
        [displayMode],
    );

    const handleToday = useCallback(() => {
        setDirection(todayIso >= currentDate ? 1 : -1);
        setCurrentDate(todayIso);
    }, [currentDate, todayIso]);

    const handleSelectHabit = (id: string) => {
        if (id === selectedHabitId) {
            setSelectedHabitId(null);
            return;
        }
        if (!shell.isWide) setMobileDetailMode("peek");
        setSelectedHabitId(id);
        setRailView("context");
    };

    const [searchParams, setSearchParams] = useSearchParams();
    useEffect(() => {
        const id = searchParams.get("routine");
        if (!id) return;
        setSelectedHabitId(id);
        setRailView("context");
        setSearchParams(
            (params) => {
                params.delete("routine");
                return params;
            },
            { replace: true },
        );
    }, [searchParams, setSearchParams, setRailView, setSelectedHabitId]);

    useArrowPeriods(handleNavigate);

    useRouteFocus({
        onFocusMatch: (params) => {
            if (params.focusKind === "habit" && params.focusId) setSelectedHabitId(params.focusId);
        },
    });

    const { heading, periodWord, phoneTitle, meta } = periodTitles(displayMode, weekDates, currentDate, todayIso);

    const setDisplay = (mode: DisplayMode) => {
        setDirection(0);
        setDisplayMode(mode);
    };

    const menu = (phone: boolean) => (
        <RoutinesMenu
            phone={phone}
            display={displayMode}
            onDisplayChange={setDisplay}
            show={viewMode}
            onShowChange={setViewMode}
            sort={routineSort}
            onSortChange={setRoutineSort}
            streaks={showStreaks}
            onStreaksChange={(value) => updateSettings.mutate({ tasks: { showStreaks: value } })}
        />
    );

    const todayBand = isCurrentPeriod && showsTodayBand(viewMode, displayMode, shell.isCompact);
    const lead = todayBand ? (
        <RoutineTodayBand
            habits={visibleHabits}
            today={todayIso}
            bloom={bloom}
            columns={!shell.isCompact}
            onOpen={handleSelectHabit}
        />
    ) : null;
    const empty = (
        <EmptyState
            variant={viewMode === "archived" ? "routines-archived" : "routines"}
            onAction={() => setIsCreateOpen(true)}
        />
    );
    const shared = {
        habits: visibleHabits,
        sort: routineSort,
        onSortChange: setRoutineSort,
        today: todayIso,
        showStreaks,
        bloom,
        selectedHabitId,
        onSelectHabit: handleSelectHabit,
        lead,
        empty,
    };

    return (
        <MainLayout
            requireAuth
            hideHeader
            hideContextualOrb
            sidePanel={
                <EditSidePanelRail ariaLabel="Resize routine detail panel">
                    {routineRailPanel(shell.isWide, selectedHabit, () => setSelectedHabitId(null))}
                </EditSidePanelRail>
            }
            sidePanelActive={Boolean(selectedHabit)}
            sidePanelLabel="Routine"
            onCloseSidePanel={() => setSelectedHabitId(null)}
        >
            <div className="flex h-full overflow-hidden">
                <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
                    <RoutinesHeader
                        shell={shell}
                        titles={{ heading, periodWord, phoneTitle }}
                        meta={meta}
                        isCurrentPeriod={isCurrentPeriod}
                        displayMode={displayMode}
                        onDisplayMode={setDisplay}
                        onNavigate={handleNavigate}
                        onToday={handleToday}
                        onAdd={() => setIsCreateOpen(true)}
                        menu={menu}
                    />

                    <div className="flex min-w-0 flex-1 flex-col overflow-hidden pt-4">
                        {routinesPeriod({
                            isLoading,
                            displayMode,
                            days,
                            today: todayIso,
                            shell,
                            todayBand,
                            direction,
                            bloom,
                            periodStart: range.start,
                            shared,
                            year: periodYear,
                            month: periodMonth,
                            weekStartsOn,
                        })}
                    </div>
                </div>

                <CreateHabitDialog open={isCreateOpen} onOpenChange={setIsCreateOpen} />

                {routineOverlay({
                    wide: shell.isWide,
                    habit: selectedHabit,
                    mode: mobileDetailMode,
                    onModeChange: setMobileDetailMode,
                    onClose: () => setSelectedHabitId(null),
                })}

                {shell.isLaptop ? (
                    <PeriodDock
                        unit={periodWord}
                        isCurrent={isCurrentPeriod}
                        onNavigate={handleNavigate}
                        onToday={handleToday}
                    />
                ) : null}
                <PeriodTodayPill
                    show={shell.isPhone && !isCurrentPeriod}
                    reducedMotion={reducedMotion}
                    onToday={handleToday}
                />
                {shell.isCompact ? (
                    <ContextualAddOrb directCapture directLabel="Add routine" onOpen={() => setIsCreateOpen(true)} />
                ) : null}
            </div>
        </MainLayout>
    );
}
