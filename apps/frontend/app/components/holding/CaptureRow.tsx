import { lazyWarm } from "../shared/lazy-named";
import { MonthCalendarSkeleton } from "../shared/calendar-skeletons";
import { newRowId } from "../../lib/api/optimistic-id";
import {
    COLLECTION_ROW_SURFACE,
    COLLECTION_ROW_HOVER,
    COLLECTION_ROW_SELECTED,
    COLLECTION_ROW_TITLE,
} from "../tasks/task-row-styles";
import { useRef, useState, useEffect, useId, type ComponentProps, type ReactElement } from "react";
import {
    CalendarPlus,
    CheckSquare,
    FolderOpen,
    ListChecks,
    Inbox,
    EllipsisVertical,
    Moon,
    StickyNote,
    Sun,
    Trash2,
    Calendar,
    Sunrise,
} from "lucide-react";
import type { InboxItem } from "@cadence/contracts/inbox";
import type { Task } from "@cadence/contracts/task";
import type { Subtask } from "@cadence/contracts/subtask";
import { useThoughtParse } from "../../hooks/inbox/use-thought-parse";
import { useProcessInboxToTask, todayISO, tomorrowISO } from "../../hooks/inbox/use-process-inbox-to-task";
import { resolvedNlp } from "../../lib/utils/task/resolved-nlp";
import { useCaptureActions } from "../../hooks/inbox/use-capture-actions";
import { useUpdateTask } from "../../hooks/tasks/use-update-task";
import { useSettings } from "../../hooks/core/use-settings";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import type { Instant, LocalDate } from "@cadence/domain/time";
import { placementLabel, relativeTime, toDay } from "../../lib/utils/date-format";
import { today } from "../../lib/utils/user-zone";
import { ThoughtMark } from "../tasks/ThoughtMark";
import { TagSignal } from "../tasks/TagSignal";
import { useTags } from "../../hooks/tags/use-tags";
import { useEditableProjects } from "../../hooks/projects/use-own-projects";
import { guardMoveToShared } from "../sharing/MoveToSharedConfirm";
import { useSections } from "../../hooks/sections/use-sections";
import { overridesOf, placementFor } from "../../lib/utils/task/suggested-placement";
import { useAddTaskTag } from "../../hooks/tags/use-task-tags";
import { useUpdateInboxItem } from "../../hooks/inbox/use-update-inbox-item";
import { TAG_DRAG_TYPE } from "../sidebar/TagBubble";
import { TaskCheckbox } from "../tasks/TaskCheckbox";
import { InlineSubtaskPanel, SUBTASK_RAIL, SubtaskChip, useInlineSubtasks } from "../tasks/InlineSubtasks";
import { Button } from "../primitives/Button";
import { Tip } from "../primitives/Tooltip";
import * as Menu from "../primitives/DropdownMenu";
import * as ContextMenu from "../primitives/ContextMenu";
import type { GenericMenu } from "../primitives/menu-styles";
import { MoveToSubmenu } from "../tasks/MoveToSubmenu";
import { toastName, toastUndo } from "../../lib/utils/undo-toast";
import { PlaceDraggable, usePlaceTask, type CaptureColumn } from "./placing";
import { useCreateInboxItem } from "../../hooks/inbox/use-create-inbox-item";
import { useDeleteInboxItem } from "../../hooks/inbox/use-delete-inbox-item";
import { DAY_PILL, DAY_PILL_PLAIN, DAY_PILL_SUGGESTED, placeFields } from "./CaptureDayChips";
import { toast } from "sonner";
import { PendingMark } from "../shared/PendingMark";

const MonthCalendar = lazyWarm(() => import("../shared/MonthCalendar"), "MonthCalendar", MonthCalendarSkeleton);

const PRESS_SLOP_PX = 10;

const leavesKeyAlone = (e: KeyboardEvent) =>
    e.metaKey || e.ctrlKey || e.altKey || !!(e.target as HTMLElement).closest("[role=menu], [data-subtask-panel]");

const NO_DAY = { dueDate: null, scheduledStart: null, scheduledEnd: null };

function subjectTitle(
    item: InboxItem | undefined,
    task: Task | undefined,
    overrides: ReturnType<typeof overridesOf> | undefined,
) {
    return task?.title ?? overrides?.title ?? item!.rawText;
}

function rowSubject(item: InboxItem | undefined, task: Task | undefined) {
    const overrides = item ? overridesOf(item) : undefined;
    return {
        object: (item ?? task)!,
        overrides,
        title: subjectTitle(item, task, overrides),
        dismissedIds: item?.analysis?.dismissedEntityIds ?? [],
        rawText: item?.rawText ?? "",
        taskId: task?.id ?? "",
    };
}

function chipOf(
    item: InboxItem | undefined,
    placement: ReturnType<typeof placementFor> | null,
    cueProjectId: string | null | undefined,
) {
    return item?.captureStatus !== "kept" && placement?.projectId !== cueProjectId ? placement : null;
}

function chipLabel(
    chip: ReturnType<typeof chipOf>,
    lists: { id: string; name: string }[],
    listSections: { id: string; name: string }[],
) {
    const listName = chip ? lists.find((list) => list.id === chip.projectId)?.name : undefined;
    const sectionName = chip?.sectionId
        ? listSections.find((section) => section.id === chip.sectionId)?.name
        : undefined;
    return listLabel(listName, sectionName);
}

function usePlacementChip(item: InboxItem | undefined, cueProjectId: string | null | undefined) {
    const placement = item ? placementFor(item, { cue: cueProjectId }) : null;
    const chip = chipOf(item, placement, cueProjectId);
    const { data: lists = [] } = useEditableProjects();
    const { data: listSections = [] } = useSections(chip?.projectId);
    return { placement, placementLabelText: chipLabel(chip, lists, listSections) };
}

function listLabel(listName: string | undefined, sectionName: string | undefined) {
    if (!listName) return null;
    return sectionName ? `${listName} · ${sectionName}` : listName;
}

function rowClass(selected: boolean | undefined, tagOver: boolean) {
    const tone = selected
        ? `${COLLECTION_ROW_SELECTED} [--row-wash:color-mix(in_srgb,var(--accent-primary)_10%,transparent)] ring-accent-primary/15`
        : COLLECTION_ROW_HOVER;
    return `${COLLECTION_ROW_SURFACE} min-w-0 px-4 py-3.5 sm:px-5 ${tone} ${tagOver ? "ring-1 ring-accent-primary/40" : ""}`;
}

type DayPillProps = {
    day: string;
    suggested?: boolean;
    className?: string;
    disabled: boolean;
    onPlace: (day: string) => void;
};

function DayPill({ day, suggested = false, className = "", disabled, onPlace }: DayPillProps) {
    return (
        <Tip label={`Place on ${placementLabel(day)}`}>
            <Button
                variant="ghost"
                size="none"
                type="button"
                aria-label={`Place on ${placementLabel(day)}`}
                disabled={disabled}
                onClick={() => onPlace(day)}
                className={`${DAY_PILL} gap-1.5 ${suggested ? DAY_PILL_SUGGESTED : DAY_PILL_PLAIN} ${className}`}
            >
                <CalendarPlus aria-hidden size={12} />
                {placementLabel(day)}
            </Button>
        </Tip>
    );
}

type SideDayPillProps = {
    detected: string | null | undefined;
    lightest: string;
    offerLightest: boolean;
    disabled: boolean;
    onPlace: (day: string) => void;
};

function SideDayPill({ detected, lightest, offerLightest, disabled, onPlace }: SideDayPillProps) {
    if (detected) return <DayPill day={detected} suggested disabled={disabled} onPlace={onPlace} />;
    if (!offerLightest) return null;
    return (
        <DayPill
            day={lightest}
            className="opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
            disabled={disabled}
            onPlace={onPlace}
        />
    );
}

type RowMenuProps = {
    item?: InboxItem;
    task?: Task;
    title: string;
    disabled: boolean;
    place: (when?: LocalDate | Instant, complete?: boolean) => void;
    moveToList: (projectId: string | null, sectionId: string | null) => void;
    discard: () => void;
    status: ReturnType<typeof useCaptureActions>;
    subtaskUi: ReturnType<typeof useInlineSubtasks>;
    onToggleSelection?: () => void;
};

function dayItems({
    Menu,
    disabled,
    place,
    closeMenu,
    pickerMonth,
    setPickerMonth,
}: Pick<RowMenuProps, "disabled" | "place"> & {
    Menu: GenericMenu;
    closeMenu?: () => void;
    pickerMonth: LocalDate;
    setPickerMonth: (day: LocalDate) => void;
}) {
    return (
        <>
            <Menu.Item className="gap-2.5" disabled={disabled} onSelect={() => place(todayISO())}>
                <Sun aria-hidden size={16} className="text-accent-primary" />
                Today
            </Menu.Item>
            <Menu.Item className="gap-2.5" disabled={disabled} onSelect={() => place(tomorrowISO())}>
                <Sunrise aria-hidden size={16} />
                Tomorrow
            </Menu.Item>
            {closeMenu && (
                <Menu.Sub>
                    <Menu.SubTrigger className="flex items-center gap-2.5" disabled={disabled}>
                        <Calendar aria-hidden size={16} />
                        Pick day…
                    </Menu.SubTrigger>
                    <Menu.SubContent className="w-72 p-0">
                        <MonthCalendar
                            viewDay={pickerMonth}
                            onViewDayChange={setPickerMonth}
                            selectedDate=""
                            onSelectDate={(day) => {
                                place(day);
                                closeMenu();
                            }}
                        />
                    </Menu.SubContent>
                </Menu.Sub>
            )}
            <Menu.Separator />
        </>
    );
}

function keepItem({
    Menu,
    item,
    disabled,
    status,
}: Pick<RowMenuProps, "disabled" | "status"> & { Menu: GenericMenu; item: InboxItem }) {
    const kept = item.captureStatus === "kept";
    return (
        <Menu.Item
            className="gap-2.5"
            disabled={disabled}
            onSelect={() => void status.setStatus(item, kept ? "clarifying" : "kept").catch(() => {})}
        >
            {kept ? <Inbox aria-hidden size={16} /> : <StickyNote aria-hidden size={16} />}
            {kept ? "Back to New" : "Keep as a note"}
        </Menu.Item>
    );
}

function moveItem({ Menu, task, moveToList }: Pick<RowMenuProps, "task" | "moveToList"> & { Menu: GenericMenu }) {
    return (
        <MoveToSubmenu
            MenuComponents={Menu}
            currentProjectId={task?.projectId ?? null}
            currentSectionId={task?.sectionId ?? null}
            hideNoList
            onSelect={moveToList}
        />
    );
}

function RowMenuItems({
    Menu,
    item,
    task,
    disabled,
    place,
    moveToList,
    discard,
    status,
    subtaskUi,
    onToggleSelection,
    closeMenu,
}: Omit<RowMenuProps, "title"> & { Menu: GenericMenu; closeMenu?: () => void }) {
    const [pickerMonth, setPickerMonth] = useState<LocalDate>(() => today());
    return (
        <>
            {item?.captureStatus !== "kept" &&
                dayItems({ Menu, disabled, place, closeMenu, pickerMonth, setPickerMonth })}
            {item && (
                <Menu.Item className="gap-2.5" disabled={disabled} onSelect={() => place()}>
                    <Moon aria-hidden size={16} />
                    No day yet
                </Menu.Item>
            )}
            {!disabled && moveItem({ Menu, task, moveToList })}
            {item && keepItem({ Menu, item, disabled, status })}
            {task && (
                <Menu.Item className="gap-2.5" disabled={disabled} onSelect={subtaskUi.startAdding}>
                    <ListChecks aria-hidden size={16} />
                    Add subtask
                </Menu.Item>
            )}
            <Menu.Item className="gap-2.5" onSelect={() => onToggleSelection?.()}>
                <CheckSquare aria-hidden size={16} />
                Select
            </Menu.Item>
            <Menu.Item className="gap-2.5" disabled={disabled} variant="danger" onSelect={discard}>
                <Trash2 aria-hidden size={16} />
                Discard
            </Menu.Item>
        </>
    );
}

function RowMenu({ title, ...props }: RowMenuProps) {
    const [menuOpen, setMenuOpen] = useState(false);
    return (
        <Menu.Root open={menuOpen} onOpenChange={setMenuOpen}>
            <Tip label="More actions">
                <Menu.Trigger asChild>
                    <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Actions for ${title}`}
                        className="shrink-0 opacity-40 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-100"
                    >
                        <EllipsisVertical size={16} />
                    </Button>
                </Menu.Trigger>
            </Tip>
            <Menu.Content align="end" onCloseAutoFocus={(e) => props.subtaskUi.adding && e.preventDefault()}>
                <RowMenuItems Menu={Menu} closeMenu={() => setMenuOpen(false)} {...props} />
            </Menu.Content>
        </Menu.Root>
    );
}

function RowContextMenu({ children, title: _title, ...props }: RowMenuProps & { children: ReactElement }) {
    const shell = useShellMode();
    if (shell.isCompact) return children;
    return (
        <ContextMenu.Root>
            <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
            <ContextMenu.Content onCloseAutoFocus={(e) => props.subtaskUi.adding && e.preventDefault()}>
                <RowMenuItems Menu={ContextMenu} {...props} />
            </ContextMenu.Content>
        </ContextMenu.Root>
    );
}

type CaptureRowProps = {
    item?: InboxItem;
    task?: Task;
    subtasks?: Subtask[];
    lightest: string;
    onOpen: () => void;
    selected?: boolean;
    onToggleSelection?: () => void;
    tabIndex?: number;
    onFocusRow?: () => void;
    stacked?: boolean;
};

function tagIdsOf(task: Task | undefined, overrides: ReturnType<typeof overridesOf> | undefined, parsed: string[]) {
    return task?.tagIds ?? overrides?.tagIds ?? parsed;
}

function detectedDay(item: InboxItem | undefined, parse: ReturnType<typeof useThoughtParse>) {
    return item && item.captureStatus !== "kept" ? (parse.scheduledStart ?? parse.dueDate) : null;
}

function leadingControls({ task, disabled, place }: Pick<RowMenuProps, "task" | "disabled" | "place">) {
    return (
        <>
            <div className="flex h-11 shrink-0 items-center">
                {task ? (
                    <TaskCheckbox task={task} compact />
                ) : (
                    <Tip label="Tick off thought">
                        <Button
                            variant="ghost"
                            size="none"
                            aria-label="Tick off thought"
                            disabled={disabled}
                            onClick={() => place(undefined, true)}
                            className="h-8 w-8 shrink-0 rounded-full hover:bg-transparent press-none"
                        >
                            <span
                                aria-hidden
                                className="h-6 w-6 rounded-full border-[1.5px] border-twilight-text-muted/70 transition-colors duration-200 group-hover:border-accent-primary/50"
                            />
                        </Button>
                    </Tip>
                )}
            </div>
            {task?.origin === "thought" && (
                <div className="flex h-11 shrink-0 items-center">
                    <ThoughtMark />
                </div>
            )}
        </>
    );
}

function rowChips({
    rowTags,
    placementLabelText,
    stacked,
    detected,
    disabled,
    place,
}: {
    rowTags: ComponentProps<typeof TagSignal>["tags"];
    placementLabelText: string | null;
    stacked: boolean;
    detected: string | null | undefined;
    disabled: boolean;
    place: (day: string) => void;
}) {
    if (!(rowTags.length > 0 || placementLabelText || (stacked && detected))) return null;
    return (
        <div className="flex flex-wrap items-center gap-1.5 px-1 pb-0.5">
            {stacked && detected && <DayPill day={detected} suggested disabled={disabled} onPlace={place} />}
            {placementLabelText && (
                <span className="inline-flex max-w-full items-center gap-1 truncate rounded-full border border-twilight-border px-2 py-0.5 text-xs text-twilight-text-soft">
                    <FolderOpen aria-hidden size={12} />
                    {placementLabelText}
                </span>
            )}
            <TagSignal tags={rowTags} />
        </div>
    );
}

function sideDayPill({
    stacked,
    item,
    detected,
    lightest,
    isTouch,
    disabled,
    place,
}: {
    stacked: boolean;
    item: InboxItem | undefined;
    detected: string | null | undefined;
    lightest: string;
    isTouch: boolean;
    disabled: boolean;
    place: (day: string) => void;
}) {
    if (stacked) return null;
    return (
        <SideDayPill
            detected={detected}
            lightest={lightest}
            offerLightest={!isTouch && item?.captureStatus !== "kept"}
            disabled={disabled}
            onPlace={place}
        />
    );
}

function ageStamp(settings: ReturnType<typeof useSettings>["data"], stacked: boolean, createdAt: string) {
    const quiet = settings?.tasks.intelligence?.lowStimulationMode;
    const ageDays = Math.floor((Date.now() - Date.parse(createdAt)) / 86_400_000);
    return (
        !quiet &&
        !stacked &&
        ageDays >= 3 && (
            <time
                className="min-w-9 shrink-0 whitespace-nowrap text-right text-xs leading-[2.75rem] tabular-nums text-twilight-text-muted"
                dateTime={createdAt}
                title={`Captured ${ageDays} days ago`}
            >
                {relativeTime(createdAt)}
            </time>
        )
    );
}

type SubtaskArea = {
    task: Task | undefined;
    subtasks: Subtask[];
    subtaskUi: ReturnType<typeof useInlineSubtasks>;
    panelId: string;
};

function subtaskToggle({ task, subtasks, subtaskUi, panelId }: SubtaskArea) {
    if (!task || subtasks.length === 0) return null;
    return (
        <div className="px-1">
            <SubtaskChip subtasks={subtasks} open={subtaskUi.open} onToggle={subtaskUi.toggle} controls={panelId} />
        </div>
    );
}

function subtaskArea({ task, subtasks, subtaskUi, panelId }: SubtaskArea) {
    if (!task) return null;
    return (
        <>
            {((subtaskUi.open && subtasks.length > 0) || subtaskUi.adding) && (
                <span
                    aria-hidden="true"
                    className={`absolute bottom-3.5 left-8 top-[3.25rem] sm:left-9 ${SUBTASK_RAIL}`}
                />
            )}
            <div data-subtask-panel="" className={task.origin === "thought" ? "pl-[3.875rem]" : "pl-10"}>
                <InlineSubtaskPanel
                    id={panelId}
                    taskId={task.id}
                    subtasks={subtasks}
                    open={subtaskUi.open}
                    adding={subtaskUi.adding}
                    onAddingChange={subtaskUi.setAdding}
                />
            </div>
        </>
    );
}

export function CaptureRow({
    item,
    task,
    subtasks = [],
    lightest,
    onOpen,
    selected,
    onToggleSelection,
    tabIndex = 0,
    onFocusRow,
    stacked: stackedProp = false,
}: CaptureRowProps) {
    const { object, overrides, title, dismissedIds, rawText, taskId } = rowSubject(item, task);
    const parse = useThoughtParse(rawText, dismissedIds);
    const process = useProcessInboxToTask();
    const status = useCaptureActions();
    const update = useUpdateTask();
    const createCapture = useCreateInboxItem();
    const deleteCapture = useDeleteInboxItem();
    const addTaskTag = useAddTaskTag();
    const updateItem = useUpdateInboxItem();
    const [tagOver, setTagOver] = useState(false);
    const placeTask = usePlaceTask();
    const shell = useShellMode();
    const stacked = stackedProp || shell.isPhone;
    const { data: settings } = useSettings();
    const { data: allTags = [] } = useTags();
    const { placement, placementLabelText } = usePlacementChip(item, parse.projectId);
    const subtaskUi = useInlineSubtasks(taskId);
    const subtaskPanelId = useId();
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(
        () => () => {
            if (timer.current) clearTimeout(timer.current);
        },
        [],
    );
    const longPressed = useRef(false);
    const pressOrigin = useRef({ x: 0, y: 0 });
    const disabled = process.isPending || status.isPending;
    const place = (when?: LocalDate | Instant, complete = false) => {
        if (disabled) return;
        if (task) {
            if (when) void placeTask(task, toDay(when)).catch(() => {});
            return;
        }
        process.mutate(capturePayload(when, complete));
    };
    const captureTitle = (when: LocalDate | Instant | undefined) =>
        overrides?.title ?? (when || parse.tagIds.length ? parse.cleanedTitle || title : title);
    const placedIn = () => ({ projectId: placement?.projectId ?? null, sectionId: placement?.sectionId ?? null });
    const capturePayload = (when: LocalDate | Instant | undefined, complete: boolean) => ({
        inboxItemId: object.id,
        rawText: item!.rawText,
        title: captureTitle(when),
        ...(when ? placeFields(when) : NO_DAY),
        ...placedIn(),
        tagIds: overrides?.tagIds ?? parse.tagIds,
        priority: parse.priority,
        durationEstimate: parse.durationMinutes,
        waitingOn: parse.waitingOn,
        reminderAt: parse.fields.reminderAt,
        notBefore: parse.fields.notBefore,
        complete,
        nlp: resolvedNlp(item!.rawText, "inbox", settings?.dateTime.dateStyle ?? "mdy", dismissedIds, overrides ?? {}),
    });
    const { data: lists = [] } = useEditableProjects();
    const moveToList = (projectId: string | null, sectionId: string | null) => {
        if (disabled || !projectId) return;
        const dest = lists.find((list) => list.id === projectId);
        guardMoveToShared(
            dest,
            false,
            () => {
                if (!task) {
                    process.mutate({ ...capturePayload(undefined, false), projectId, sectionId });
                    return;
                }
                const was = { projectId: task.projectId, sectionId: task.sectionId ?? null };
                update.mutate({ id: task.id, projectId, sectionId });
                toastUndo(toastName(task.title), () => update.mutate({ id: task.id, ...was }), {
                    description: `In ${dest?.name ?? "a list"}`,
                });
            },
            task ? "task" : "capture",
        );
    };
    const toThought = () => {
        if (disabled || !task) return;
        const captureId = newRowId();
        createCapture.mutate({ id: captureId, rawText: task.title });
        update.mutate({ id: task.id, state: "ARCHIVED" });
        toastUndo(
            toastName(task.title),
            () => {
                deleteCapture.mutate(captureId);
                update.mutate({ id: task.id, state: task.state });
            },
            { description: "Back in New" },
        );
    };
    const dropOnColumn = (column: CaptureColumn) => {
        if (column === "no-day" && item && item.captureStatus !== "kept") place();
        if (column === "new") toThought();
    };
    const discard = () => {
        if (item) {
            void status.setStatus(item, "discarded").catch(() => {});
            return;
        }
        update.mutate(
            { id: object.id, state: "ARCHIVED" },
            {
                onSuccess: () =>
                    toast.message("Discarded", {
                        action: {
                            label: "Undo",
                            onClick: () => update.mutate({ id: object.id, state: "ACTIVE" }),
                        },
                    }),
            },
        );
    };
    const cancelPress = () => {
        if (timer.current) clearTimeout(timer.current);
    };
    const rowTagIds = tagIdsOf(task, overrides, parse.tagIds);
    const rowTags = allTags.filter((t) => rowTagIds.includes(t.id));
    const addTag = (tagId: string) => {
        if (disabled || rowTagIds.includes(tagId)) return;
        if (task) addTaskTag.mutate({ taskId: task.id, tagId });
        else
            updateItem.mutate({
                id: object.id,
                analysis: { ...item!.analysis, userOverrides: { ...overrides, tagIds: [...rowTagIds, tagId] } },
            });
    };
    const startPress = (e: PointerEvent) => {
        if (
            e.pointerType !== "touch" ||
            (e.target as HTMLElement).closest("button:not([data-capture-title]), [data-subtask-panel]")
        )
            return;
        longPressed.current = false;
        pressOrigin.current = { x: e.clientX, y: e.clientY };
        timer.current = setTimeout(() => {
            longPressed.current = true;
            onToggleSelection?.();
        }, 500);
    };
    const movePress = (e: PointerEvent) => {
        const { x, y } = pressOrigin.current;
        if (Math.hypot(e.clientX - x, e.clientY - y) > PRESS_SLOP_PX) cancelPress();
    };
    const dragOver = (e: DragEvent) => {
        if (!e.dataTransfer?.types.includes(TAG_DRAG_TYPE)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setTagOver(true);
    };
    const dragLeave = (e: DragEvent) => {
        if (!rowRef.current?.contains(e.relatedTarget as Node)) setTagOver(false);
    };
    const dropTag = (e: DragEvent) => {
        const tagId = e.dataTransfer?.getData(TAG_DRAG_TYPE);
        if (!tagId) return;
        e.preventDefault();
        setTagOver(false);
        addTag(tagId);
    };
    const rowRef = useRef<HTMLElement>(null);
    const keyDownRef = useRef<(e: KeyboardEvent) => void>(() => {});
    keyDownRef.current = (e: KeyboardEvent) => {
        const currentTarget = rowRef.current;
        if (!currentTarget) return;
        if (leavesKeyAlone(e)) return;
        if (e.target !== currentTarget && !["1", "2", "3", "x"].includes(e.key)) return;
        const actions: Record<string, () => void> = {
            "1": () => place(todayISO()),
            "2": () => place(tomorrowISO()),
            "3": () => place(),
            x: () =>
                item ? place(undefined, true) : (currentTarget.querySelector("button") as HTMLButtonElement)?.click(),
            Enter: onOpen,
            Backspace: discard,
            Delete: discard,
            " ": () => onToggleSelection?.(),
        };
        if (["ArrowDown", "ArrowUp", "j", "k"].includes(e.key)) {
            e.preventDefault();
            const rows = [...document.querySelectorAll<HTMLElement>("[data-capture-row]")].filter(
                (row) => row.getClientRects().length,
            );
            rows[rows.indexOf(currentTarget) + (["ArrowDown", "j"].includes(e.key) ? 1 : -1)]?.focus();
        } else if (actions[e.key] && !disabled) {
            e.preventDefault();
            e.stopPropagation();
            actions[e.key]();
        }
    };
    const rowHandlersRef = useRef({
        keyDown: keyDownRef.current,
        startPress,
        cancelPress,
        movePress,
        dragOver,
        dragLeave,
        dropTag,
        onToggleSelection,
        onFocusRow,
    });
    rowHandlersRef.current = {
        keyDown: keyDownRef.current,
        startPress,
        cancelPress,
        movePress,
        dragOver,
        dragLeave,
        dropTag,
        onToggleSelection,
        onFocusRow,
    };
    useEffect(() => {
        const node = rowRef.current;
        if (!node) return;
        const onKeyDown = (e: KeyboardEvent) => rowHandlersRef.current.keyDown(e);
        const onPointerDown = (e: PointerEvent) => rowHandlersRef.current.startPress(e);
        const onCancel = () => rowHandlersRef.current.cancelPress();
        const onPointerMove = (e: PointerEvent) => rowHandlersRef.current.movePress(e);
        const onDragOver = (e: DragEvent) => rowHandlersRef.current.dragOver(e);
        const onDragLeave = (e: DragEvent) => rowHandlersRef.current.dragLeave(e);
        const onDrop = (e: DragEvent) => rowHandlersRef.current.dropTag(e);
        const onFocusIn = () => rowHandlersRef.current.onFocusRow?.();
        const onClickCapture = (e: MouseEvent) => {
            if (e.shiftKey || longPressed.current) {
                e.preventDefault();
                e.stopPropagation();
                if (!longPressed.current) rowHandlersRef.current.onToggleSelection?.();
                longPressed.current = false;
            }
        };
        node.addEventListener("keydown", onKeyDown);
        node.addEventListener("pointerdown", onPointerDown);
        node.addEventListener("pointerup", onCancel);
        node.addEventListener("pointercancel", onCancel);
        node.addEventListener("pointermove", onPointerMove);
        node.addEventListener("dragover", onDragOver);
        node.addEventListener("dragleave", onDragLeave);
        node.addEventListener("drop", onDrop);
        node.addEventListener("focusin", onFocusIn);
        node.addEventListener("click", onClickCapture, true);
        return () => {
            node.removeEventListener("keydown", onKeyDown);
            node.removeEventListener("pointerdown", onPointerDown);
            node.removeEventListener("pointerup", onCancel);
            node.removeEventListener("pointercancel", onCancel);
            node.removeEventListener("pointermove", onPointerMove);
            node.removeEventListener("dragover", onDragOver);
            node.removeEventListener("dragleave", onDragLeave);
            node.removeEventListener("drop", onDrop);
            node.removeEventListener("focusin", onFocusIn);
            node.removeEventListener("click", onClickCapture, true);
        };
    }, []);
    const menuProps: RowMenuProps = {
        item,
        task,
        title,
        disabled,
        place,
        moveToList,
        discard,
        status,
        subtaskUi,
        onToggleSelection,
    };
    const detected = detectedDay(item, parse);
    return (
        <PlaceDraggable
            id={`capture:${object.id}`}
            title={title}
            onPlace={(date) => place(date)}
            onColumn={dropOnColumn}
        >
            <RowContextMenu {...menuProps}>
                <article
                    ref={rowRef}
                    data-focus-kind={item ? "inbox" : "task"}
                    data-focus-id={object.id}
                    aria-label={title}
                    data-selected={selected}
                    data-capture-row={object.id}
                    tabIndex={tabIndex}
                    className={rowClass(selected, tagOver)}
                >
                    <div className="flex min-h-9 items-start gap-2">
                        {leadingControls({ task, disabled, place })}
                        <div className="min-w-0 flex-1">
                            <Button
                                variant="text"
                                size="none"
                                data-capture-title
                                disabled={disabled}
                                onClick={onOpen}
                                className={`block min-h-11 w-full min-w-0 rounded-lg px-1 text-left font-sans font-normal text-twilight-text hover:text-twilight-text press-none ${COLLECTION_ROW_TITLE}`}
                            >
                                <span className="line-clamp-3 break-words">
                                    {title}
                                    <PendingMark id={object.id} />
                                </span>
                            </Button>
                            {rowChips({ rowTags, placementLabelText, stacked, detected, disabled, place })}
                            {subtaskToggle({ task, subtasks, subtaskUi, panelId: subtaskPanelId })}
                        </div>
                        <div className="flex h-11 shrink-0 items-center">
                            {sideDayPill({
                                stacked,
                                item,
                                detected,
                                lightest,
                                isTouch: shell.isTouch,
                                disabled,
                                place,
                            })}
                        </div>
                        {ageStamp(settings, stacked, object.createdAt)}
                        <div className="-mr-2.5 shrink-0 sm:-mr-3.5">
                            <RowMenu {...menuProps} />
                        </div>
                    </div>
                    {subtaskArea({ task, subtasks, subtaskUi, panelId: subtaskPanelId })}
                </article>
            </RowContextMenu>
        </PlaceDraggable>
    );
}
