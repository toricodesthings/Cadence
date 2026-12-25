import { nextMonday } from "../../lib/utils/date-format";
import { useContext, useRef, useState, type ReactNode } from "react";
import {
    EllipsisVertical,
    Pin,
    Copy,
    Trash2,
    Calendar,
    Bell,
    Sun,
    CalendarDays,
    ArrowRight,
    CalendarClock,
    Clock,
    X,
    ListChecks,
    Pencil,
    ChevronLeft,
    ChevronRight,
    Hand,
    Sunrise,
    SlidersHorizontal,
    Undo2,
    Minus,
    type LucideIcon,
} from "lucide-react";
import * as DropdownMenu from "../primitives/DropdownMenu";
import type { GenericMenu } from "../primitives/menu-styles";
import { Button } from "../primitives/Button";
import { useArchiveTask } from "../../hooks/tasks/use-archive-task";
import { useUpdateTask } from "../../hooks/tasks/use-update-task";
import { canFindTime, FindTimeDayContext, useFindTime } from "../../hooks/tasks/use-find-time";
import { OFFER_LABEL, useShownOffer } from "../../hooks/ai/use-planning-offers";
import { useDuplicateTask } from "../../hooks/tasks/use-duplicate-task";
import { useAddTaskTag, useRemoveTaskTag } from "../../hooks/tags/use-task-tags";
import { EFFORT_OPTIONS, PRIORITY_OPTIONS } from "./task-choice-options";
import { PRIORITY_CONFIG } from "../../lib/constants/priority";
import { Tip } from "../primitives";
import { QuickScheduleSurface, type ScheduleUpdates } from "./QuickScheduleSurface";
import { UtilitySheet } from "../shared/UtilitySheet";
import { DeferredMount } from "../shared/DeferredMount";
import { MoveToSubmenu } from "./MoveToSubmenu";
import { MoveToSectionSubmenu } from "./MoveToSectionSubmenu";
import { TagPickerSubmenu } from "./TagPickerSubmenu";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import { useTaskAccess } from "../../hooks/sharing/use-list-access";
import { useEditableProjects } from "../../hooks/projects/use-own-projects";
import { guardMoveToShared } from "../sharing/MoveToSharedConfirm";
import { usePersonInList } from "../../hooks/sharing/use-list-people";
import { useAuthState } from "../../hooks/auth/use-auth-state";
import { CreatedBy } from "../sharing/CreatedBy";
import type { EffortLevel, Task, TaskPriority, UpdateTaskInput } from "@cadence/contracts/task";
import { trackUsageEvent } from "../../lib/api/track-event";
import { addDays, atLocal, formatInZone, weekdayOf, type LocalDate } from "@cadence/domain/time";
import { rescheduleToDay } from "@cadence/domain/task-temporal";
import { getUserZone, today } from "../../lib/utils/user-zone";
import { useSettings } from "../../hooks/core/use-settings";
import { deadlineReminderAt } from "../../lib/notifications/reminder-engine";
import { formatShortDateTime } from "../../lib/utils/date-format";

export interface TaskMenuItemsProps {
    task: Task;
    onAddSubtask?: () => void;
    onRename?: () => void;
    onOpen?: () => void;
    MenuComponents: GenericMenu;
    onCloseMenu?: () => void;
    holdingContext?: boolean;
}

function submenuItem(Menu: GenericMenu, icon: ReactNode, label: string, hint: ReactNode, open: VoidFunction) {
    return (
        <Menu.Item
            onSelect={(event) => {
                event.preventDefault();
                open();
            }}
        >
            <div className="flex w-full items-center gap-2">
                {icon}
                <span>{label}</span>
                <span className="ml-auto inline-flex items-center gap-2 text-[10px] text-twilight-text-muted/90">
                    {hint}
                    <ChevronRight aria-hidden="true" size={13} />
                </span>
            </div>
        </Menu.Item>
    );
}
function menuRow(
    Menu: GenericMenu,
    Icon: LucideIcon,
    label: string,
    select: () => void,
    { hint, iconClass, danger }: { hint?: string; iconClass?: string; danger?: boolean } = {},
) {
    return (
        <Menu.Item onSelect={select} variant={danger ? "danger" : "default"}>
            <div className="flex items-center gap-2">
                <Icon size={16} className={iconClass} />
                <span>{label}</span>
                {hint ? <kbd className="ml-auto font-mono text-[10px] opacity-40">{hint}</kbd> : null}
            </div>
        </Menu.Item>
    );
}

export const takerLabel = (name: string | null | undefined, former: boolean | undefined) =>
    former ? "former member" : (name ?? "someone");

function findTimeRow(Menu: GenericMenu, task: Task, findDay: LocalDate | null | undefined, onPick: () => void) {
    if (!canFindTime(task)) return null;
    const label = findDay
        ? `Find a time on ${formatInZone(atLocal(findDay, "12:00", getUserZone()), getUserZone(), { weekday: "short" })}`
        : "Find a time";
    return menuRow(Menu, Clock, label, onPick);
}

function reminderRow(Menu: GenericMenu, task: Task, onSelect: () => void) {
    return submenuItem(
        Menu,
        <Bell size={16} />,
        task.reminderAt ? "Reminder" : "Set Reminder",
        task.reminderAt && <span>{formatShortDateTime(task.reminderAt)}</span>,
        onSelect,
    );
}

function madeByRows(Menu: GenericMenu, task: Task, shared: boolean) {
    return shared ? (
        <>
            <Menu.Separator />
            <div className="px-3 py-2">
                <CreatedBy task={task} />
            </div>
        </>
    ) : null;
}

function readOnlyRows({
    Menu,
    task,
    onOpen,
    reminderItem,
    madeBy,
    onAddTag,
    onRemoveTag,
}: {
    Menu: GenericMenu;
    task: Task;
    onOpen?: () => void;
    reminderItem: React.ReactNode;
    madeBy: React.ReactNode;
    onAddTag: (tagId: string) => void;
    onRemoveTag: (tagId: string) => void;
}) {
    return (
        <>
            {onOpen && menuRow(Menu, SlidersHorizontal, "Open", onOpen)}
            {reminderItem}
            <TagPickerSubmenu
                MenuComponents={Menu}
                activeTagIds={task.tagIds ?? []}
                onAdd={onAddTag}
                onRemove={onRemoveTag}
            />
            {madeBy}
        </>
    );
}

function TakeTaskMenuItems({ Menu, task }: { Menu: GenericMenu; task: Task }) {
    const access = useTaskAccess(task);
    const { session } = useAuthState();
    const myId = session?.user?.id;
    const updateTask = useUpdateTask();
    const { person: taker, former } = usePersonInList(task.projectId, task.takenBy);
    if (!access.isShared || !access.canEdit || !myId) return null;
    if (task.takenBy === myId) {
        return menuRow(Menu, Undo2, "Not doing it", () => updateTask.mutate({ id: task.id, takenBy: null }));
    }
    return (
        <>
            {menuRow(Menu, Hand, "I'll do it", () => updateTask.mutate({ id: task.id, takenBy: myId }))}
            {task.takenBy &&
                access.isOwner &&
                menuRow(Menu, Undo2, `Clear ${takerLabel(taker?.name, former)}`, () =>
                    updateTask.mutate({ id: task.id, takenBy: null }),
                )}
        </>
    );
}

function suggestedRow(Menu: GenericMenu, offer: ReturnType<typeof useShownOffer>) {
    return offer ? (
        <>
            <Menu.Separator />
            <div className="px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-twilight-text-muted">
                Suggested
            </div>
            {menuRow(Menu, ListChecks, OFFER_LABEL[offer.kind], offer.accept)}
        </>
    ) : null;
}

function useReschedule(task: Task, onCloseMenu?: () => void) {
    const updateTask = useUpdateTask();
    const track = (outcome: string) => {
        trackUsageEvent("task.context_menu_action", { object_type: "task", outcome });
    };
    return {
        pick: ({ outcome, day: dayFrom }: Preset) => {
            track(outcome);
            const moved = rescheduleToDay(task, dayFrom(today()), getUserZone());
            updateTask.mutate({
                id: task.id,
                dueDate: moved.dueDate,
                endDate: moved.endDate,
                scheduledStart: moved.scheduledStart,
                scheduledEnd: moved.scheduledEnd,
            });
            onCloseMenu?.();
        },
        clear: () => {
            track("clear_schedule");
            updateTask.mutate({ id: task.id, scheduledStart: null, scheduledEnd: null, dueDate: null, endDate: null });
            onCloseMenu?.();
        },
    };
}

export function TaskMenuItems({
    task,
    onAddSubtask,
    onRename,
    onOpen,
    MenuComponents: Menu,
    onCloseMenu,
    holdingContext,
}: TaskMenuItemsProps) {
    const access = useTaskAccess(task);
    const findDay = useContext(FindTimeDayContext);
    const archiveTask = useArchiveTask();
    const updateTask = useUpdateTask();
    const duplicateTask = useDuplicateTask();
    const findTime = useFindTime();
    const shownOffer = useShownOffer(task.id);
    const addTaskTag = useAddTaskTag();
    const removeTaskTag = useRemoveTaskTag();
    const { data: editableProjects = [] } = useEditableProjects();
    const [menuView, setMenuView] = useState<"main" | Subview>("main");
    const reschedule = useReschedule(task, onCloseMenu);
    const { data: settings } = useSettings();
    const deadlineInstant = deadlineReminderAt(task, settings?.notifications?.morningTime);

    const trackMenuAction = (outcome: string) => {
        trackUsageEvent("task.context_menu_action", { object_type: "task", outcome });
    };

    const handleTogglePin = () => {
        trackMenuAction(task.isPinned ? "unpin" : "pin");
        updateTask.mutate({ id: task.id, isPinned: !task.isPinned });
    };

    const setReminder = (reminderAt: string | null) =>
        updateTask.mutate({ id: task.id, reminderAt, reminderSilenced: false });

    const handleOpenReminder = () => {
        trackMenuAction(task.reminderAt ? "edit_reminder" : "set_reminder");
        if (!task.reminderAt && deadlineInstant) setReminder(deadlineInstant);
        setMenuView("reminder");
    };

    if (menuView !== "main") {
        return (
            <TaskMenuSubview
                view={menuView}
                task={task}
                deadlineInstant={deadlineInstant}
                onView={setMenuView}
                onCloseMenu={onCloseMenu}
                onReminder={setReminder}
                onPick={reschedule.pick}
                onClear={reschedule.clear}
                onSchedule={(updates) => updateTask.mutate({ id: task.id, ...updates })}
            />
        );
    }

    const rescheduleItem = submenuItem(Menu, <Calendar size={16} />, "Reschedule", <span>r</span>, () =>
        setMenuView("reschedule-presets"),
    );
    const findTimeItem = findTimeRow(Menu, task, findDay, () => {
        trackMenuAction("find_time");
        void findTime.run(task, findDay ? { day: findDay } : {});
    });
    const suggestedItem = suggestedRow(Menu, shownOffer);
    const reminderItem = reminderRow(Menu, task, handleOpenReminder);

    const pinItem = (hint?: string) =>
        menuRow(Menu, Pin, task.isPinned ? "Unpin task" : "Pin to top", handleTogglePin, {
            hint,
            iconClass: task.isPinned ? "fill-accent-primary text-accent-primary" : "",
        });
    const moveItem = (
        <MoveToSubmenu
            MenuComponents={Menu}
            currentProjectId={task.projectId}
            currentSectionId={task.sectionId ?? null}
            onSelect={(projectId, sectionId) => {
                const dest = editableProjects.find((p) => p.id === projectId);
                guardMoveToShared(dest, access.isShared, () =>
                    updateTask.mutate({ id: task.id, projectId, sectionId }),
                );
            }}
        />
    );

    const madeBy = madeByRows(Menu, task, access.isShared);

    if (!access.canEdit)
        return readOnlyRows({
            Menu,
            task,
            onOpen,
            reminderItem,
            madeBy,
            onAddTag: (tagId) => addTaskTag.mutate({ taskId: task.id, tagId }),
            onRemoveTag: (tagId) => removeTaskTag.mutate({ taskId: task.id, tagId }),
        });

    if (holdingContext)
        return (
            <>
                {rescheduleItem}
                {findTimeItem}
                {pinItem()}
                {menuRow(Menu, Pencil, "Rename", () => onRename?.())}
                {moveItem}
                <Menu.Separator />
                {menuRow(Menu, Trash2, "Move to Trash", () => archiveTask.mutate(task.id), { danger: true })}
                {suggestedItem}
            </>
        );

    return (
        <>
            {rescheduleItem}
            {findTimeItem}
            {reminderItem}
            <TakeTaskMenuItems Menu={Menu} task={task} />
            <Menu.Separator />
            <OrganizeItems
                Menu={Menu}
                task={task}
                moveItem={access.isOwner && moveItem}
                onUpdate={(patch) => updateTask.mutate({ id: task.id, ...patch })}
                onAddTag={(tagId) => addTaskTag.mutate({ taskId: task.id, tagId })}
                onRemoveTag={(tagId) => removeTaskTag.mutate({ taskId: task.id, tagId })}
            />
            <Menu.Separator />
            {pinItem("p")}
            {menuRow(Menu, Pencil, "Rename", () => onRename?.(), { hint: "e" })}
            {menuRow(Menu, Copy, "Duplicate", () => duplicateTask.mutate(task.id))}
            {onAddSubtask && menuRow(Menu, ListChecks, "Add subtask", onAddSubtask)}
            <Menu.Separator />
            {menuRow(Menu, Trash2, "Move to Trash", () => archiveTask.mutate(task.id), { hint: "Del", danger: true })}
            {suggestedItem}
            {madeBy}
        </>
    );
}

type Subview = "reschedule-presets" | "reschedule-custom" | "reminder";

type TaskMenuSubviewProps = {
    view: Subview;
    task: Task;
    deadlineInstant: string | null;
    onView: (view: "main" | Subview) => void;
    onCloseMenu?: () => void;
    onReminder: (reminderAt: string | null) => void;
    onPick: (preset: Preset) => void;
    onClear: () => void;
    onSchedule: (updates: ScheduleUpdates) => void;
};

function TaskMenuSubview({
    view,
    task,
    deadlineInstant,
    onView,
    onCloseMenu,
    onReminder,
    onPick,
    onClear,
    onSchedule,
}: TaskMenuSubviewProps) {
    return (
        <div className="-m-1 overflow-hidden">
            <SubviewHeader title={SUBVIEW_TITLE[view]} onBack={() => onView("main")} onClose={() => onCloseMenu?.()} />

            {view === "reminder" ? (
                <QuickScheduleSurface
                    variant="moment"
                    dueDate={null}
                    scheduledStart={task.reminderAt ?? deadlineInstant}
                    recurrenceRule={null}
                    onChange={(updates) => onReminder(updates.scheduledStart)}
                    onRequestClose={() => onCloseMenu?.()}
                />
            ) : view === "reschedule-presets" ? (
                <ReschedulePresets onPick={onPick} onCustom={() => onView("reschedule-custom")} onClear={onClear} />
            ) : (
                <QuickScheduleSurface
                    dueDate={task.dueDate}
                    endDate={task.endDate}
                    scheduledStart={task.scheduledStart}
                    scheduledEnd={task.scheduledEnd}
                    recurrenceRule={task.recurrenceRule}
                    isOpen={view === "reschedule-custom"}
                    onChange={onSchedule}
                    onRequestClose={() => onView("reschedule-presets")}
                />
            )}
        </div>
    );
}

const SUBVIEW_TITLE: Record<Subview, string> = {
    reminder: "Remind me",
    "reschedule-custom": "Custom schedule",
    "reschedule-presets": "Reschedule task",
};

type SubviewHeaderProps = { title: string; onBack: () => void; onClose: () => void };

function SubviewHeader({ title, onBack, onClose }: SubviewHeaderProps) {
    return (
        <div className="flex items-center justify-between border-b border-twilight-border/40 px-4 py-3">
            <button
                type="button"
                onClick={onBack}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-twilight-text-muted transition-colors hover:bg-wash/[0.05] hover:text-twilight-text"
            >
                <ChevronLeft aria-hidden="true" size={13} />
                Back
            </button>
            <p className="text-sm font-semibold text-twilight-text">{title}</p>
            <button
                type="button"
                onClick={onClose}
                className="inline-flex cursor-pointer items-center justify-center rounded-lg p-1.5 text-twilight-text-muted transition-colors hover:bg-wash/[0.05] hover:text-twilight-text"
                aria-label="Close task menu"
            >
                <X aria-hidden="true" size={14} />
            </button>
        </div>
    );
}

const PRESET_BUTTON =
    "flex cursor-pointer flex-col items-center gap-2 rounded-2xl border border-twilight-border/35 bg-wash/[0.02] px-3 py-3 text-xs font-medium text-twilight-text-soft transition-colors hover:bg-wash/[0.05] hover:text-twilight-text";

type Preset = { label: string; icon: LucideIcon; outcome: string; day: (now: LocalDate) => LocalDate };

const PRESETS: Preset[] = [
    { label: "Today", icon: Sun, outcome: "reschedule_today", day: (now) => now },
    { label: "Tomorrow", icon: Sunrise, outcome: "reschedule_tomorrow", day: (now) => addDays(now, 1) },
    {
        label: "Next week",
        icon: ArrowRight,
        outcome: "reschedule_next_week",
        day: nextMonday,
    },
    {
        label: "Weekend",
        icon: CalendarDays,
        outcome: "reschedule_weekend",
        day: (now) => addDays(now, (13 - weekdayOf(now)) % 7 || 7),
    },
    { label: "3 days", icon: CalendarClock, outcome: "reschedule_3_days", day: (now) => addDays(now, 3) },
];

type ReschedulePresetsProps = { onPick: (preset: Preset) => void; onCustom: () => void; onClear: () => void };

function ReschedulePresets({ onPick, onCustom, onClear }: ReschedulePresetsProps) {
    return (
        <div className="p-3">
            <div className="px-1 pb-3">
                <p className="text-sm font-semibold text-twilight-text">Choose a date fast</p>
                <p className="mt-1 text-xs leading-relaxed text-twilight-text-muted">
                    Pick a quick preset or open the full scheduler without leaving the task menu.
                </p>
            </div>

            <div className="grid grid-cols-3 gap-2">
                {PRESETS.map((preset) => (
                    <button key={preset.label} type="button" onClick={() => onPick(preset)} className={PRESET_BUTTON}>
                        <preset.icon
                            aria-hidden="true"
                            size={16}
                            className={preset === PRESETS[0] ? "text-accent-primary" : "text-twilight-text-muted"}
                        />
                        <span>{preset.label}</span>
                    </button>
                ))}
                <button
                    type="button"
                    onClick={onCustom}
                    className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border border-accent-primary/18 bg-accent-primary/10 px-3 py-3 text-xs font-medium text-accent-primary transition-colors hover:bg-accent-primary/14"
                >
                    <Calendar aria-hidden="true" size={16} />
                    <span>Custom</span>
                </button>
            </div>

            <div className="mt-3 border-t border-twilight-border/35 pt-3">
                <button
                    type="button"
                    onClick={onClear}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm text-feedback-error/80 transition-colors hover:bg-feedback-error/10 hover:text-feedback-error"
                >
                    <X aria-hidden="true" size={14} />
                    <span>Remove date</span>
                </button>
            </div>
        </div>
    );
}

type Choice<T> = { value: T; label: string; icon: LucideIcon; activeColor: string };

const PRIORITY_CHOICES: Choice<TaskPriority>[] = PRIORITY_OPTIONS.map((o) => ({
    ...o,
    label: PRIORITY_CONFIG[o.value].label,
    activeColor: PRIORITY_CONFIG[o.value].color,
}));

const EFFORT_CHOICES: Choice<EffortLevel>[] = [
    { value: null, label: "None", icon: Minus, activeColor: "text-twilight-text" },
    ...EFFORT_OPTIONS.map((o) => ({ ...o, label: `${o.label} effort`, activeColor: "text-accent-primary" })),
];

type ChoiceGridProps<T> = { title: string; choices: Choice<T>[]; current: T; onSelect: (value: T) => void };

function ChoiceGrid<T>({ title, choices, current, onSelect }: ChoiceGridProps<T>) {
    return (
        <div className="flex w-full flex-col gap-2 p-2">
            <span className="text-[10px] font-medium uppercase tracking-wider text-twilight-text-muted/90">
                {title}
            </span>
            <div className={`grid w-full gap-1 ${choices.length === 5 ? "grid-cols-5" : "grid-cols-4"}`}>
                {choices.map(({ value, label, icon: Icon, activeColor }) => {
                    const isActive = current === value;
                    return (
                        <Tip key={label} label={label} side="bottom">
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onSelect(value);
                                }}
                                className={`group flex h-9 w-full cursor-pointer items-center justify-center rounded-lg border transition-[background-color,border-color] duration-200 ${
                                    isActive
                                        ? "border-accent-primary bg-accent-primary/10"
                                        : "border-twilight-border bg-wash/[0.04] hover:border-twilight-text-muted/30"
                                }`}
                                aria-label={label}
                            >
                                <Icon
                                    size={16}
                                    aria-hidden="true"
                                    className={`transition-colors ${isActive ? activeColor : "text-twilight-text-muted group-hover:text-twilight-text"}`}
                                />
                            </button>
                        </Tip>
                    );
                })}
            </div>
        </div>
    );
}

type OrganizeItemsProps = {
    Menu: GenericMenu;
    task: Task;
    moveItem: ReactNode;
    onUpdate: (patch: UpdateTaskInput) => void;
    onAddTag: (tagId: string) => void;
    onRemoveTag: (tagId: string) => void;
};

function OrganizeItems({ Menu, task, moveItem, onUpdate, onAddTag, onRemoveTag }: OrganizeItemsProps) {
    return (
        <>
            <ChoiceGrid
                title="Priority"
                choices={PRIORITY_CHOICES}
                current={task.priority}
                onSelect={(priority) => onUpdate({ priority })}
            />
            <ChoiceGrid
                title="Effort"
                choices={EFFORT_CHOICES}
                current={task.effort}
                onSelect={(e) => onUpdate({ effort: e, ...(e && { effortOrigin: "manual" as const }) })}
            />

            <Menu.Separator />

            <TagPickerSubmenu
                MenuComponents={Menu}
                activeTagIds={task.tagIds ?? []}
                onAdd={onAddTag}
                onRemove={onRemoveTag}
            />

            {moveItem}

            <MoveToSectionSubmenu
                MenuComponents={Menu}
                currentProjectId={task.projectId}
                currentSectionId={task.sectionId ?? null}
                onSelect={(sectionId) => onUpdate({ sectionId })}
            />
        </>
    );
}

type TaskQuickActionsProps = { task: Task; onCloseMenu: () => void; onCustomDate: () => void };

// Plain rows only: a preset grid or a picker does not fit a phone menu.
function RescheduleRows({ task, onCloseMenu, onCustomDate, onBack }: TaskQuickActionsProps & { onBack: () => void }) {
    const reschedule = useReschedule(task, onCloseMenu);
    return (
        <>
            <DropdownMenu.Item
                onSelect={(event) => {
                    event.preventDefault();
                    onBack();
                }}
            >
                <ChevronLeft size={16} aria-hidden="true" />
                Back
            </DropdownMenu.Item>
            <DropdownMenu.Separator />
            {PRESETS.map((preset) => (
                <DropdownMenu.Item key={preset.label} onSelect={() => reschedule.pick(preset)}>
                    <preset.icon size={16} aria-hidden="true" />
                    {preset.label}
                </DropdownMenu.Item>
            ))}
            {menuRow(DropdownMenu, Calendar, "Custom", onCustomDate)}
            <DropdownMenu.Separator />
            {menuRow(DropdownMenu, X, "Remove date", reschedule.clear, { danger: true })}
        </>
    );
}

function TaskQuickActions({ task, onCloseMenu, onCustomDate }: TaskQuickActionsProps) {
    const [rescheduling, setRescheduling] = useState(false);
    const shownOffer = useShownOffer(task.id);
    const updateTask = useUpdateTask();
    const duplicateTask = useDuplicateTask();
    const archiveTask = useArchiveTask();
    const access = useTaskAccess(task);
    if (!access.canEdit)
        return (
            <div className="px-3 py-2">
                <CreatedBy task={task} />
            </div>
        );
    if (rescheduling)
        return (
            <RescheduleRows
                task={task}
                onCloseMenu={onCloseMenu}
                onCustomDate={onCustomDate}
                onBack={() => setRescheduling(false)}
            />
        );
    return (
        <>
            {submenuItem(DropdownMenu, <Calendar size={16} />, "Reschedule", null, () => setRescheduling(true))}
            <TakeTaskMenuItems Menu={DropdownMenu} task={task} />
            {menuRow(
                DropdownMenu,
                Pin,
                task.isPinned ? "Unpin task" : "Pin to top",
                () => updateTask.mutate({ id: task.id, isPinned: !task.isPinned }),
                { iconClass: task.isPinned ? "fill-accent-primary text-accent-primary" : "" },
            )}
            {menuRow(DropdownMenu, Copy, "Duplicate", () => duplicateTask.mutate(task.id))}
            <DropdownMenu.Separator />
            {menuRow(DropdownMenu, Trash2, "Move to Trash", () => archiveTask.mutate(task.id), { danger: true })}
            {suggestedRow(DropdownMenu, shownOffer)}
        </>
    );
}

export interface TaskContextMenuProps {
    task: Task;
    onAddSubtask?: () => void;
    onRename?: () => void;
    onOpen?: () => void;
    holdingContext?: boolean;
}

export function TaskContextMenu({ task, onAddSubtask, onRename, onOpen, holdingContext }: TaskContextMenuProps) {
    const [open, setOpen] = useState(false);
    const shell = useShellMode();
    const updateTask = useUpdateTask();
    const [picking, setPicking] = useState(false);
    const pickNext = useRef(false);
    const addingStep = useRef(false);

    return (
        <DropdownMenu.Root open={open} onOpenChange={setOpen}>
            <DropdownMenu.Trigger asChild>
                <Button
                    variant="ghost"
                    size="icon"
                    className="pointer-fine:h-9 pointer-fine:w-9"
                    aria-label={`Open actions for ${task.title}`}
                >
                    <EllipsisVertical size={16} />
                </Button>
            </DropdownMenu.Trigger>

            {shell.isCompact ? (
                <DropdownMenu.Content
                    // The floor lets the taller Reschedule rows overflow, which flips the menu to the roomier side.
                    className="w-64 max-h-[max(var(--radix-dropdown-menu-content-available-height),min(23rem,50dvh))]!"
                    side="bottom"
                    align="end"
                    sideOffset={4}
                    // Opened as the menu hands focus back, so the sheet returns it to the ⋮.
                    onCloseAutoFocus={() => {
                        if (pickNext.current) setPicking(true);
                        pickNext.current = false;
                    }}
                >
                    <TaskQuickActions
                        task={task}
                        onCloseMenu={() => setOpen(false)}
                        onCustomDate={() => (pickNext.current = true)}
                    />
                </DropdownMenu.Content>
            ) : (
                <DropdownMenu.Content
                    className="w-[22rem]"
                    side="right"
                    align="start"
                    sideOffset={8}
                    onCloseAutoFocus={(event) => {
                        // The new step input has focus by now; handing it back to the ⋮ would end the add.
                        if (addingStep.current) event.preventDefault();
                        addingStep.current = false;
                    }}
                >
                    <TaskMenuItems
                        task={task}
                        onAddSubtask={
                            onAddSubtask &&
                            (() => {
                                addingStep.current = true;
                                onAddSubtask();
                            })
                        }
                        onRename={onRename}
                        onOpen={onOpen}
                        MenuComponents={DropdownMenu}
                        onCloseMenu={() => setOpen(false)}
                        holdingContext={holdingContext}
                    />
                </DropdownMenu.Content>
            )}
            {/* shortcut: a date that moves the task off this view closes the sheet, lift it above the row if time-after-date matters */}
            <DeferredMount active={picking}>
                <UtilitySheet title="Custom schedule" open={picking} onClose={() => setPicking(false)} fit>
                    <QuickScheduleSurface
                        dueDate={task.dueDate}
                        endDate={task.endDate}
                        scheduledStart={task.scheduledStart}
                        scheduledEnd={task.scheduledEnd}
                        recurrenceRule={task.recurrenceRule}
                        isOpen={picking}
                        onChange={(updates) => updateTask.mutate({ id: task.id, ...updates })}
                        onRequestClose={() => setPicking(false)}
                    />
                </UtilitySheet>
            </DeferredMount>
        </DropdownMenu.Root>
    );
}
