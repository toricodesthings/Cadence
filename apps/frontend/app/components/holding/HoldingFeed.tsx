import { useShallow } from "zustand/react/shallow";
import { FirstRows } from "../shared/FirstRows";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import { CaptureWindow } from "./CaptureGreeting";
import { Inbox, CalendarClock, ChevronRight, History, StickyNote, Trash2, X, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { BucketedCollectionView, BucketedSectionHeader, useSectionFold } from "../shared/BucketedCollectionView";
import { useId, useMemo, useState, useTransition } from "react";
import { applyFocusView } from "@cadence/nlp/focus-views/apply";
import { cueEffortOf } from "@cadence/nlp/day-pulse";
import type { InboxItem } from "@cadence/contracts/inbox";
import { useCaptureFeed } from "../../hooks/inbox/use-capture-feed";
import { useFocusViewStore } from "../../stores/focus-view-store";
import { useProcessInboxToTask } from "../../hooks/inbox/use-process-inbox-to-task";
import { useCaptureActions } from "../../hooks/inbox/use-capture-actions";
import { useUpdateTask } from "../../hooks/tasks/use-update-task";
import { useSubtasksByTaskIds } from "../../hooks/tasks/use-subtasks";
import { useAssistantStore } from "../../stores/assistant-store";
import { useSettings } from "../../hooks/core/use-settings";
import { Button } from "../primitives/Button";
import { Tip } from "../primitives/Tooltip";
import { CaptureRow } from "./CaptureRow";
import { KBD } from "./CaptureInput";
import { CaptureDayChips } from "./CaptureDayChips";
import type { LocalDate, WallTime } from "@cadence/domain/time";
import { dayOfInstant, fromTimeValue, nlpClock, toDay } from "../../lib/utils/date-format";
import { today } from "../../lib/utils/user-zone";
import { useWeekLoad, usePlaceTask, useThoughtAsTask, CaptureColumnDrop } from "./placing";
import { toast } from "sonner";
import { toastUndo } from "../../lib/utils/undo-toast";
import { useUnprocessInbox } from "../../hooks/inbox/use-unprocess-inbox";
import { placementFor } from "../../lib/utils/task/suggested-placement";
import { Reveal } from "../shared/Reveal";
import { EmptyState } from "../tasks/EmptyState";
import { PageContent } from "../layout/PageLayout";
import { loadParse, useParseModule } from "../../hooks/use-nlp-parse";

const NO_DAY = { dueDate: null, scheduledStart: null, scheduledEnd: null };

type ParsedDay = { date?: LocalDate; time?: WallTime | null };

function dayFields(day: ParsedDay | undefined) {
    return {
        dueDate: day?.time ? null : (day?.date ?? null),
        scheduledStart: day?.date && day.time ? fromTimeValue(day.date, day.time) : null,
    };
}

function enabledDefinition(
    settings: ReturnType<typeof useSettings>["data"],
    activeDefinition: ReturnType<typeof useFocusViewStore.getState>["activeDefinition"],
) {
    return settings?.tasks.intelligence?.focusViewsEnabled === false ? null : activeDefinition;
}

function activeRowId(available: { id: string }[], focusedId: string | null) {
    return available.some((item) => item.id === focusedId) ? focusedId : available[0]?.id;
}

function selectionToolbar({
    count,
    lightest,
    busy,
    bulk,
    clear,
}: {
    count: number;
    lightest: LocalDate;
    busy: boolean;
    bulk: (date?: LocalDate, discard?: boolean) => void;
    clear: () => void;
}) {
    return (
        count > 0 && (
            <div
                role="toolbar"
                aria-label="Selected thoughts and tasks"
                data-capture-selection
                className="layer-floating-bar mobile-floating-action fixed bottom-8 left-1/2 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-wrap items-center gap-2 rounded-2xl border border-twilight-border bg-twilight-surface p-2 shadow-2xl animate-in fade-in slide-in-from-bottom-5 duration-300"
            >
                <span className="flex h-9 items-center rounded-full bg-accent-primary/20 px-3 text-xs font-semibold tabular-nums text-accent-primary">
                    {count} selected
                </span>
                <div className="order-last basis-full sm:order-none sm:basis-auto">
                    <CaptureDayChips lightest={lightest} onPlace={(day) => bulk(toDay(day))} disabled={busy} />
                </div>
                <Button
                    disabled={busy}
                    variant="ghost"
                    size="sm"
                    className="ml-auto text-feedback-error/80 hover:bg-feedback-error/10 hover:text-feedback-error sm:ml-0"
                    onClick={() => bulk(undefined, true)}
                >
                    <Trash2 size={14} aria-hidden />
                    Discard
                </Button>
                <Tip label="Clear selection" side="top">
                    <Button variant="ghost" size="icon" aria-label="Clear selection" onClick={clear}>
                        <X size={16} aria-hidden />
                    </Button>
                </Tip>
            </div>
        )
    );
}

function thoughtsHeaderAction({
    thoughtCount,
    sortableCount,
    busy,
    sortAll,
    openAssistant,
}: {
    thoughtCount: number;
    sortableCount: number;
    busy: boolean;
    sortAll: () => void;
    openAssistant: (message: string) => void;
}) {
    const sortAction = thoughtCount >= 5 && (
        <Button
            variant="subtle"
            size="sm"
            className="shrink-0 px-2.5"
            onClick={() =>
                openAssistant(
                    "Sort these thoughts in Capture with me. Suggest groups and task details for my approval. Leave kept notes alone unless I ask.",
                )
            }
        >
            Sort these with Cadence
        </Button>
    );
    return (
        (sortableCount > 0 || sortAction) && (
            <div className="flex flex-wrap items-center gap-2">
                {sortableCount > 0 && (
                    <Button
                        variant="subtle"
                        size="sm"
                        className="shrink-0 px-2.5"
                        disabled={busy}
                        onClick={() => sortAll()}
                    >
                        Sort all
                    </Button>
                )}
                {sortAction}
            </div>
        )
    );
}

function shortcutHints(isTouch: boolean, rowCount: number) {
    return (
        !isTouch &&
        rowCount > 0 && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-twilight-text-muted">
                {SHORTCUTS.map(([key, label]) => (
                    <span key={key} className="inline-flex items-center gap-1.5">
                        <kbd className={KBD}>{key}</kbd>
                        {label}
                    </span>
                ))}
            </p>
        )
    );
}

function extraFolds(olderFold: ReactNode, notes: InboxItem[], rows: (items: InboxItem[]) => ReactNode) {
    return (
        <>
            {olderFold}
            {notes.length > 0 && (
                <Fold title="Notes" icon={StickyNote} count={notes.length}>
                    {rows(notes)}
                </Fold>
            )}
        </>
    );
}

function emptyFeed(board: boolean) {
    return board ? (
        <PageContent width="full" verticalPadding="none" className="flex min-h-0 flex-1 flex-col pb-6 pt-2">
            <EmptyState variant="capture-board" />
        </PageContent>
    ) : (
        <div className="flex min-w-0 flex-col gap-6 pb-24">
            <EmptyState variant="capture" />
        </div>
    );
}

type FeedLayout = {
    ordered: { thoughts: InboxItem[]; tasks: unknown[] };
    rows: (items: InboxItem[]) => ReactNode;
    taskRows: ReactNode;
    empty: (icon: typeof Inbox, title: string) => ReactNode;
    toolbar: ReactNode;
    thoughtsAction: ReactNode;
    shortcuts: ReactNode;
};

function boardLayout({
    ordered,
    rows,
    taskRows,
    empty,
    toolbar,
    thoughtsAction,
    shortcuts,
    olderFold,
    notes,
}: FeedLayout & { olderFold: ReactNode; notes: InboxItem[] }) {
    return (
        <div className="flex h-full min-h-0 flex-col">
            {toolbar}
            <div className="flex min-h-0 flex-1 flex-col">
                <BucketedCollectionView
                    view="kanban"
                    fill
                    sections={[
                        {
                            key: "new",
                            title: "New",
                            icon: Inbox,
                            accentClass: "text-twilight-text-soft",
                            count: ordered.thoughts.length,
                            headerAction: thoughtsAction || undefined,
                            listContent: null,
                            boardContent: (
                                <CaptureColumnDrop column="new" className="min-h-full space-y-2">
                                    {rows(ordered.thoughts)}
                                    {!ordered.thoughts.length &&
                                        empty(Inbox, "Nothing new. Add a thought whenever you need.")}
                                    {olderFold}
                                </CaptureColumnDrop>
                            ),
                        },
                        {
                            key: "no-day",
                            title: "No day yet",
                            icon: CalendarClock,
                            accentClass: "text-twilight-text-soft",
                            count: ordered.tasks.length,
                            listContent: null,
                            boardContent: (
                                <CaptureColumnDrop column="no-day" className="min-h-full space-y-2">
                                    {taskRows}
                                    {!ordered.tasks.length && empty(CalendarClock, "No tasks waiting for a day.")}
                                </CaptureColumnDrop>
                            ),
                        },
                        ...(notes.length
                            ? [
                                  {
                                      key: "notes",
                                      title: "Notes",
                                      icon: StickyNote,
                                      accentClass: "text-twilight-text-soft",
                                      count: notes.length,
                                      listContent: null,
                                      boardContent: <div className="space-y-2">{rows(notes)}</div>,
                                  },
                              ]
                            : []),
                    ]}
                />
            </div>
            {shortcuts && <div className="shrink-0 px-4 pb-4 sm:px-6 lg:px-8">{shortcuts}</div>}
        </div>
    );
}

function listLayout({
    ordered,
    rows,
    taskRows,
    empty,
    toolbar,
    thoughtsAction,
    shortcuts,
    greet,
    newFold,
    dayFold,
    extraFolds,
}: FeedLayout & {
    greet: boolean;
    newFold: ReturnType<typeof useSectionFold>;
    dayFold: ReturnType<typeof useSectionFold>;
    extraFolds: ReactNode;
}) {
    return (
        <div className="flex min-w-0 flex-col gap-6 pb-24">
            {toolbar}
            {greet && ordered.thoughts.length > 0 && <CaptureWindow variant="band" />}
            <CaptureColumnDrop column="new">
                <section aria-label="New" className="flex flex-col gap-3">
                    <BucketedSectionHeader
                        title="New"
                        icon={Inbox}
                        accentClass="text-twilight-text-soft"
                        count={ordered.thoughts.length}
                        headerAction={thoughtsAction || undefined}
                        fold={newFold}
                    />
                    <Reveal open={newFold.open} id={newFold.id}>
                        <div className="space-y-2">{rows(ordered.thoughts)}</div>
                        {!ordered.thoughts.length &&
                            (greet ? (
                                <CaptureWindow variant="empty" />
                            ) : (
                                empty(Inbox, "Nothing new. Add a thought whenever you need.")
                            ))}
                    </Reveal>
                </section>
            </CaptureColumnDrop>
            <CaptureColumnDrop column="no-day">
                <section aria-label="No day yet" className="flex flex-col gap-3">
                    <BucketedSectionHeader
                        title="No day yet"
                        icon={CalendarClock}
                        accentClass="text-twilight-text-soft"
                        count={ordered.tasks.length}
                        fold={dayFold}
                    />
                    <Reveal open={dayFold.open} id={dayFold.id}>
                        <div className="space-y-2">{taskRows}</div>
                        {!ordered.tasks.length && empty(CalendarClock, "No tasks waiting for a day.")}
                    </Reveal>
                </section>
            </CaptureColumnDrop>
            {extraFolds}
            {shortcuts}
        </div>
    );
}

export function HoldingFeed({
    onSelectTask,
    onClarifyInboxItem,
    view = "list",
    greet = false,
}: {
    onSelectTask: (id: string) => void;
    onClarifyInboxItem: (id: string) => void;
    view?: "list" | "kanban";
    greet?: boolean;
}) {
    const feed = useCaptureFeed();
    const { isTouch } = useShellMode();
    const { lightest } = useWeekLoad(today());
    const { captureOrder, activeDefinition } = useFocusViewStore(
        useShallow((state) => ({ captureOrder: state.captureOrder, activeDefinition: state.activeDefinition })),
    );
    const { data: settings } = useSettings();
    const [selected, setSelected] = useState<Set<string>>(() => new Set());
    const [focusedId, setFocusedId] = useState<string | null>(null);
    const [busy, startBusy] = useTransition();
    const process = useProcessInboxToTask();
    const unprocess = useUnprocessInbox();
    const status = useCaptureActions();
    const updateTask = useUpdateTask();
    const placeTask = usePlaceTask();
    const openAssistant = useAssistantStore((s) => s.requestMessage);
    const definition = enabledDefinition(settings, activeDefinition);
    const parse = useParseModule(captureOrder === "priority" || Boolean(definition));
    const ordered = useMemo(() => {
        const rank = (item: InboxItem) => {
            if (!parse)
                return {
                    item,
                    priority: 0,
                    effort: null,
                    state: "ACTIVE",
                    projectId: null,
                    dueDate: null,
                    scheduledStart: null,
                };
            const parsed = parse({
                input: item.rawText,
                sourceSurface: "inbox",
                clock: nlpClock(),
                dateStyle: settings?.dateTime.dateStyle,
            });
            const priority = parsed.entities.find((e) => e.type === "priority")?.normalizedValue as number | undefined;
            const day = parsed.entities.find((e) => e.type === "due_date" || e.type === "scheduled_start")
                ?.normalizedValue as ParsedDay | undefined;
            return {
                item,
                priority: priority ?? 0,
                effort: cueEffortOf(item.rawText),
                state: "ACTIVE",
                projectId: null,
                ...dayFields(day),
            };
        };
        const compare = (a: { priority: number; createdAt: string; id: string }, b: typeof a) => {
            if (captureOrder === "priority" && a.priority !== b.priority) return b.priority - a.priority;
            const chronological = b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
            return captureOrder === "oldest" ? -chronological : chronological;
        };
        const thoughts = (items: InboxItem[]) => {
            let ranked = items.map(rank);
            if (definition)
                ranked =
                    definition.waitingOnly || definition.projectIds.length || definition.states.includes("WAITING")
                        ? []
                        : applyFocusView(ranked, definition, { clock: nlpClock(), dayOf: dayOfInstant });
            return ranked
                .sort((a, b) => compare({ ...a.item, priority: a.priority }, { ...b.item, priority: b.priority }))
                .map((r) => r.item);
        };
        return {
            thoughts: thoughts(feed.thoughts),
            older: thoughts(feed.older),
            tasks: (definition
                ? applyFocusView(feed.tasks, definition, { clock: nlpClock(), dayOf: dayOfInstant })
                : [...feed.tasks]
            ).sort(compare),
        };
    }, [feed.thoughts, feed.older, feed.tasks, definition, captureOrder, settings?.dateTime.dateStyle, parse]);
    const toggle = (id: string) =>
        setSelected((old) => {
            const next = new Set(old);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    const asTask = useThoughtAsTask();
    const bulk = (date?: LocalDate, discard = false) => {
        if (busy) return;
        startBusy(async () => {
            try {
                const parseText = await loadParse();
                for (const item of [...feed.thoughts, ...feed.older, ...feed.notes].filter((i) => selected.has(i.id))) {
                    if (discard) await status.setStatus(item, "discarded");
                    else
                        await process.mutateAsync({
                            ...asTask(item, parseText),
                            ...(date ? { scheduledDay: date } : NO_DAY),
                        });
                    setSelected((old) => {
                        const next = new Set(old);
                        next.delete(item.id);
                        return next;
                    });
                }
                for (const task of feed.tasks.filter((t) => selected.has(t.id))) {
                    if (discard) {
                        await updateTask.mutateAsync({ id: task.id, state: "ARCHIVED" });
                        toast.message("Discarded", {
                            action: {
                                label: "Undo",
                                onClick: () => updateTask.mutate({ id: task.id, state: task.state }),
                            },
                        });
                    } else if (date) await placeTask(task, date);
                    setSelected((old) => {
                        const next = new Set(old);
                        next.delete(task.id);
                        return next;
                    });
                }
            } catch {
                toast.error("Some items couldn't be changed. They remain selected.");
            }
        });
    };
    const sortable = [...feed.thoughts, ...feed.older].filter((item) => placementFor(item));
    const sortAll = () => {
        if (busy || sortable.length === 0) return;
        startBusy(async () => {
            const placed: { item: InboxItem; taskId: string }[] = [];
            try {
                const parseText = await loadParse();
                for (const item of sortable) {
                    const task = await process.mutateAsync({ ...asTask(item, parseText), ...NO_DAY, silent: true });
                    if (task) placed.push({ item, taskId: task.id });
                }
            } catch {
                toast.error("Some thoughts couldn't be sorted. They stay in New.");
            }
            if (placed.length)
                toastUndo(
                    `Sorted ${placed.length} ${placed.length === 1 ? "thought" : "thoughts"}`,
                    () => placed.forEach(({ item, taskId }) => unprocess.mutate({ id: item.id, taskId, item })),
                    { description: "Placed in their lists, no day yet" },
                );
        });
    };
    const available = [...ordered.thoughts, ...ordered.tasks, ...ordered.older, ...feed.notes];
    const activeId = activeRowId(available, focusedId);
    const board = view === "kanban";
    const newFold = useSectionFold("new");
    const dayFold = useSectionFold("no-day");
    const { data: subtasksByTaskId = {} } = useSubtasksByTaskIds(ordered.tasks.map((t) => t.id));
    const rows = (items: InboxItem[]) => (
        <FirstRows>
            {items.map((item) => (
                <CaptureRow
                    key={item.id}
                    item={item}
                    lightest={lightest}
                    onOpen={() => onClarifyInboxItem(item.id)}
                    selected={selected.has(item.id)}
                    onToggleSelection={() => toggle(item.id)}
                    tabIndex={activeId === item.id ? 0 : -1}
                    onFocusRow={() => setFocusedId(item.id)}
                    stacked={board}
                />
            ))}
        </FirstRows>
    );
    const toolbar = selectionToolbar({
        count: selected.size,
        lightest,
        busy,
        bulk,
        clear: () => setSelected(new Set()),
    });
    const thoughtsAction = thoughtsHeaderAction({
        thoughtCount: feed.thoughts.length,
        sortableCount: sortable.length,
        busy,
        sortAll,
        openAssistant,
    });
    const taskRows = (
        <FirstRows>
            {ordered.tasks.map((task) => (
                <CaptureRow
                    key={task.id}
                    task={task}
                    subtasks={subtasksByTaskId[task.id]}
                    lightest={lightest}
                    onOpen={() => onSelectTask(task.id)}
                    selected={selected.has(task.id)}
                    onToggleSelection={() => toggle(task.id)}
                    tabIndex={activeId === task.id ? 0 : -1}
                    onFocusRow={() => setFocusedId(task.id)}
                    stacked={board}
                />
            ))}
        </FirstRows>
    );
    const empty = (icon: typeof Inbox, title: string) => (
        <EmptyState compact icon={icon} title={title} description={null} />
    );
    const shortcuts = shortcutHints(isTouch, available.length);
    const olderFold = ordered.older.length > 0 && (
        <Fold title="Older" icon={History} count={ordered.older.length}>
            {rows(ordered.older)}
        </Fold>
    );
    if (feed.isEmpty) return emptyFeed(board);
    const layout = { ordered, rows, taskRows, empty, toolbar, thoughtsAction, shortcuts };
    if (board) return boardLayout({ ...layout, olderFold, notes: feed.notes });
    return listLayout({ ...layout, greet, newFold, dayFold, extraFolds: extraFolds(olderFold, feed.notes, rows) });
}

const SHORTCUTS = [
    ["1", "Today"],
    ["2", "Tomorrow"],
    ["3", "No day yet"],
    ["x", "Tick off"],
    ["↵", "Details"],
    ["⌫", "Discard"],
    ["Space", "Select"],
] as const;

function Fold({
    title,
    icon: Icon,
    count,
    children,
}: {
    title: string;
    icon: LucideIcon;
    count: number;
    children: ReactNode;
}) {
    const [open, setOpen] = useState(false);
    const id = useId();
    return (
        <div>
            <Tip label={open ? "Collapse" : "Expand"}>
                <button
                    type="button"
                    onClick={() => setOpen((value) => !value)}
                    aria-expanded={open}
                    aria-controls={id}
                    className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg text-left"
                >
                    <ChevronRight
                        size={14}
                        aria-hidden
                        className={`text-twilight-text-soft transition-transform duration-200 ${open ? "rotate-90" : ""}`}
                    />
                    <Icon size={14} aria-hidden="true" className="shrink-0 text-twilight-text-soft" />
                    <span className="text-[12px] font-semibold uppercase tracking-[0.18em] text-twilight-text">
                        {title}
                    </span>
                    <span className="ml-1 text-[12px] tabular-nums text-twilight-text-soft/90">{count}</span>
                    <span className="h-px flex-1 bg-gradient-to-r from-wash/[0.08] via-twilight-border/20 to-transparent" />
                </button>
            </Tip>
            <Reveal open={open} id={id}>
                <div className="mb-2 mt-1 space-y-2">{children}</div>
            </Reveal>
        </div>
    );
}
