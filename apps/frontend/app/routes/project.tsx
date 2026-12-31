import { lazyDialog } from "../components/shared/lazy-named";
import { EditListDialog } from "../components/shared/EditListDialog";
import { ShareListSkeleton } from "../components/sharing/ShareListSkeleton";
import { InListContext } from "../components/tasks/TaskCard";
import { TaskRouteControls } from "../components/shared/TaskRouteControls";
import { useTaskIntelligence } from "../hooks/core/use-task-intelligence";
import { useTaskDetailSelection } from "../hooks/ui/use-task-detail-selection";
import { useState, useCallback, useMemo } from "react";
import { MainLayout } from "../components/layout/MainLayout";
import { ScrollAreaWrapper } from "../components/shared/ScrollAreaWrapper";
import { Pencil, Trash2, Repeat, Check, X, Plus, Columns3, FolderOpen, Users, LogOut } from "lucide-react";
import { useParams, useNavigate } from "react-router";
import { useProjects } from "../hooks/projects/use-projects";
import { useDeleteProject } from "../hooks/projects/use-delete-project";
import { useListAccess } from "../hooks/sharing/use-list-access";
import { ShareHeader } from "../components/sharing/ShareHeader";
import { ConfirmDanger } from "../components/shared/ConfirmDanger";
import { useLeaveList } from "../hooks/sharing/use-share-list";
import { useTasks } from "../hooks/tasks/use-tasks";
import { useHasPassed } from "../hooks/tasks/use-has-passed";
import { useTagFilter } from "../hooks/tags/use-tag-filter";
import { ActiveFilterBar } from "../components/shared/ActiveFilterBar";
import { useFocusViewStore } from "../stores/focus-view-store";
import { SectionedTaskList } from "../components/tasks/SectionedTaskList";
import { useSections } from "../hooks/sections/use-sections";
import { KanbanBoard } from "../components/kanban/KanbanBoard";
import { BoardSkeleton, TaskListSkeleton } from "../components/tasks/TaskListSkeleton";
import { AddTaskInput } from "../components/tasks/AddTaskInput";
import { PhoneTaskDetails, TaskDetailsRail } from "../components/shared/TaskDetailsPanels";
import { useSortMode } from "../hooks/ui/use-sort-mode";
import { sortTasks } from "../lib/utils/task/sort-tasks";
import { useEffortGuess } from "../hooks/tasks/use-effort-guess";
import { rankTasksForRoute } from "../lib/utils/ranking-reasons";
import { applyFocusView } from "@cadence/nlp/focus-views/apply";
import { resolveAccentColor } from "../lib/utils/color-resolver";
import { PageContent } from "../components/layout/PageLayout";
import { useRouteViewMode } from "../hooks/ui/use-route-view-mode";
import { useRouteFocus } from "../hooks/search/use-route-focus";
import { useKeyboardShortcuts } from "../hooks/core/use-keyboard-shortcuts";
import { useSectionNav } from "../hooks/ui/use-section-nav";
import { useShellMode } from "../hooks/ui/use-shell-mode";
import { useHabitsRange } from "../hooks/habits/use-habits";
import { useResolveHabit } from "../hooks/habits/use-resolve-habit";
import { addDays, type LocalDate } from "@cadence/domain/time";
import { dayOfInstant, nlpClock } from "../lib/utils/date-format";
import { useToday } from "../lib/utils/user-zone";
import { ContextualAddOrb } from "../components/shared/ContextualAddOrb";
import { ProjectSectionsSheet, ProjectTaskSheet, UNSECTIONED_ID } from "../components/tasks/ProjectSheets";

const ShareListDialog = lazyDialog(
    () => import("../components/sharing/ShareListDialog"),
    "ShareListDialog",
    ShareListSkeleton,
);

function LinkedHabitRow({
    habit,
    targetDate,
    onNavigate,
}: {
    habit: { id: string; title: string; targetTime?: string | null };
    targetDate: string;
    onNavigate: () => void;
}) {
    const resolveHabit = useResolveHabit(habit.id);
    const isResolving = resolveHabit.isPending;

    return (
        <div className="flex items-center gap-3 py-2.5 group">
            <button
                type="button"
                disabled={isResolving}
                onClick={(e) => {
                    e.stopPropagation();
                    if (!isResolving) resolveHabit.mutate({ targetDate, status: "COMPLETED" });
                }}
                aria-label={isResolving ? "Completing routine" : `Mark ${habit.title} complete`}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-moonlit/30 text-moonlit/70 transition-colors hover:border-moonlit hover:text-moonlit disabled:cursor-wait lg:h-6 lg:w-6"
            >
                {isResolving ? (
                    <span className="h-2 w-2 rounded-full bg-moonlit/70" />
                ) : (
                    <Check size={12} className="opacity-0 group-hover:opacity-100 transition-opacity" />
                )}
            </button>
            <button
                type="button"
                onClick={onNavigate}
                className="flex-1 truncate text-[14px] font-medium text-twilight-text text-left hover:text-moonlit transition-colors"
            >
                {habit.title}
            </button>
            {habit.targetTime && <span className="text-[12px] text-twilight-text-muted">{habit.targetTime}</span>}
        </div>
    );
}

type Project = NonNullable<ReturnType<typeof useProjects>["data"]>[number];
type ListAccess = ReturnType<typeof useListAccess>;
type ListTasks = NonNullable<ReturnType<typeof useTasks>["data"]>;

function listNotFound(navigate: ReturnType<typeof useNavigate>) {
    return (
        <MainLayout requireAuth pageTitle="List not found">
            <PageContent width="default">
                <div className="flex flex-col items-center justify-center py-24 px-4 text-center">
                    <div className="w-16 h-16 rounded-full bg-twilight-surface ring-1 ring-twilight-border flex items-center justify-center mb-6">
                        <X size={24} className="text-twilight-text-muted" />
                    </div>
                    <h3 className="text-lg font-medium text-twilight-text mb-2">List not found</h3>
                    <p className="text-twilight-text-muted text-sm max-w-sm mb-6">
                        This list may have been deleted or the link is incorrect.
                    </p>
                    <button
                        type="button"
                        onClick={() => void navigate("/")}
                        className="px-5 py-2.5 rounded-2xl text-sm font-medium bg-accent-primary/20 text-accent-primary hover:bg-accent-primary/30 transition-colors"
                    >
                        Go to Capture
                    </button>
                </div>
            </PageContent>
        </MainLayout>
    );
}

function ProjectDialogs({
    project,
    access,
    shareOpen,
    setShareOpen,
    leaveOpen,
    setLeaveOpen,
    onLeave,
    renameOpen,
    setRenameOpen,
}: {
    project: Project;
    access: ListAccess;
    shareOpen: boolean;
    setShareOpen: (open: boolean) => void;
    leaveOpen: boolean;
    setLeaveOpen: (open: boolean) => void;
    onLeave: () => void;
    renameOpen: boolean;
    setRenameOpen: (open: boolean) => void;
}) {
    return (
        <>
            <ShareListDialog project={project} open={shareOpen} onOpenChange={setShareOpen} />
            {!access.isOwner && (
                <ConfirmDanger
                    open={leaveOpen}
                    onOpenChange={setLeaveOpen}
                    trigger={<span hidden />}
                    title={`Leave ${project.name}?`}
                    description="You lose this list and its tasks. You can only come back with a new link."
                    confirmLabel="Leave list"
                    onConfirm={onLeave}
                />
            )}
            {access.isOwner && (
                <EditListDialog
                    open={renameOpen}
                    onOpenChange={setRenameOpen}
                    list={{
                        id: project.id,
                        name: project.name,
                        colorAccent: project.colorAccent ?? "luminous-amber",
                        emoji: project.emoji,
                    }}
                />
            )}
        </>
    );
}

function listActions(
    access: ListAccess,
    on: {
        newTask: () => void;
        newTaskCompact: () => void;
        addSection: () => void;
        sectionsCompact: () => void;
        share: () => void;
        rename: () => void;
        remove: () => void;
        leave: () => void;
    },
) {
    return [
        ...(access.canEdit
            ? [
                  { label: "New task", icon: Plus, onSelect: on.newTask, compact: { onSelect: on.newTaskCompact } },
                  {
                      label: "Add section",
                      icon: Columns3,
                      onSelect: on.addSection,
                      compact: { label: "Sections", onSelect: on.sectionsCompact },
                  },
              ]
            : []),
        ...(access.isOwner
            ? [
                  { label: "Share…", icon: Users, onSelect: on.share },
                  {
                      label: "Rename / Edit list",
                      icon: Pencil,
                      onSelect: on.rename,
                      compact: { label: "Rename / edit list" },
                  },
                  { label: "Delete list", icon: Trash2, onSelect: on.remove, danger: true },
              ]
            : [
                  { label: "People", icon: Users, onSelect: on.share },
                  { label: "Leave list", icon: LogOut, onSelect: on.leave, danger: true },
              ]),
    ];
}

function projectShellHeader(project: Project | undefined, title: string) {
    return {
        title,
        icon: project?.emoji ? (
            <span className="text-xl leading-none">{project.emoji}</span>
        ) : (
            <FolderOpen size={18} aria-hidden="true" />
        ),
        accentColor: project ? resolveAccentColor(project.colorAccent) : "var(--accent-primary)",
    };
}

function boardBody(isLoading: boolean, board: React.ComponentProps<typeof KanbanBoard>) {
    return isLoading ? (
        <BoardSkeleton />
    ) : (
        <InListContext value>
            <KanbanBoard {...board} />
        </InListContext>
    );
}

function sectionedBody(
    isLoading: boolean,
    hasSections: boolean,
    projectName: string | undefined,
    list: React.ComponentProps<typeof SectionedTaskList>,
) {
    if (isLoading) return <TaskListSkeleton />;
    if (list.tasks.length || hasSections)
        return (
            <InListContext value>
                <SectionedTaskList {...list} />
            </InListContext>
        );
    return (
        <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
            <div className="w-16 h-16 rounded-full bg-twilight-surface ring-1 ring-twilight-border flex items-center justify-center mb-6">
                <FolderOpen size={24} className="text-twilight-text-muted" />
            </div>
            <h3 className="text-lg font-medium text-twilight-text mb-2">No tasks in this list</h3>
            <p className="text-twilight-text-muted text-sm max-w-sm">
                Add some tasks to get started with {projectName || "this list"}.
            </p>
        </div>
    );
}

function linkedRoutines(
    habits: NonNullable<ReturnType<typeof useHabitsRange>["data"]>,
    todayISO: LocalDate,
    onNavigate: () => void,
) {
    if (habits.length === 0) return false;
    return (
        <div className="mt-8 rounded-[28px] border border-moonlit/20 bg-moonlit/[0.04] px-5 py-5">
            <div className="mb-3 inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-moonlit/90">
                <Repeat size={11} aria-hidden="true" />
                <span>Routines linked to this list</span>
            </div>
            <div className="flex flex-col divide-y divide-moonlit/10">
                {habits.map((habit) => {
                    const pendingLog = habit.logs?.find((l) => l.status === "PENDING" && l.targetDate <= todayISO);
                    return (
                        <LinkedHabitRow
                            key={habit.id}
                            habit={habit}
                            targetDate={pendingLog?.targetDate ?? todayISO}
                            onNavigate={onNavigate}
                        />
                    );
                })}
            </div>
        </div>
    );
}

function compactSheets({
    compact,
    projectId,
    project,
    canEdit,
    tasks,
    addOpen,
    setAddOpen,
    sectionId,
    setSectionId,
    sectionsFocus,
    setSectionsFocus,
}: {
    compact: boolean;
    projectId: string | undefined;
    project: Project | undefined;
    canEdit: boolean;
    tasks: ListTasks | undefined;
    addOpen: boolean;
    setAddOpen: (open: boolean) => void;
    sectionId: string;
    setSectionId: (id: string) => void;
    sectionsFocus: string | null;
    setSectionsFocus: (focus: string | null) => void;
}) {
    if (!compact || !projectId || !project || !canEdit) return null;
    return (
        <>
            <ContextualAddOrb directCapture directLabel="Add task" onOpen={() => setAddOpen(true)} />
            <ProjectTaskSheet
                open={addOpen}
                onClose={() => setAddOpen(false)}
                projectId={projectId}
                projectName={project.name}
                tasks={tasks ?? []}
                sectionId={sectionId}
                onSectionChange={setSectionId}
            />
            <ProjectSectionsSheet
                open={sectionsFocus !== null}
                onClose={() => setSectionsFocus(null)}
                focus={sectionsFocus}
                projectId={projectId}
                tasks={tasks ?? []}
            />
        </>
    );
}

function projectHeader({
    project,
    projectId,
    access,
    view,
    setView,
    sortMode,
    setSortMode,
    onShare,
    actions,
}: {
    project: Project | undefined;
    projectId: string | undefined;
    access: ListAccess;
    view: React.ComponentProps<typeof TaskRouteControls>["view"];
    setView: React.ComponentProps<typeof TaskRouteControls>["onViewChange"];
    sortMode: React.ComponentProps<typeof TaskRouteControls>["sortMode"];
    setSortMode: React.ComponentProps<typeof TaskRouteControls>["onSortModeChange"];
    onShare: () => void;
    actions: Parameters<typeof listActions>[1];
}) {
    if (!project) return undefined;
    return (
        <>
            {(access.isShared || access.isOwner) && <ShareHeader project={project} onOpen={onShare} />}
            <TaskRouteControls
                routeKey={`project:${projectId ?? "unknown"}`}
                title={project.name}
                view={view}
                onViewChange={setView}
                sortMode={sortMode}
                onSortModeChange={setSortMode}
                actionsLabel="List"
                actions={listActions(access, actions)}
            />
        </>
    );
}

function listContent({
    view,
    isLoading,
    tasks,
    projectId,
    projectName,
    compact,
    canEdit,
    selectedTaskId,
    onSelectTask,
    activeSectionId,
    onActiveSectionChange,
    setSectionsFocus,
    hideEmptySections,
    hasSections,
    rationaleByTaskId,
    dueLinkedHabits,
    todayISO,
    onOpenRoutines,
}: {
    view: string;
    isLoading: boolean;
    tasks: ListTasks | undefined;
    projectId: string | undefined;
    projectName: string | undefined;
    compact: boolean;
    canEdit: boolean;
    selectedTaskId: React.ComponentProps<typeof KanbanBoard>["selectedTaskId"];
    onSelectTask: React.ComponentProps<typeof KanbanBoard>["onSelectTask"];
    activeSectionId: string;
    onActiveSectionChange: (id: string) => void;
    setSectionsFocus: (focus: string) => void;
    hideEmptySections: boolean;
    hasSections: boolean;
    rationaleByTaskId: Record<string, string | null>;
    dueLinkedHabits: Parameters<typeof linkedRoutines>[0];
    todayISO: LocalDate;
    onOpenRoutines: () => void;
}) {
    if (view === "kanban") {
        return (
            <div className="flex-1 min-h-0 min-w-0 flex flex-col">
                {boardBody(isLoading, {
                    tasks: tasks ?? [],
                    projectId,
                    selectedTaskId,
                    onSelectTask,
                    activeSectionId,
                    onActiveSectionChange,
                    onManageSections: canEdit ? () => setSectionsFocus("") : undefined,
                    hideEmptySections,
                })}
            </div>
        );
    }
    return (
        <ScrollAreaWrapper>
            <PageContent width="default">
                {projectId && !compact && canEdit && (
                    <div className="mb-4">
                        <AddTaskInput projectId={projectId} tasks={tasks ?? []} />
                    </div>
                )}

                {sectionedBody(isLoading, hasSections, projectName, {
                    tasks: tasks ?? [],
                    projectId,
                    selectedTaskId,
                    onSelectTask,
                    rationaleByTaskId,
                    onManageSections: setSectionsFocus,
                    hideEmptySections,
                })}

                {linkedRoutines(dueLinkedHabits, todayISO, onOpenRoutines)}
            </PageContent>
        </ScrollAreaWrapper>
    );
}

export default function ProjectView() {
    const { projectId } = useParams();
    const guessOf = useEffortGuess();
    const navigate = useNavigate();
    const { data: projects } = useProjects();
    const deleteProject = useDeleteProject();
    const shell = useShellMode();
    const { view, setView } = useRouteViewMode("project");
    const selection = useTaskDetailSelection();
    const { selectedTaskId, setSelectedTaskId, handleSelectTask } = selection;

    const [renameOpen, setRenameOpen] = useState(false);
    const [shareOpen, setShareOpen] = useState(false);
    const [leaveOpen, setLeaveOpen] = useState(false);
    const leaveList = useLeaveList();
    const [addOpen, setAddOpen] = useState(false);
    const [sectionsFocus, setSectionsFocus] = useState<string | null>(null);
    const { data: sections = [] } = useSections(projectId);
    const [activeSectionId, setActiveSectionId] = useState(UNSECTIONED_ID);

    const project = projects?.find((p) => p.id === projectId);
    const access = useListAccess(projectId);

    const { data: rawTasks, isLoading } = useTasks({ projectId, state: "ACTIVE" });
    const { activeTagId } = useTagFilter();
    const activeDefinition = useFocusViewStore((state) => state.activeDefinition);
    const { intelligenceEnabled, focusViewsEnabled } = useTaskIntelligence();
    const { sortMode, setSortMode } = useSortMode(`project:${projectId}`);

    useRouteFocus();

    const { onNextSection, onPrevSection } = useSectionNav();
    useKeyboardShortcuts({ onNextSection, onPrevSection });

    const todayISO = useToday();
    const weekAgoISO = addDays(todayISO, -7);
    const { data: allHabits = [] } = useHabitsRange({ start: weekAgoISO, end: todayISO });
    const linkedHabits = useMemo(
        () => allHabits.filter((h) => h.projectId === projectId && !h.archived),
        [allHabits, projectId],
    );
    const dueLinkedHabits = useMemo(
        () => linkedHabits.filter((h) => h.logs?.some((l) => l.status === "PENDING" && l.targetDate <= todayISO)),
        [linkedHabits, todayISO],
    );

    const passed = useHasPassed();
    const { tasks, rationaleByTaskId } = useMemo(() => {
        let filtered = (rawTasks ?? []).filter((t) => !passed(t));
        if (activeTagId) filtered = filtered.filter((t) => t.tagIds.includes(activeTagId));
        if (activeDefinition && intelligenceEnabled && focusViewsEnabled) {
            filtered = applyFocusView(filtered, activeDefinition, {
                clock: { ...nlpClock(), today: todayISO },
                dayOf: dayOfInstant,
            });
        }
        if (intelligenceEnabled && sortMode === "smart") return rankTasksForRoute(filtered, "project", guessOf);
        return { tasks: sortTasks(filtered, sortMode), rationaleByTaskId: {} };
    }, [
        rawTasks,
        passed,
        activeTagId,
        sortMode,
        activeDefinition,
        intelligenceEnabled,
        focusViewsEnabled,
        todayISO,
        guessOf,
    ]);

    const handleRenameOpen = () => setRenameOpen(true);

    const handleDelete = () => {
        if (!projectId) return;
        deleteProject.mutate({ id: projectId, name: project?.name ?? "list" });
        navigate("/");
    };

    const focusAddTask = useCallback(() => {
        const input = document.querySelector<HTMLInputElement>("[data-add-task-input]");
        if (input) {
            input.scrollIntoView({ behavior: "smooth", block: "center" });
            requestAnimationFrame(() => input.focus());
        }
    }, []);

    const triggerAddSection = useCallback(() => {
        const btn = document.querySelector<HTMLButtonElement>("[data-add-section-trigger]");
        if (btn) {
            btn.scrollIntoView({ behavior: "smooth", block: "center" });
            requestAnimationFrame(() => btn.click());
        }
    }, []);

    const sidePanel = (
        <TaskDetailsRail selection={selection} ariaLabel="Resize task panel" minWidth={300} maxWidth={500} />
    );

    if (projects && !project) return listNotFound(navigate);

    const title = project?.name ?? "List";

    return (
        <>
            {project && (
                <ProjectDialogs
                    project={project}
                    access={access}
                    shareOpen={shareOpen}
                    setShareOpen={setShareOpen}
                    leaveOpen={leaveOpen}
                    setLeaveOpen={setLeaveOpen}
                    onLeave={() => leaveList.mutate({ listId: project.id, name: project.name })}
                    renameOpen={renameOpen}
                    setRenameOpen={setRenameOpen}
                />
            )}

            <MainLayout
                requireAuth
                hideContextualOrb={shell.isCompact}
                sidePanel={sidePanel}
                sidePanelActive={Boolean(selectedTaskId)}
                onCloseSidePanel={() => setSelectedTaskId(null)}
                sidePanelLabel="Task"
                compactHeaderRightInline
                headerRight={projectHeader({
                    project,
                    projectId,
                    access,
                    view,
                    setView,
                    sortMode,
                    setSortMode,
                    onShare: () => setShareOpen(true),
                    actions: {
                        newTask: focusAddTask,
                        newTaskCompact: () => setAddOpen(true),
                        addSection: triggerAddSection,
                        sectionsCompact: () => setSectionsFocus(""),
                        share: () => setShareOpen(true),
                        rename: handleRenameOpen,
                        remove: handleDelete,
                        leave: () => setLeaveOpen(true),
                    },
                })}
                pageTitle={title}
                shellHeader={projectShellHeader(project, title)}
            >
                <PageContent width="default" className="empty:hidden">
                    <ActiveFilterBar placement="body" />
                </PageContent>
                {listContent({
                    view,
                    isLoading,
                    tasks,
                    projectId,
                    projectName: project?.name,
                    compact: shell.isCompact,
                    canEdit: access.canEdit,
                    selectedTaskId,
                    onSelectTask: handleSelectTask,
                    activeSectionId,
                    onActiveSectionChange: setActiveSectionId,
                    setSectionsFocus,
                    hideEmptySections: !!activeTagId,
                    hasSections: sections.length > 0,
                    rationaleByTaskId,
                    dueLinkedHabits,
                    todayISO,
                    onOpenRoutines: () => void navigate("/routines"),
                })}

                {compactSheets({
                    compact: shell.isCompact,
                    projectId,
                    project,
                    canEdit: access.canEdit,
                    tasks: rawTasks,
                    addOpen,
                    setAddOpen,
                    sectionId: activeSectionId,
                    setSectionId: setActiveSectionId,
                    sectionsFocus,
                    setSectionsFocus,
                })}
            </MainLayout>

            <PhoneTaskDetails selection={selection} ariaLabel="List task details" />
        </>
    );
}
