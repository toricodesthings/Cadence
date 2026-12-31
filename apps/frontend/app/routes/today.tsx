import { TaskRouteControls, useTaskRouteControls } from "../components/shared/TaskRouteControls";
import { EmptyState } from "../components/tasks/EmptyState";
import { useTaskIntelligence } from "../hooks/core/use-task-intelligence";
import { useHasPassed } from "../hooks/tasks/use-has-passed";
import { useTaskDetailSelection } from "../hooks/ui/use-task-detail-selection";
import { useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { DayEventRows } from "../components/events/DayEventRows";
export { RouteErrorBoundary as ErrorBoundary } from "../components/shared/RouteErrorBoundary";
import { Inbox, Flame, CalendarClock, CalendarRange, Sun } from "lucide-react";
import { MainLayout } from "../components/layout/MainLayout";
import { EyeToggle } from "../components/shared/EyeToggle";
import { RoutineAgendaList, routineAgendaItems } from "../components/shared/RoutineAgendaRow";
import { BucketedRouteBody } from "../components/shared/BucketedCollectionView";
import { PhoneTaskDetails, taskDetailsRailProps } from "../components/shared/TaskDetailsPanels";
import { DaySpine, SpinePeek, SpineTimeline, type SpineItem } from "../components/today/DaySpine";
import { FitDayPreview } from "../components/today/FitDayPreview";
import { UtilitySheet } from "../components/shared/UtilitySheet";
import { fitTodayReason, useFitDay } from "../hooks/tasks/use-fit-day";
import type { FitDayResult } from "@cadence/domain/fit-day";
import { TaskList } from "../components/tasks/TaskList";
import { PageContent } from "../components/layout/PageLayout";
import { useTasks } from "../hooks/tasks/use-tasks";
import { useHabitsRange } from "../hooks/habits/use-habits";
import { useResolveHabit } from "../hooks/habits/use-resolve-habit";
import { useShellMode } from "../hooks/ui/use-shell-mode";
import { useDeviceFlag } from "../hooks/ui/use-device-flag";
import { useRouteFocus, buildFocusSearchParams } from "../hooks/search/use-route-focus";
import { useKeyboardShortcuts } from "../hooks/core/use-keyboard-shortcuts";
import { useSectionNav } from "../hooks/ui/use-section-nav";
import { useTagFilter } from "../hooks/tags/use-tag-filter";
import { ActiveFilterBar } from "../components/shared/ActiveFilterBar";
import { useFocusViewStore } from "../stores/focus-view-store";
import { atLocal, wallTimeOf, type LocalDate } from "@cadence/domain/time";
import { dayOfInstant, nlpClock } from "../lib/utils/date-format";
import { getUserZone, useToday } from "../lib/utils/user-zone";
import {
    getPassiveTimetableOccurrenceAnchor,
    getTaskTimelineAnchor,
    isPassiveTimetableTask,
} from "../lib/utils/task/task-scheduling";
import { sortTasks } from "../lib/utils/task/sort-tasks";
import { useEffortGuess } from "../hooks/tasks/use-effort-guess";
import { rankTasksForRoute } from "../lib/utils/ranking-reasons";
import { applyFocusView } from "@cadence/nlp/focus-views/apply";
import { usePersonalEvents } from "../hooks/calendar/use-personal-events";
import type { Task } from "@cadence/contracts/task";

const ROUTINES_STORAGE_KEY = "cadence-today-hide-routines";
const FIXED_STORAGE_KEY = "cadence-today-hide-fixed-column";

function useTodayData(todayISO: LocalDate, activeTagId: string | null) {
    const { data: tasks = [], isLoading: tasksLoading } = useTasks({
        state: "ACTIVE",
        effectiveOnOrBeforeDate: todayISO,
    });
    const { data: habits = [], isLoading: habitsLoading } = useHabitsRange({
        start: todayISO,
        end: todayISO,
        enabled: !activeTagId,
    });
    const isLoading = tasksLoading || (!activeTagId && habitsLoading);
    return { tasks, habits, isLoading };
}

function fixedSections({
    items,
    hidden,
    compact,
    onToggle,
    onOpen,
}: {
    items: SpineItem[];
    hidden: boolean;
    compact: boolean;
    onToggle: () => void;
    onOpen: (item: SpineItem) => void;
}) {
    if (items.length === 0) return [];
    const toggleLabel = hidden ? `Show ${items.length} fixed` : "Hide Fixed";
    return [
        {
            key: "fixed",
            title: "Fixed",
            icon: CalendarClock,
            accentClass: "text-moonlit",
            count: items.length,
            lineTint: "var(--color-moonlit)",
            listFold: { open: !hidden, toggle: onToggle },
            foldedPeek: <SpinePeek items={items} onOpen={onToggle} />,
            boardHeaderAction: compact ? undefined : (
                <EyeToggle hidden={hidden} label={toggleLabel} onToggle={onToggle} />
            ),
            boardCollapsed: !compact && hidden,
            onBoardExpand: onToggle,
            listContent: <DaySpine items={items} onOpen={onOpen} />,
            boardContent: <SpineTimeline items={items} onOpen={onOpen} />,
        },
    ];
}

function routineSections({
    total,
    open,
    hidden,
    compact,
    onToggle,
    renderRoutines,
}: {
    total: number;
    open: number;
    hidden: boolean;
    compact: boolean;
    onToggle: () => void;
    renderRoutines: () => ReactNode;
}) {
    if (total === 0) return [];
    const collapsed = !compact && hidden;
    const toggleLabel = hidden ? `Show ${total} routines` : "Hide routines";
    return [
        {
            key: "routines",
            title: "Routines",
            icon: Flame,
            accentClass: "text-moonlit",
            count: collapsed ? total : open,
            boardHeaderAction: compact ? undefined : (
                <EyeToggle hidden={hidden} label={toggleLabel} onToggle={onToggle} />
            ),
            lineTint: "var(--color-moonlit)",
            listFold: { open: !hidden, toggle: onToggle },
            boardCollapsed: collapsed,
            onBoardExpand: onToggle,
            listContent: renderRoutines(),
            boardContent: renderRoutines(),
        },
    ];
}

function inlineFit(compact: boolean, preview: ReactNode) {
    if (compact || !preview) return null;
    return (
        <section
            aria-labelledby="fit-today-heading"
            className="surface-card mb-4 flex flex-col gap-3 rounded-[24px] p-4"
        >
            <h2 id="fit-today-heading" className="font-display text-base font-semibold text-twilight-text">
                Fit into today’s gaps
            </h2>
            {preview}
        </section>
    );
}

function fitSheet(compact: boolean, open: boolean, onClose: () => void, preview: ReactNode) {
    if (!compact) return null;
    return (
        <UtilitySheet title="Fit into today’s gaps" fit open={open} onClose={onClose}>
            {preview ?? <span />}
        </UtilitySheet>
    );
}

export default function TodayRoute() {
    const shell = useShellMode();
    const guessOf = useEffortGuess();
    const navigate = useNavigate();
    const selection = useTaskDetailSelection();
    const { selectedTaskId, handleSelectTask } = selection;
    const { view, sortMode, controlProps } = useTaskRouteControls("today", "Today controls", selection);

    const [hideRoutines, setHideRoutines] = useDeviceFlag(ROUTINES_STORAGE_KEY);
    const [hideFixed, setHideFixed] = useDeviceFlag(FIXED_STORAGE_KEY);
    const toggleRoutines = () => setHideRoutines(!hideRoutines);
    const toggleFixed = () => setHideFixed(!hideFixed);
    const resolveHabit = useResolveHabit();
    const todayISO = useToday();
    const { activeTagId } = useTagFilter();
    const activeDefinition = useFocusViewStore((state) => state.activeDefinition);
    const { intelligenceEnabled, focusViewsEnabled } = useTaskIntelligence();

    const personalEvents = usePersonalEvents(Number(todayISO.slice(0, 4)));
    const todayEvents = personalEvents.enabled ? personalEvents.getEventsForDate(todayISO) : [];
    const todayDayEvents = todayEvents.map((evt) => ({ ...evt, dateStr: todayISO }));

    useRouteFocus();

    const { onNextSection, onPrevSection } = useSectionNav();
    useKeyboardShortcuts({ onNextSection, onPrevSection });

    const { tasks, habits, isLoading } = useTodayData(todayISO, activeTagId);

    const filteredTasks = useMemo(() => {
        let result = activeTagId ? tasks.filter((task) => task.tagIds?.includes(activeTagId)) : tasks;
        if (activeDefinition && intelligenceEnabled && focusViewsEnabled) {
            result = applyFocusView(result, activeDefinition, {
                clock: { ...nlpClock(), today: todayISO },
                dayOf: dayOfInstant,
            });
        }
        return result;
    }, [activeTagId, tasks, activeDefinition, intelligenceEnabled, focusViewsEnabled, todayISO]);

    const passed = useHasPassed();
    const grouped = useMemo(() => {
        const stillOpen: Task[] = [];
        const today: Task[] = [];
        const fixed: Task[] = [];

        for (const task of filteredTasks) {
            const anchor = getTaskTimelineAnchor(task);
            if (!anchor) continue;
            if (isPassiveTimetableTask(task)) {
                if (anchor === todayISO && !passed(task)) fixed.push(task);
                continue;
            }
            if (anchor < todayISO) stillOpen.push(task);
            if (anchor === todayISO) today.push(task);
        }

        const routines = routineAgendaItems(activeTagId ? [] : habits, todayISO);

        const useRanking = intelligenceEnabled && sortMode === "smart";
        const rationaleByTaskId: Record<string, string | null> = {};

        const sortBucket = (bucket: Task[]): Task[] => {
            if (!useRanking) return sortTasks(bucket, sortMode);
            const ranked = rankTasksForRoute(bucket, "today", guessOf);
            Object.assign(rationaleByTaskId, ranked.rationaleByTaskId);
            return ranked.tasks;
        };

        return {
            stillOpen: sortBucket(stillOpen),
            today: sortBucket(today),
            fixed,
            routinesOpen: routines.filter((routine) => !routine.done),
            routinesDone: routines.filter((routine) => routine.done),
            rationaleByTaskId,
        };
    }, [activeTagId, filteredTasks, passed, habits, todayISO, sortMode, intelligenceEnabled, guessOf]);

    const spineItems = useMemo<SpineItem[]>(() => {
        const items: SpineItem[] = [];
        for (const task of grouped.fixed) {
            const occurrence = getPassiveTimetableOccurrenceAnchor(task, todayISO);
            if (!occurrence || !task.scheduledStart) continue;
            const zone = task.zone ?? getUserZone();
            const start = new Date(atLocal(occurrence, wallTimeOf(task.scheduledStart, zone), zone));
            const durationMs = task.scheduledEnd ? Date.parse(task.scheduledEnd) - Date.parse(task.scheduledStart) : 0;
            items.push({
                id: task.id,
                title: task.title,
                start,
                end: durationMs > 0 ? new Date(start.getTime() + durationMs) : null,
            });
        }
        return items;
    }, [grouped, todayISO]);

    const fit = useFitDay(todayISO);
    const fitTasks = useMemo(() => [...grouped.stillOpen, ...grouped.today], [grouped]);
    const fitReason = fitTodayReason(fit, fitTasks);
    const [fitDraft, setFitDraft] = useState<FitDayResult | null | false>(false);
    const fitPreview =
        fitDraft === false ? null : (
            <FitDayPreview
                day={todayISO}
                fit={fit}
                initial={fitDraft}
                ordered={fitTasks}
                onDone={() => setFitDraft(false)}
            />
        );

    const openRoutine = (habitId: string) => {
        navigate(`/routines?${buildFocusSearchParams({ focusKind: "habit", focusId: habitId })}`);
    };

    const openSpineItem = (item: SpineItem) => handleSelectTask(item.id);

    const routinesCount = grouped.routinesOpen.length + grouped.routinesDone.length;

    const headerRight = (
        <TaskRouteControls
            {...controlProps}
            actions={[
                {
                    label: "Fit into today's gaps",
                    icon: CalendarRange,
                    onSelect: () => setFitDraft(fit.ready ? fit.plan(fitTasks) : null),
                    disabledReason: fitReason ?? undefined,
                },
            ]}
        />
    );

    const totalVisible = grouped.stillOpen.length + grouped.today.length + grouped.fixed.length + routinesCount;

    const renderTaskBucket = (tasks: Task[], cardVariant?: "list" | "board") => {
        if (tasks.length > 0) {
            return (
                <TaskList
                    tasks={tasks}
                    selectedTaskId={selectedTaskId}
                    onSelectTask={handleSelectTask}
                    rationaleByTaskId={grouped.rationaleByTaskId}
                    reorderable={false}
                    {...(cardVariant ? { cardVariant } : {})}
                />
            );
        }

        return <EmptyState variant="today" compact />;
    };

    const renderRoutines = () => {
        return (
            <RoutineAgendaList
                items={[...grouped.routinesOpen, ...grouped.routinesDone]}
                onOpen={openRoutine}
                onComplete={(item) =>
                    resolveHabit.mutateAsync({
                        habitId: item.habitId,
                        targetDate: todayISO,
                        status: item.done ? "PENDING" : "COMPLETED",
                    })
                }
            />
        );
    };

    const sections = [
        ...fixedSections({
            items: spineItems,
            hidden: hideFixed,
            compact: shell.isCompact,
            onToggle: toggleFixed,
            onOpen: openSpineItem,
        }),
        ...(grouped.stillOpen.length > 0
            ? [
                  {
                      key: "still-open",
                      title: "Still open",
                      icon: Inbox,
                      accentClass: "text-twilight-text-soft",
                      count: grouped.stillOpen.length,
                      listContent: renderTaskBucket(grouped.stillOpen),
                      boardContent: renderTaskBucket(grouped.stillOpen, "board"),
                  },
              ]
            : []),
        {
            key: "today",
            title: "Today",
            icon: Sun,
            accentClass: "text-accent-primary",
            count: grouped.today.length,
            description: todayEvents.length > 0 ? <DayEventRows events={todayDayEvents} /> : undefined,
            listContent: renderTaskBucket(grouped.today, undefined),
            boardContent: (
                <>
                    <DayEventRows events={todayDayEvents} className="mb-2.5" />
                    {renderTaskBucket(grouped.today, "board")}
                </>
            ),
        },
        ...routineSections({
            total: routinesCount,
            open: grouped.routinesOpen.length,
            hidden: hideRoutines,
            compact: shell.isCompact,
            onToggle: toggleRoutines,
            renderRoutines,
        }),
    ];

    return (
        <MainLayout
            requireAuth
            {...taskDetailsRailProps(selection, "Resize today sidebar")}
            headerRight={headerRight}
            compactHeaderRightInline
            shellHeader={{
                title: "Today",
                icon: <Sun size={18} aria-hidden="true" />,
                accentColor: "var(--accent-nav-today, var(--accent-primary))",
            }}
        >
            <PageContent width="default" className="shrink-0 pb-0 empty:hidden">
                <ActiveFilterBar placement="body" />
                {inlineFit(shell.isCompact, fitPreview)}
                {!isLoading && totalVisible === 0 ? <DayEventRows events={todayDayEvents} className="pb-2" /> : null}
            </PageContent>
            <BucketedRouteBody
                view={view}
                sections={sections}
                isLoading={isLoading}
                isEmpty={totalVisible === 0}
                empty="today"
            />

            {fitSheet(shell.isCompact, fitDraft !== false, () => setFitDraft(false), fitPreview)}

            <PhoneTaskDetails selection={selection} ariaLabel="Today details" />
        </MainLayout>
    );
}
