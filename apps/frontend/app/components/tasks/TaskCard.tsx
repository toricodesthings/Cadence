import {
    COLLECTION_ROW_SURFACE,
    COLLECTION_ROW_HOVER,
    COLLECTION_ROW_SELECTED,
    COLLECTION_ROW_TITLE,
} from "./task-row-styles";
import { ThoughtMark } from "./ThoughtMark";
import { getTagTone } from "./TagSignal";
import { useState, useId, createContext, useContext } from "react";
import type { DraggableAttributes, DraggableSyntheticListeners } from "@dnd-kit/core";
import {
    Calendar,
    Pin,
    Repeat,
    Bell,
    BellOff,
    Clock,
    CalendarClock,
    Tag as TagIcon,
    Sparkles,
    GripVertical,
    type LucideIcon,
} from "lucide-react";
import { TaskCheckbox } from "./TaskCheckbox";
import { TaskContextMenu } from "./TaskContextMenu";
import { useTaskAccess } from "../../hooks/sharing/use-list-access";
import { SharedMark } from "../sharing/SharedMark";
import { RenameTaskDialog } from "./RenameTaskDialog";
import { EFFORT_OPTIONS, PRIORITY_OPTIONS } from "./task-choice-options";
import { InlineSubtaskPanel, SUBTASK_RAIL, SubtaskChip, useInlineSubtasks } from "./InlineSubtasks";
import { useTaskSelectionStore } from "../../stores/task-selection-store";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import { PRIORITY_CONFIG } from "../../lib/constants/priority";
import { formatShortDate } from "../../lib/utils/date-format";
import { useToday } from "../../lib/utils/user-zone";
import { getTaskScheduleSummary, isPassiveTimetableTask } from "../../lib/utils/task/task-scheduling";
import type { Tag } from "@cadence/contracts/tag";
import type { Subtask } from "@cadence/contracts/subtask";
import type { Task } from "@cadence/contracts/task";
import { PendingMark } from "../shared/PendingMark";

export const InListContext = createContext(false);

function useInList(inList: boolean | undefined) {
    const viewingList = useContext(InListContext);
    return inList ?? viewingList;
}

interface TaskCardProps {
    task: Task;
    tags?: Tag[];
    subtasks?: Subtask[];
    isDragging?: boolean;
    isSelected?: boolean;
    isDropTarget?: boolean;
    onSelect?: (id: string) => void;
    variant?: "list" | "board";
    holdingContext?: boolean;
    inList?: boolean;
    rationaleLabel?: string | null;
    dragHandleProps?: {
        ref: (node: HTMLElement | null) => void;
        listeners: DraggableSyntheticListeners;
        attributes: DraggableAttributes;
    };
}

const PRIORITY_BAR_CLASS: Record<number, string> = {
    0: "",
    1: "bg-[var(--color-priority-low)]",
    2: "bg-[var(--color-priority-medium)]",
    3: "bg-[var(--color-priority-high)] priority-high-bar",
    4: "bg-[var(--color-priority-urgent)] priority-urgent-bar",
};

const PRIORITY_BG_CLASS: Record<number, string> = {
    0: "",
    1: "",
    2: "[--row-wash:color-mix(in_srgb,var(--color-priority-medium)_2%,transparent)]",
    3: "[--row-wash:color-mix(in_srgb,var(--color-priority-high)_2%,transparent)]",
    4: "[--row-wash:color-mix(in_srgb,var(--color-priority-urgent)_3%,transparent)]",
};

const BOARD_TITLE_CLEAR = ["pr-5 pointer-coarse:pr-6", "pr-12 pointer-coarse:pr-14", "pr-18 pointer-coarse:pr-20"];

const PASSIVE_TIMETABLE_CARD_CLASS =
    "border-moonlit/22 [--row-wash:rgba(126,184,212,0.055)] shadow-[inset_0_1px_0_rgba(126,184,212,0.08)]";

const EFFORT_LABELS: Record<1 | 2 | 3, string> = {
    1: "Light effort",
    2: "Medium effort",
    3: "Deep effort",
};

interface CollapsedSignal {
    key: string;
    icon: LucideIcon;
    label: string;
    className: string;
    style?: React.CSSProperties;
    accentDots?: string[];
}

type ScheduleSummary = ReturnType<typeof getTaskScheduleSummary>;

type PrimaryCue = { icon: LucideIcon; label: string; className: string };

function primaryCueOf(task: Task, scheduleSummary: ScheduleSummary, isPassiveTimetable: boolean): PrimaryCue | null {
    const scheduleLabel = scheduleSummary.primaryLabel;
    if (scheduleLabel) {
        const emphasis =
            scheduleSummary.isDeadline || scheduleSummary.isDuration
                ? "text-accent-primary"
                : "text-twilight-text-soft";
        return {
            icon: isPassiveTimetable ? CalendarClock : Calendar,
            label: scheduleLabel,
            className: isPassiveTimetable ? "text-moonlit" : emphasis,
        };
    }
    if (task.waitingOn) {
        return { icon: Clock, label: `Waiting on ${task.waitingOn}`, className: "text-moonlit" };
    }
    return task.recurrenceRule ? { icon: Repeat, label: "Repeating task", className: "text-twilight-text-soft" } : null;
}

function tagSignal(tags: Tag[]): CollapsedSignal | null {
    if (tags.length === 0) return null;
    const primaryTagTone = getTagTone(tags[0]);
    return {
        key: "tags",
        icon: TagIcon,
        label: tags.length === 1 ? (tags[0]?.name ?? "1 tag") : `${tags.length} tags`,
        className: "",
        style: {
            backgroundColor: primaryTagTone.backgroundColor,
            borderColor: primaryTagTone.borderColor,
            color: primaryTagTone.color,
        },
        accentDots: tags.slice(0, 2).map((tag) => getTagTone(tag).accentColor),
    };
}

function reminderSignals(task: Task): Array<CollapsedSignal | null> {
    return [
        task.waitingReminder
            ? {
                  key: "waiting-reminder",
                  icon: Bell,
                  label: `Waiting reminder ${formatShortDate(task.waitingReminder)}`,
                  className: "text-moonlit",
              }
            : null,
        task.reminderAt
            ? {
                  key: "reminder",
                  icon: task.reminderSilenced ? BellOff : Bell,
                  label: task.reminderSilenced ? "Reminder silenced" : "Reminder set",
                  className: "text-twilight-text-soft",
              }
            : null,
    ];
}

function getTaskCues(task: Task, tags: Tag[], scheduleSummary: ScheduleSummary, isPassiveTimetable: boolean) {
    const scheduleLabel = scheduleSummary.primaryLabel;
    const primaryCue = primaryCueOf(task, scheduleSummary, isPassiveTimetable);

    const secondarySignalCandidates: Array<CollapsedSignal | null> = [
        !scheduleLabel && task.notBefore
            ? {
                  key: "not-before",
                  icon: Calendar,
                  label: `Hidden until ${formatShortDate(task.notBefore)}`,
                  className: "text-moonlit",
              }
            : null,
        scheduleLabel && task.waitingOn
            ? {
                  key: "waiting",
                  icon: Clock,
                  label: `Waiting on ${task.waitingOn}`,
                  className: "text-moonlit",
              }
            : null,
        tagSignal(tags),
        task.effort
            ? {
                  key: "effort",
                  icon: EFFORT_OPTIONS[task.effort - 1].icon,
                  label: EFFORT_LABELS[task.effort],
                  className: "text-twilight-text-soft",
              }
            : null,
        ...reminderSignals(task),
        task.recurrenceRule && primaryCue?.label !== "Repeating task"
            ? {
                  key: "recurrence",
                  icon: Repeat,
                  label: "Repeats",
                  className: "text-twilight-text-soft",
              }
            : null,
    ];

    const secondarySignals = secondarySignalCandidates.filter((signal): signal is CollapsedSignal => signal !== null);
    return { primaryCue, secondarySignals };
}

function isPastDueOn(task: Task, summary: ScheduleSummary, isPassiveTimetable: boolean, today: string) {
    return Boolean(
        !isPassiveTimetable &&
        summary.anchorDate &&
        summary.anchorDate < today &&
        task.state !== "COMPLETE" &&
        task.state !== "ARCHIVED",
    );
}

interface CardModelInput {
    task: Task;
    tags: Tag[];
    subtasks: Subtask[];
    isPhone: boolean;
    today: string;
    subtaskUi: ReturnType<typeof useInlineSubtasks>;
}

function cardModel({ task, tags, subtasks, isPhone, today, subtaskUi }: CardModelInput) {
    const scheduleSummary = getTaskScheduleSummary(task);
    const isPassiveTimetable = isPassiveTimetableTask(task);
    const orderedSubtasks = [...subtasks].sort((a, b) => a.orderIndex - b.orderIndex);
    const { primaryCue, secondarySignals } = getTaskCues(task, tags, scheduleSummary, isPassiveTimetable);
    const visibleSignals = secondarySignals.slice(0, isPhone ? 2 : 3);
    const hasCollapsedSupport = Boolean(primaryCue || visibleSignals.length > 0 || orderedSubtasks.length > 0);
    const isCompactCard = !hasCollapsedSupport && !subtaskUi.open && !subtaskUi.adding;
    return {
        scheduleLabel: scheduleSummary.primaryLabel,
        isPassiveTimetable,
        isPastDue: isPastDueOn(task, scheduleSummary, isPassiveTimetable, today),
        orderedSubtasks,
        primaryCue,
        visibleSignals,
        isCompactCard,
        subtasksShown: (subtaskUi.open && orderedSubtasks.length > 0) || subtaskUi.adding,
        titleLine: `${COLLECTION_ROW_TITLE} flex h-lh shrink-0 items-center ${isCompactCard ? "" : "mt-0.5 self-start"}`,
    };
}

type CardModel = ReturnType<typeof cardModel>;

function cardLayoutClass(isBoardCard: boolean, isCompactCard: boolean) {
    if (isBoardCard) return isCompactCard ? "items-center gap-2 px-3.5 py-3" : "items-start gap-2 px-3.5 py-3.5";
    return isCompactCard
        ? "items-center gap-2.5 px-4 py-3.5 sm:px-5 sm:py-3.5"
        : "items-start gap-2.5 px-4 py-4 sm:px-5 sm:py-5";
}

interface CardClassInput {
    task: Task;
    isBoardCard: boolean;
    model: CardModel;
    isTaskSelected: boolean | undefined;
    isDropTarget: boolean;
    isDragging: boolean;
}

function cardClass({ task, isBoardCard, model, isTaskSelected, isDropTarget, isDragging }: CardClassInput) {
    const { isCompactCard, isPassiveTimetable } = model;
    return `
                ${COLLECTION_ROW_SURFACE} flex cursor-pointer
                ${cardLayoutClass(isBoardCard, isCompactCard)}
                ${task.state === "WAITING" ? "border-moonlit/25" : ""}
                ${isPassiveTimetable ? PASSIVE_TIMETABLE_CARD_CLASS : ""}
                ${task.state === "COMPLETE" ? "opacity-45" : ""}
                ${
                    isTaskSelected
                        ? `${COLLECTION_ROW_SELECTED} ring-1 ring-accent-primary/15`
                        : `${COLLECTION_ROW_HOVER} ${isDropTarget || isPassiveTimetable ? "" : PRIORITY_BG_CLASS[task.priority]}`
                }
                ${isDropTarget ? "ring-1 ring-moonlit/30 border-moonlit/35 [--row-wash:color-mix(in_srgb,var(--color-moonlit)_3.5%,transparent)]" : ""}
                ${isDragging ? "shadow-[0_18px_46px_rgba(0,0,0,0.32),0_0_24px_color-mix(in_srgb,var(--accent-primary)_8%,transparent)]" : ""}
            `;
}

function PriorityBar({ priority, isPassiveTimetable }: { priority: Task["priority"]; isPassiveTimetable: boolean }) {
    if (!isPassiveTimetable && !(priority > 0)) return null;
    return (
        <div
            className={`absolute left-0 top-3 bottom-3 w-1 rounded-r-full ${isPassiveTimetable ? "bg-moonlit/90" : PRIORITY_BAR_CLASS[priority]}`}
            aria-hidden="true"
        />
    );
}

function DragHandle({
    dragHandleProps,
    isBoardCard,
    titleLine,
}: {
    dragHandleProps: TaskCardProps["dragHandleProps"];
    isBoardCard: boolean;
    titleLine: string;
}) {
    if (!dragHandleProps) return null;
    return (
        <div className={isBoardCard ? "relative z-10 -ml-1 -mr-1.5 flex" : `relative z-10 ${titleLine} -ml-2 -mr-1.5`}>
            <div
                ref={dragHandleProps.ref}
                role={dragHandleProps.attributes?.role}
                tabIndex={dragHandleProps.attributes?.tabIndex}
                aria-roledescription={dragHandleProps.attributes?.["aria-roledescription"]}
                aria-describedby={dragHandleProps.attributes?.["aria-describedby"]}
                {...(dragHandleProps.listeners ?? {})}
                data-no-open="true"
                data-dnd-handle="true"
                className={`flex shrink-0 cursor-grab touch-none items-center rounded-md text-twilight-text-muted/40 transition-[opacity,color] hover:text-twilight-text-soft active:cursor-grabbing ${
                    isBoardCard ? "h-8" : "h-11 lg:h-8"
                }`}
                aria-label="Drag to reorder"
            >
                <GripVertical size={16} aria-hidden="true" />
            </div>
        </div>
    );
}

function CheckColumn({ task, isBoardCard, model }: { task: Task; isBoardCard: boolean; model: CardModel }) {
    const { subtasksShown, titleLine } = model;
    return (
        <div className={`relative z-10 flex shrink-0 flex-col items-center ${subtasksShown ? "self-stretch" : ""}`}>
            {isBoardCard ? (
                <TaskCheckbox task={task} compact />
            ) : (
                <div className={titleLine}>
                    <TaskCheckbox task={task} />
                </div>
            )}
            {subtasksShown && <span aria-hidden="true" className={`mt-1 flex-1 ${SUBTASK_RAIL}`} />}
        </div>
    );
}

function CueLine({
    cue,
    scheduleLabel,
    isPastDue,
}: { cue: PrimaryCue } & Pick<CardModel, "scheduleLabel" | "isPastDue">) {
    return (
        <div
            className={`mt-1.5 flex min-w-0 items-center gap-1.5 text-[12px] font-medium ${isPastDue ? "text-twilight-text-soft" : cue.className}`}
        >
            <cue.icon size={12} aria-hidden="true" className="shrink-0" />
            <span className="truncate">{cue.label}</span>
            {scheduleLabel && isPastDue ? (
                <span className="ml-1 shrink-0 text-[var(--color-priority-high)]">Past due</span>
            ) : null}
        </div>
    );
}

function SignalChips({ signals, className }: { signals: CollapsedSignal[]; className: string }) {
    return (
        <div className={`${className} flex flex-wrap items-center gap-2`}>
            {signals.map((signal) => (
                <span
                    key={signal.key}
                    className={`inline-flex items-center gap-1.5 rounded-full border border-wash/[0.06] bg-wash/[0.03] px-3 py-1.5 text-[11px] font-medium ${signal.className}`}
                    style={signal.style}
                >
                    {signal.accentDots?.length ? (
                        <span className="flex items-center gap-1" aria-hidden="true">
                            {signal.accentDots.map((color, index) => (
                                <span
                                    key={`${signal.key}-dot-${index}`}
                                    className="h-1.5 w-1.5 rounded-full"
                                    style={{ backgroundColor: color }}
                                />
                            ))}
                        </span>
                    ) : (
                        <signal.icon size={12} aria-hidden="true" />
                    )}
                    <span className="truncate">{signal.label}</span>
                </span>
            ))}
        </div>
    );
}

function UrgentIcon({ priority }: { priority: Task["priority"] }) {
    if (!(priority >= 3)) return null;
    const PriorityIcon = PRIORITY_OPTIONS[priority].icon;
    return (
        <PriorityIcon
            size={13}
            className="mt-0.5 shrink-0"
            style={{ color: priority === 4 ? "var(--color-priority-urgent)" : "var(--color-priority-high)" }}
            aria-hidden="true"
        />
    );
}

interface CardTextProps {
    task: Task;
    isBoardCard: boolean;
    isShared: boolean;
    model: CardModel;
    rationaleLabel?: string | null;
}

function CardText({ task, isBoardCard, isShared, model, rationaleLabel }: CardTextProps) {
    const { isCompactCard, primaryCue, visibleSignals, scheduleLabel, isPastDue } = model;
    return (
        <div className={`flex items-start gap-2 ${isBoardCard && !isCompactCard ? "pt-[5px]" : ""}`}>
            <UrgentIcon priority={task.priority} />

            <div className="min-w-0 flex-1">
                <span
                    className={`block overflow-hidden ${
                        isBoardCard
                            ? `${BOARD_TITLE_CLEAR[Number(isShared) + Number(task.isPinned)]} text-[15px] leading-[1.4]`
                            : COLLECTION_ROW_TITLE
                    } ${task.state === "COMPLETE" ? "line-through text-twilight-text-muted" : "text-twilight-text"}`}
                >
                    {task.title}
                    <PendingMark id={task.id} />
                </span>

                {primaryCue ? <CueLine cue={primaryCue} scheduleLabel={scheduleLabel} isPastDue={isPastDue} /> : null}

                {rationaleLabel ? (
                    <p className="mt-1.5 flex min-w-0 items-center gap-1.5 text-[12px] font-medium text-twilight-text-soft">
                        <Sparkles size={12} aria-hidden="true" className="shrink-0 text-accent-primary" />
                        <span className="truncate">{rationaleLabel}</span>
                    </p>
                ) : null}

                {visibleSignals.length > 0 ? (
                    <SignalChips signals={visibleSignals} className={primaryCue ? "mt-2.5" : "mt-1.5"} />
                ) : null}
            </div>
        </div>
    );
}

type CardBodyProps = CardTextProps & {
    isTaskSelected: boolean | undefined;
    onOpen: (e: React.MouseEvent) => void;
    canEdit: boolean;
    subtaskUi: ReturnType<typeof useInlineSubtasks>;
    subtaskPanelId: string;
};

function CardBody({ isTaskSelected, onOpen, canEdit, subtaskUi, subtaskPanelId, ...text }: CardBodyProps) {
    const { task, isBoardCard, model } = text;
    const { isCompactCard, orderedSubtasks } = model;
    const priority = task.priority > 0 ? `, ${PRIORITY_CONFIG[task.priority].label} priority` : "";
    return (
        <div className={`min-w-0 flex-1 ${isCompactCard ? "flex min-h-[2.75rem] items-center" : ""}`}>
            <div className="flex-1">
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        onOpen(e);
                    }}
                    aria-label={`Open ${task.title}${priority}`}
                    aria-pressed={isTaskSelected}
                    className={`w-full rounded-2xl text-left cursor-pointer after:absolute after:inset-0 after:content-[''] ${isBoardCard ? "p-0" : "p-1 -m-1"}`}
                >
                    <CardText {...text} />
                </button>

                {orderedSubtasks.length > 0 ? (
                    <div className="relative z-10 mt-1 pointer-coarse:-ml-1.5 pointer-coarse:mt-2">
                        <SubtaskChip
                            subtasks={orderedSubtasks}
                            open={subtaskUi.open}
                            onToggle={subtaskUi.toggle}
                            controls={subtaskPanelId}
                        />
                    </div>
                ) : null}

                <fieldset disabled={!canEdit} className="contents">
                    <div
                        className={`relative z-10 pointer-coarse:ml-[1.4375rem] ${isBoardCard ? "" : "pointer-coarse:-mr-[2.625rem]"}`}
                    >
                        <InlineSubtaskPanel
                            id={subtaskPanelId}
                            taskId={task.id}
                            subtasks={orderedSubtasks}
                            open={subtaskUi.open}
                            adding={subtaskUi.adding}
                            onAddingChange={subtaskUi.setAdding}
                        />
                    </div>
                </fieldset>
            </div>
        </div>
    );
}

interface CardActionsProps {
    task: Task;
    isBoardCard: boolean;
    model: CardModel;
    isShared: boolean;
    inList: boolean;
    menu: Omit<React.ComponentProps<typeof TaskContextMenu>, "task">;
}

function CardActions({ task, isBoardCard, model, isShared, inList, menu }: CardActionsProps) {
    const { isCompactCard, titleLine } = model;
    return (
        <div
            className={
                isBoardCard
                    ? `absolute right-1.5 z-10 flex items-center gap-2 pointer-coarse:right-2 ${isCompactCard ? "top-4" : "top-2 pointer-fine:top-3"}`
                    : `relative z-10 ${titleLine} gap-2.5`
            }
        >
            {task.isPinned ? (
                <Pin size={12} aria-label="Pinned" className="shrink-0 rotate-45 text-accent-primary" />
            ) : null}
            {isShared && task.projectId ? (
                <div data-no-open="true" data-no-dnd="true" className="flex shrink-0">
                    <SharedMark task={task} inList={inList} size={16} />
                </div>
            ) : null}

            <div
                data-no-dnd="true"
                className={`pointer-coarse:opacity-100 opacity-40 group-hover:opacity-100 focus-within:opacity-100 transition-opacity ${
                    isBoardCard ? "" : "-mr-2.5 shrink-0 sm:-mr-3.5"
                }`}
            >
                <TaskContextMenu
                    task={task}
                    {...menu}
                    onAddSubtask={menu.holdingContext ? undefined : menu.onAddSubtask}
                />
            </div>
        </div>
    );
}

export function TaskCard({
    task,
    tags = [],
    subtasks = [],
    isDragging = false,
    isSelected,
    isDropTarget = false,
    onSelect,
    variant = "list",
    holdingContext,
    inList,
    rationaleLabel,
    dragHandleProps,
}: TaskCardProps) {
    const isInList = useInList(inList);
    const access = useTaskAccess(task);

    const toggleTask = useTaskSelectionStore((state) => state.toggleTask);
    const inSelection = useTaskSelectionStore((state) => state.selectedTaskIds.has(task.id));
    const shell = useShellMode();
    const todayDay = useToday();

    const subtaskUi = useInlineSubtasks(task.id);
    const subtaskPanelId = useId();

    const isTaskSelected = inSelection || isSelected;

    const model = cardModel({ task, tags, subtasks, isPhone: shell.isPhone, today: todayDay, subtaskUi });
    const isBoardCard = variant === "board";

    const [isRenaming, setIsRenaming] = useState(false);

    const handleRename = () => {
        setIsRenaming(true);
    };

    const handleSelect = (e?: React.MouseEvent | React.KeyboardEvent) => {
        if (e && "metaKey" in e && (e.metaKey || e.ctrlKey || e.shiftKey)) {
            toggleTask(task.id);
            return;
        }

        onSelect?.(task.id);
    };

    return (
        <article
            data-focus-kind="task"
            data-focus-id={task.id}
            data-task-card={variant}
            className={cardClass({ task, isBoardCard, model, isTaskSelected, isDropTarget, isDragging })}
        >
            <PriorityBar priority={task.priority} isPassiveTimetable={model.isPassiveTimetable} />

            {access.canEdit && (
                <DragHandle dragHandleProps={dragHandleProps} isBoardCard={isBoardCard} titleLine={model.titleLine} />
            )}

            <CheckColumn task={task} isBoardCard={isBoardCard} model={model} />

            {task.origin === "thought" && <ThoughtMark />}

            <CardBody
                task={task}
                isBoardCard={isBoardCard}
                isShared={access.isShared}
                model={model}
                rationaleLabel={rationaleLabel}
                isTaskSelected={isTaskSelected}
                onOpen={handleSelect}
                canEdit={access.canEdit}
                subtaskUi={subtaskUi}
                subtaskPanelId={subtaskPanelId}
            />

            <CardActions
                task={task}
                isBoardCard={isBoardCard}
                model={model}
                isShared={access.isShared}
                inList={isInList}
                menu={{
                    onAddSubtask: subtaskUi.startAdding,
                    onRename: handleRename,
                    onOpen: () => onSelect?.(task.id),
                    holdingContext,
                }}
            />

            <RenameTaskDialog
                taskId={isRenaming ? task.id : null}
                currentName={task.title}
                onClose={() => setIsRenaming(false)}
            />
        </article>
    );
}
