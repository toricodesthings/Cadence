import { TaskMetadata } from "./TaskMetadata";
import { takerLabel } from "./TaskContextMenu";
import React, { useState, useEffect, useRef, lazy, Suspense } from "react";
import {
    Calendar,
    Bell,
    Tag,
    FolderOpen,
    Pin,
    Repeat,
    CalendarRange,
    Trash2,
    SlidersHorizontal,
    CircleDot,
    EyeOff,
    Clock,
    Columns3,
    ListChecks,
    StickyNote,
    Hand,
    Undo2,
    type LucideIcon,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Reveal } from "../shared/Reveal";
import { planningOn, resolveMode } from "@cadence/contracts/memory";
import { useTask } from "../../hooks/tasks/use-tasks";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import { useEffortGuess } from "../../hooks/tasks/use-effort-guess";
import { EffortSuggestionRow } from "./TaskWeightFields";
import { useUpdateTask } from "../../hooks/tasks/use-update-task";
import { useArchiveTask } from "../../hooks/tasks/use-archive-task";
import { useEditableProjects } from "../../hooks/projects/use-own-projects";
import { useMoveToSharedGuard } from "../sharing/MoveToSharedConfirm";
import { useTaskAccess } from "../../hooks/sharing/use-list-access";
import { usePersonInList } from "../../hooks/sharing/use-list-people";
import { useAuthState } from "../../hooks/auth/use-auth-state";
import { PersonAvatar } from "../sharing/PersonAvatar";
import { TaskReminderRow } from "./TaskReminderRow";
import { useSections } from "../../hooks/sections/use-sections";
import { useDebouncedCallback } from "../../hooks/core/use-debounced-callback";
import { useSettings } from "../../hooks/core/use-settings";
import { useSubtasks } from "../../hooks/tasks/use-subtasks";
import { useTaskNote } from "../../hooks/tasks/use-task-note";
import { DeadlinePickerPopover } from "./DeadlinePickerPopover";
import { TagField } from "./TagField";
import { useAddTaskTag, useRemoveTaskTag } from "../../hooks/tags/use-task-tags";
import { SubtaskList } from "./SubtaskList";
import { TaskCheckbox } from "./TaskCheckbox";
import { TaskViewPanel } from "./TaskViewPanel";
import { TakesRow, hasTakesRow } from "./TakesRow";
import { FindTimeButton } from "./FindTimeButton";
import { useTaskDetailIntentStore } from "../../stores/task-detail-intent-store";
import { TookRow } from "./TookRow";
import { TimetableBlockEditor } from "./TimetableBlockEditor";
import { RepeatKindPicker } from "../shared/RepeatKindPicker";
import { getTaskRepeatKind, useConvertRepeat } from "../../hooks/habits/use-convert-repeat";
import { DatePicker } from "../shared/DatePicker";
import { Button } from "../primitives/Button";
import { Switch } from "../primitives/Switch";
import { DetailPanelSkeleton, TaskNoteSkeleton } from "../shared/DetailPanelSkeleton";
import { formatShortDate } from "../../lib/utils/date-format";
import { PRIORITY_CONFIG } from "../../lib/constants/priority";
import {
    CHIP_ACTIVE,
    CHIP_BASE,
    CHIP_IDLE,
    EFFORT_ICON,
    EFFORT_OPTIONS,
    PRIORITY_ICON,
    PRIORITY_OPTIONS,
} from "./task-choice-options";
import {
    getTaskRecurrenceSummary,
    getTaskScheduleSummary,
    getTaskSeriesId,
    isPassiveTimetableTask,
    isRecurringTask,
    scheduleFieldLabelOf,
} from "../../lib/utils/task/task-scheduling";
import type { EffortLevel, Task, TaskPriority, TaskState } from "@cadence/contracts/task";
import type { ScheduleUpdates } from "./QuickScheduleSurface";
import { DetailTitle } from "../shared/DetailTitle";
import { AppPane } from "../shared/AppPane";
import { DetailPanelLayout } from "../shared/DetailPanelLayout";
import {
    CARD,
    PANEL_TRIGGER,
    PanelTrigger,
    PanelHeader,
    DetailGroup,
    FieldBlock,
    FieldRow,
    ValueSelect,
    VALUE_BTN,
} from "../shared/DetailPanelSections";

const TaskNoteInline = lazy(() => import("./TaskNoteInline").then((m) => ({ default: m.TaskNoteInline })));

interface TaskEditorProps {
    taskId: string;
    onClose: () => void;
    detailMode?: "peek" | "focus";
    onDetailModeChange?: (mode: "peek" | "focus") => void;
}

function formatDateTime(iso: string) {
    return formatShortDate(iso);
}

export function TaskEditor({ taskId, onClose, detailMode, onDetailModeChange }: TaskEditorProps) {
    const task = useTask(taskId);
    const { canEdit } = useTaskAccess(task);

    const wasLive = useRef(false);
    useEffect(() => {
        const live = Boolean(task) && task?.state !== "ARCHIVED";
        if (live) wasLive.current = true;
        else if (wasLive.current) onClose();
    }, [task, onClose]);

    return (
        <div className="h-full min-w-0 overflow-hidden" role="complementary" aria-label="Task details">
            {task && !canEdit ? (
                <TaskViewPanel
                    task={task}
                    onClose={onClose}
                    detailMode={detailMode}
                    onDetailModeChange={onDetailModeChange}
                />
            ) : task ? (
                <TaskEditorBody
                    task={task}
                    onClose={onClose}
                    detailMode={detailMode}
                    onDetailModeChange={onDetailModeChange}
                />
            ) : (
                <DetailPanelSkeleton kind="task" />
            )}
        </div>
    );
}

type TaskEditorBodyProps = Omit<TaskEditorProps, "taskId"> & { task: Task };

function TaskEditorBody({ task, onClose, detailMode = "peek", onDetailModeChange }: TaskEditorBodyProps) {
    const taskId = task.id;
    const { isWide } = useShellMode();
    const updateTask = useUpdateTask();
    const archiveTask = useArchiveTask();
    const [activePanel, setActivePanel] = useState<"app" | "notes" | "subtasks" | "details">("notes");
    const stepsAsked = useTaskDetailIntentStore((state) => state.addStepsFor === task.id);
    const consumeStepsAsk = useTaskDetailIntentStore((state) => state.consume);
    useEffect(() => {
        if (stepsAsked) setActivePanel("subtasks");
    }, [stepsAsked]);
    const titleTextareaRef = useRef<HTMLTextAreaElement>(null);
    const { data: subtasks = [] } = useSubtasks(taskId);

    const { state: noteState } = useTaskNote(taskId);

    useFocusTitleRequest(taskId, titleTextareaRef);

    const handleDelete = () => {
        archiveTask.mutate(task.id);
        onClose();
    };

    const isPassiveTimetable = isPassiveTimetableTask(task);
    const subtaskSummary = subtaskSummaryOf(subtasks);
    const noteSummary = noteSummaryOf(noteState?.body);
    const detailsSummary = detailsSummaryOf(task);

    const hasApp = hasLinkedApp(task);
    const appPane = appPaneOf({
        task,
        show: !isPassiveTimetable || hasApp,
        open: activePanel === "app",
        onOpenChange: (open) => setActivePanel(open ? "app" : "notes"),
        onChange: (patch) => updateTask.mutate({ id: getTaskSeriesId(task), ...patch }),
    });

    return (
        <DetailPanelLayout
            mode={detailMode}
            onModeChange={onDetailModeChange}
            onClose={onClose}
            closeLabel="Close task details"
            title={isPassiveTimetable ? "Fixed" : "Task"}
            leading={<TaskCheckbox task={task} compact />}
        >
            <DetailTitle
                value={task.title}
                label="Task title"
                textareaRef={titleTextareaRef}
                onSave={(title) => updateTask.mutate({ id: task.id, title })}
            />

            {hasApp ? appPane : null}

            <NotesSection
                taskId={task.id}
                open={activePanel === "notes"}
                summary={noteSummary}
                onOpen={() => setActivePanel("notes")}
                onOpenRoom={isWide ? undefined : onClose}
            />

            {hasApp ? null : appPane}

            {activePanel !== "details" ? (
                <PanelTrigger
                    icon={SlidersHorizontal}
                    title="Details"
                    summary={detailsSummary}
                    onOpen={() => setActivePanel("details")}
                />
            ) : null}

            <Reveal open={activePanel === "details"} className={`${CARD} flex flex-col`}>
                <TaskDetailsFields task={task} onDone={() => setActivePanel("notes")} onClose={onClose} />
            </Reveal>

            <SubtasksSection
                taskId={task.id}
                open={activePanel === "subtasks"}
                summary={subtaskSummary}
                focusAdd={stepsAsked}
                onFocused={() => consumeStepsAsk(task.id)}
                onOpen={() => setActivePanel("subtasks")}
                onDone={() => setActivePanel("notes")}
            />

            <TrashButton recurring={!!task.recurrenceRule} disabled={archiveTask.isPending} onDelete={handleDelete} />

            <TaskMetadata task={task} format={formatDateTime} />
        </DetailPanelLayout>
    );
}

function useFocusTitleRequest(taskId: string, ref: React.RefObject<HTMLTextAreaElement | null>) {
    useEffect(() => {
        const handleFocusTitle = (e: Event) => {
            const detail = (e as CustomEvent).detail;
            if (detail?.taskId === taskId) {
                ref.current?.focus();
                ref.current?.select();
            }
        };
        window.addEventListener("cadence:focus-task-title", handleFocusTitle);
        return () => window.removeEventListener("cadence:focus-task-title", handleFocusTitle);
    }, [taskId, ref]);
}

const hasLinkedApp = (task: Task) => Boolean(task.linkedAppId || task.linkedUrl);

function appPaneOf({
    task,
    show,
    open,
    onOpenChange,
    onChange,
}: {
    task: Task;
    show: boolean;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onChange: React.ComponentProps<typeof AppPane>["onChange"];
}) {
    if (!show) return null;
    return (
        <AppPane
            value={task.linkedAppId}
            url={task.linkedUrl}
            title={task.title}
            kind="task"
            hint={isRecurringTask(task) ? "Used for every occurrence" : undefined}
            open={open}
            onOpenChange={onOpenChange}
            onChange={onChange}
        />
    );
}

function subtaskSummaryOf(subtasks: { isComplete: boolean }[]) {
    const completed = subtasks.filter((subtask) => subtask.isComplete).length;
    return subtasks.length ? `${completed}/${subtasks.length} complete` : "No subtasks yet";
}

function noteSummaryOf(body: string | undefined) {
    const notes = (body ?? "").trim();
    return notes ? `${notes.split(/\s+/).length.toLocaleString()} words` : "Tap to write notes";
}

function stateLabelOf(task: Task) {
    if (task.state === "WAITING") return "Waiting";
    if (task.state === "COMPLETE") return "Complete";
    return isPassiveTimetableTask(task) ? "Fixed" : "Active";
}

function detailsSummaryOf(task: Task) {
    const schedule = getTaskScheduleSummary(task);
    return [
        stateLabelOf(task),
        schedule ? scheduleTextOf(getTaskRecurrenceSummary(task), schedule) : null,
        task.priority > 0 ? `${PRIORITY_CONFIG[task.priority].label} priority` : null,
    ]
        .filter(Boolean)
        .join(" · ");
}

function NotesSection({
    taskId,
    open,
    summary,
    onOpen,
    onOpenRoom,
}: {
    taskId: string;
    open: boolean;
    summary: string;
    onOpen: () => void;
    onOpenRoom?: () => void;
}) {
    return (
        <>
            {!open ? <PanelTrigger icon={StickyNote} title="Notes" summary={summary} onOpen={onOpen} /> : null}

            <AnimatePresence initial={false}>
                {open ? (
                    <motion.div key="notes-panel" {...PANE_IN} className="flex shrink-0 flex-col gap-3">
                        <Suspense fallback={<TaskNoteSkeleton />}>
                            <TaskNoteInline taskId={taskId} onOpenRoom={onOpenRoom} />
                        </Suspense>
                    </motion.div>
                ) : null}
            </AnimatePresence>
        </>
    );
}

function SubtasksSection({
    taskId,
    open,
    summary,
    focusAdd,
    onFocused,
    onOpen,
    onDone,
}: {
    taskId: string;
    open: boolean;
    summary: string;
    focusAdd: boolean;
    onFocused: () => void;
    onOpen: () => void;
    onDone: () => void;
}) {
    return (
        <>
            {!open ? <PanelTrigger icon={ListChecks} title="Subtasks" summary={summary} onOpen={onOpen} /> : null}

            <AnimatePresence initial={false}>
                {open ? (
                    <motion.div
                        key="subtasks-panel"
                        {...PANE_IN}
                        className={`${CARD} flex min-h-64 flex-1 flex-col overflow-hidden px-4 py-3`}
                    >
                        <div className="mb-2">
                            <PanelHeader title="Subtasks" summary={summary} onDone={onDone} />
                        </div>
                        <div className="min-h-0 flex-1 overflow-y-auto pr-1 scrollbar-thin">
                            <SubtaskList taskId={taskId} focusAdd={focusAdd} onFocused={onFocused} />
                        </div>
                    </motion.div>
                ) : null}
            </AnimatePresence>
        </>
    );
}

function TrashButton({
    recurring,
    disabled,
    onDelete,
}: {
    recurring: boolean;
    disabled: boolean;
    onDelete: () => void;
}) {
    return (
        <Button
            variant="ghost"
            size="none"
            type="button"
            onClick={onDelete}
            disabled={disabled}
            className={`${PANEL_TRIGGER} shrink-0 font-normal text-feedback-error disabled:cursor-not-allowed disabled:opacity-50`}
        >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-feedback-error/10">
                <Trash2 size={16} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">
                    {recurring ? "Move series to Trash" : "Move to Trash"}
                </span>
                <span className="block text-xs text-twilight-text-muted">
                    {recurring
                        ? "Removes every occurrence. Restore from Trash."
                        : "You can restore this task from Trash."}
                </span>
            </span>
        </Button>
    );
}

type TaskDetailsFieldsProps = { task: Task; onDone: () => void; onClose: () => void };

function TaskDetailsFields({ task, onDone, onClose }: TaskDetailsFieldsProps) {
    return (
        <>
            <div className="px-4 pb-1 pt-3">
                <PanelHeader title="Details" onDone={onDone} />
            </div>

            <StatusGroup task={task} onClose={onClose} />
            <WhenGroup task={task} />
            <WeightGroup task={task} />
            <OrganizeGroup task={task} />
        </>
    );
}

const PANE_IN = {
    initial: { opacity: 0, y: 6 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -4 },
    transition: { duration: 0.25, ease: [0.25, 0.1, 0.25, 1] },
} as const;

type WaitingFieldsProps = {
    task: Task;
    waitingOn: string;
    onWaitingOnChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
};

function WaitingFields({ task, waitingOn, onWaitingOnChange: handleWaitingOnChange }: WaitingFieldsProps) {
    const updateTask = useUpdateTask();
    return (
        <>
            <div className="mt-1 flex flex-col gap-1 rounded-xl bg-wash/[0.03] px-3 py-2">
                <div
                    data-focus-container
                    className="flex min-h-10 items-center gap-2 border-b border-transparent transition-colors focus-within:border-accent-primary/50"
                >
                    <Clock size={14} className="shrink-0 text-twilight-text-muted opacity-70" aria-hidden="true" />
                    <input
                        type="text"
                        value={waitingOn}
                        onChange={handleWaitingOnChange}
                        aria-label="Waiting on"
                        placeholder="Waiting on who or what?"
                        className="min-w-0 flex-1 bg-transparent text-[13px] text-twilight-text-soft placeholder:text-twilight-text-muted/60"
                    />
                </div>
                <div className="flex min-h-10 items-center gap-2">
                    <Bell size={14} className="shrink-0 text-twilight-text-muted opacity-70" aria-hidden="true" />
                    <DeadlinePickerPopover
                        dueDate={null}
                        scheduledStart={task.waitingReminder ?? null}
                        recurrenceRule={null}
                        variant="moment"
                        onChange={(updates) =>
                            updateTask.mutate({ id: task.id, waitingReminder: updates.scheduledStart })
                        }
                    >
                        <button type="button" className={`${VALUE_BTN} -ml-2.5`}>
                            {task.waitingReminder
                                ? `Check again ${formatDateTime(task.waitingReminder)}`
                                : "Set a check-in reminder"}
                        </button>
                    </DeadlinePickerPopover>
                </div>
            </div>
        </>
    );
}

type StatusGroupProps = { task: Task; onClose: () => void };

function useMyId() {
    const { session } = useAuthState();
    return session?.user?.id;
}

function TakeTaskRow({ task }: { task: Task }) {
    const access = useTaskAccess(task);
    const myId = useMyId();
    const updateTask = useUpdateTask();
    const { person, former } = usePersonInList(task.projectId, task.takenBy);

    if (!access.isShared || !access.canEdit || !myId) return null;

    const takenByMe = task.takenBy === myId;
    const takerName = takerLabel(person?.name, former);

    return (
        <FieldRow icon={Hand} label="Doing it">
            <div className="flex items-center gap-2">
                {task.takenBy && !takenByMe ? (
                    <span className="inline-flex items-center gap-1.5 text-[13px] text-twilight-text-soft">
                        <PersonAvatar projectId={task.projectId} userId={task.takenBy} size={16} />
                        <span className="truncate">{takerName}</span>
                    </span>
                ) : null}
                {takenByMe ? (
                    <button
                        type="button"
                        onClick={() => updateTask.mutate({ id: task.id, takenBy: null })}
                        className={`${VALUE_BTN} inline-flex items-center gap-1.5 text-twilight-text-soft`}
                    >
                        <Undo2 size={13} aria-hidden="true" />
                        Not doing it
                    </button>
                ) : task.takenBy && access.isOwner ? (
                    <button
                        type="button"
                        onClick={() => updateTask.mutate({ id: task.id, takenBy: null })}
                        className={`${VALUE_BTN} inline-flex items-center gap-1.5 text-twilight-text-muted`}
                    >
                        <Undo2 size={13} aria-hidden="true" />
                        Clear {takerName}
                    </button>
                ) : (
                    <button
                        type="button"
                        onClick={() => updateTask.mutate({ id: task.id, takenBy: myId })}
                        className={`${VALUE_BTN} inline-flex items-center gap-1.5 text-accent-primary`}
                    >
                        <Hand size={13} aria-hidden="true" />
                        I&apos;ll do it
                    </button>
                )}
            </div>
        </FieldRow>
    );
}

function StateChips({
    state,
    fixed,
    onChange,
}: {
    state: TaskState;
    fixed: boolean;
    onChange: (state: TaskState) => void;
}) {
    return (
        <div className="grid grid-cols-3 gap-1.5">
            <button
                type="button"
                aria-pressed={state === "ACTIVE"}
                onClick={() => onChange("ACTIVE")}
                className={`${CHIP_BASE} ${state === "ACTIVE" ? CHIP_ACTIVE : CHIP_IDLE}`}
            >
                Active
            </button>
            <button
                type="button"
                aria-pressed={state === "WAITING"}
                onClick={() => onChange("WAITING")}
                className={`${CHIP_BASE} ${state === "WAITING" ? "border-moonlit/30 bg-moonlit/15 text-moonlit" : CHIP_IDLE}`}
            >
                Waiting
            </button>
            {!fixed ? (
                <button
                    type="button"
                    aria-pressed={state === "COMPLETE"}
                    onClick={() => onChange("COMPLETE")}
                    className={`${CHIP_BASE} ${state === "COMPLETE" ? "border-feedback-success/30 bg-feedback-success/15 text-feedback-success" : CHIP_IDLE}`}
                >
                    Complete
                </button>
            ) : (
                <span className={`${CHIP_BASE} cursor-default border-moonlit/20 text-moonlit`}>Anchor</span>
            )}
        </div>
    );
}

function StatusGroup({ task, onClose }: StatusGroupProps) {
    const updateTask = useUpdateTask();
    const convertRepeat = useConvertRepeat();
    const { data: settings } = useSettings();
    const [waitingOn, setWaitingOn] = useState(task.waitingOn ?? "");
    const isPassiveTimetable = isPassiveTimetableTask(task);
    const canToggleInteractionMode = Boolean(task.recurrenceRule && task.scheduledStart);

    useEffect(() => {
        setWaitingOn(task.waitingOn ?? "");
    }, [task]);

    const debouncedSaveWaitingOn = useDebouncedCallback((content: string) => {
        updateTask.mutate({ id: task.id, waitingOn: content || null });
    }, 800);

    const handleWaitingOnChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setWaitingOn(e.target.value);
        debouncedSaveWaitingOn(e.target.value);
    };

    const handleStateChange = (state: TaskState) => {
        updateTask.mutate({ id: task.id, state });
    };

    return (
        <DetailGroup title="Status">
            <FieldBlock icon={CircleDot} label="State">
                <StateChips state={task.state} fixed={isPassiveTimetable} onChange={handleStateChange} />
            </FieldBlock>

            <TakeTaskRow task={task} />

            {task.state === "COMPLETE" ? (
                <TookRow
                    taskId={task.id}
                    completedAt={task.completedAt}
                    enabled={planningOn({ mode: resolveMode(settings?.assistant?.memoryMode) })}
                />
            ) : null}

            <Reveal open={task.state === "WAITING"}>
                <WaitingFields task={task} waitingOn={waitingOn} onWaitingOnChange={handleWaitingOnChange} />
            </Reveal>

            {isRecurringTask(task) && (
                <div className="py-1.5">
                    <RepeatKindPicker
                        value={getTaskRepeatKind(task)}
                        disabled={convertRepeat.isPending}
                        fixedUnavailableReason={
                            canToggleInteractionMode ? null : "Give it a start and end time to make it fixed."
                        }
                        onChange={(kind) => {
                            if (kind === "routine") {
                                void convertRepeat.taskToRoutine(task).then(onClose);
                                return;
                            }
                            updateTask.mutate({
                                id: task.id,
                                interactionMode: kind === "fixed" ? "timetable" : "task",
                                ...(kind === "fixed" && task.state === "COMPLETE" ? { state: "ACTIVE" as const } : {}),
                            });
                        }}
                    />
                </div>
            )}
        </DetailGroup>
    );
}

function scheduleTextOf(
    recurrence: ReturnType<typeof getTaskRecurrenceSummary>,
    schedule: ReturnType<typeof getTaskScheduleSummary>,
) {
    return recurrence?.label ?? schedule?.primaryLabel ?? "No schedule";
}

function RepeatRows({
    task,
    isTimetableBlock,
    detail,
}: {
    task: Task;
    isTimetableBlock: boolean;
    detail: string | null | undefined;
}) {
    if (isTimetableBlock) {
        return (
            <FieldBlock icon={Clock} label="Time block">
                <TimetableBlockEditor task={task} />
            </FieldBlock>
        );
    }
    return task.recurrenceRule && detail ? (
        <FieldRow icon={Repeat} label="Repeats">
            <span className="truncate px-2.5 text-right text-[13px] text-moonlit">{detail}</span>
        </FieldRow>
    ) : null;
}

function HideUntilRow({
    notBefore,
    onChange,
}: {
    notBefore: Task["notBefore"];
    onChange: React.ComponentProps<typeof DatePicker>["onChange"];
}) {
    return (
        <FieldRow icon={EyeOff} label="Hide until">
            <DatePicker value={notBefore ?? null} onChange={onChange} label="Hide until date" clearLabel="Always show">
                <button type="button" className={`${VALUE_BTN} ${notBefore ? "" : "text-twilight-text-muted"}`}>
                    {notBefore ? formatShortDate(notBefore) : "Always shown"}
                </button>
            </DatePicker>
        </FieldRow>
    );
}

function WhenGroup({ task }: { task: Task }) {
    const updateTask = useUpdateTask();

    const handleDeadlineChange = (updates: ScheduleUpdates) => {
        updateTask.mutate({ id: task.id, ...updates });
    };

    const scheduleSummary = getTaskScheduleSummary(task);
    const recurrenceSummary = getTaskRecurrenceSummary(task);
    const isPassiveTimetable = isPassiveTimetableTask(task);
    const canToggleInteractionMode = Boolean(task.recurrenceRule && task.scheduledStart);
    const isTimetableBlock = isPassiveTimetable && canToggleInteractionMode;
    const scheduleLabel = scheduleTextOf(recurrenceSummary, scheduleSummary);
    const scheduleFieldLabel = scheduleFieldLabelOf(task);

    return (
        <DetailGroup title="When">
            {isTimetableBlock ? (
                <FieldRow icon={Calendar} label="Series">
                    <span className="truncate px-2.5 text-right text-[13px] text-moonlit">{scheduleLabel}</span>
                </FieldRow>
            ) : (
                <FieldRow icon={scheduleSummary?.isDuration ? CalendarRange : Calendar} label={scheduleFieldLabel}>
                    <FindTimeButton task={task} />
                    <DeadlinePickerPopover
                        dueDate={task.dueDate}
                        endDate={task.endDate}
                        scheduledStart={task.scheduledStart}
                        scheduledEnd={task.scheduledEnd}
                        recurrenceRule={task.recurrenceRule}
                        onChange={handleDeadlineChange}
                    >
                        <button type="button" className={VALUE_BTN}>
                            <span className="truncate">{scheduleLabel}</span>
                        </button>
                    </DeadlinePickerPopover>
                </FieldRow>
            )}

            {hasTakesRow(task) && !isPassiveTimetable ? <TakesRow task={task} /> : null}

            <RepeatRows task={task} isTimetableBlock={isTimetableBlock} detail={recurrenceSummary?.detailLabel} />

            {!isTimetableBlock ? (
                <HideUntilRow
                    notBefore={task.notBefore}
                    onChange={(date) => {
                        updateTask.mutate({ id: task.id, notBefore: date });
                    }}
                />
            ) : null}

            <TaskReminderRow task={task} />
        </DetailGroup>
    );
}

function ChoiceChip({
    item,
    kind,
    active,
    onClick,
    stacked = false,
}: {
    item: { label: string; icon: LucideIcon };
    kind: string;
    active: boolean;
    onClick: () => void;
    stacked?: boolean;
}) {
    const Icon = item.icon;
    return (
        <button
            type="button"
            aria-label={`${kind}: ${item.label}`}
            aria-pressed={active}
            onClick={onClick}
            className={`${CHIP_BASE} ${stacked ? "min-h-12 flex-col gap-0.5 px-1" : ""} ${active ? CHIP_ACTIVE : CHIP_IDLE}`}
        >
            <Icon size={14} aria-hidden="true" />
            {stacked ? <span className="text-[10px] leading-none">{item.label}</span> : item.label}
        </button>
    );
}

function WeightGroup({ task }: { task: Task }) {
    const updateTask = useUpdateTask();
    const guess = useEffortGuess()(task);

    const handlePriorityChange = (priority: TaskPriority) => {
        updateTask.mutate({ id: task.id, priority });
    };

    const handleEffortChange = (level: EffortLevel) => {
        const next = task.effort === level ? null : level;
        updateTask.mutate({ id: task.id, effort: next, ...(next && { effortOrigin: "manual" as const }) });
    };

    return (
        <DetailGroup title="Weight">
            <FieldBlock icon={PRIORITY_ICON} label="Priority">
                <div className="grid grid-cols-5 gap-1.5">
                    {PRIORITY_OPTIONS.map((item) => (
                        <ChoiceChip
                            key={item.value}
                            item={item}
                            kind="Priority"
                            active={task.priority === item.value}
                            onClick={() => handlePriorityChange(item.value)}
                            stacked
                        />
                    ))}
                </div>
            </FieldBlock>

            <FieldBlock icon={EFFORT_ICON} label="Effort">
                <div className="grid grid-cols-3 gap-1.5">
                    {EFFORT_OPTIONS.map((item) => (
                        <ChoiceChip
                            key={item.value}
                            item={item}
                            kind="Effort"
                            active={task.effort === item.value}
                            onClick={() => handleEffortChange(item.value)}
                        />
                    ))}
                </div>
                {guess && (
                    <EffortSuggestionRow
                        suggestion={{ kind: "level", level: guess.level, support: guess.support }}
                        guess={{
                            why:
                                guess.source === "model"
                                    ? "From the Effort you chose on tasks like this one."
                                    : undefined,
                        }}
                        onUse={(level) => updateTask.mutate({ id: task.id, effort: level, effortOrigin: "accepted" })}
                        onDismiss={() => updateTask.mutate({ id: task.id, effortGuessSource: "dismissed" })}
                    />
                )}
            </FieldBlock>
        </DetailGroup>
    );
}

function OrganizeGroup({ task }: { task: Task }) {
    const { isOwner, isShared } = useTaskAccess(task);
    const { data: projects } = useEditableProjects();
    const { data: sections = [] } = useSections(task.projectId);
    const updateTask = useUpdateTask();
    const addTagAssoc = useAddTaskTag();
    const removeTagAssoc = useRemoveTaskTag();
    const { guard: guardSharedMove, dialog: sharedMoveDialog } = useMoveToSharedGuard("task");

    const handlePinToggle = () => {
        updateTask.mutate({ id: task.id, isPinned: !task.isPinned });
    };

    return (
        <DetailGroup title="Organize">
            {sharedMoveDialog}
            {isOwner ? (
                <FieldRow icon={FolderOpen} label="List">
                    <ValueSelect
                        label="List"
                        value={task.projectId ?? ""}
                        onChange={(id) => {
                            const nextId = id || null;
                            const dest = projects?.find((p) => p.id === nextId);
                            guardSharedMove(dest, isShared, () =>
                                updateTask.mutate({ id: task.id, projectId: nextId, sectionId: null }),
                            );
                        }}
                        options={[
                            { value: "", label: "None" },
                            ...(projects ?? []).map((p) => ({ value: p.id, label: p.name })),
                        ]}
                    />
                </FieldRow>
            ) : null}

            {sections.length > 0 ? (
                <FieldRow icon={Columns3} label="Section">
                    <ValueSelect
                        label="Section"
                        value={task.sectionId ?? ""}
                        onChange={(id) => updateTask.mutate({ id: task.id, sectionId: id || null })}
                        options={[
                            { value: "", label: "Unsectioned" },
                            ...sections.map((x) => ({ value: x.id, label: x.name })),
                        ]}
                    />
                </FieldRow>
            ) : null}

            <FieldBlock icon={Tag} label="Tags">
                <TagField
                    tagIds={task.tagIds ?? []}
                    onAdd={(id) => addTagAssoc.mutate({ taskId: task.id, tagId: id })}
                    onRemove={(id) => removeTagAssoc.mutate({ taskId: task.id, tagId: id })}
                />
            </FieldBlock>

            <FieldRow icon={Pin} label="Pin to top">
                <Switch
                    checked={task.isPinned}
                    onCheckedChange={() => handlePinToggle()}
                    aria-label={task.isPinned ? "Unpin task" : "Pin task"}
                />
            </FieldRow>
        </DetailGroup>
    );
}
