import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useNavigate } from "react-router";
import { DndContext, DragOverlay, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { MouseSensor } from "../../lib/utils/dnd";
import { motion } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Task } from "@cadence/contracts/task";
import type { InboxItem } from "@cadence/contracts/inbox";
import { UtilitySheet } from "../shared/UtilitySheet";
import { DatePicker } from "../shared/DatePicker";
import { TaskCard } from "../tasks/TaskCard";
import { EmptyState } from "../tasks/EmptyState";
import { Button } from "../primitives/Button";
import { useTasks } from "../../hooks/tasks/use-tasks";
import { useUpdateTask } from "../../hooks/tasks/use-update-task";
import { addDays, type LocalDate } from "@cadence/domain/time";
import { taskDay } from "@cadence/domain/task-recurrence";
import {
    formatShortDateLabel,
    formatWeekdayNarrow,
    placementLabel,
    placementReceipt,
} from "../../lib/utils/date-format";
import { toastName } from "../../lib/utils/undo-toast";
import { CADENCE_UNDO_DURATION } from "../../lib/utils/cadence-toast";
import { proposalTime } from "../../lib/planning/day-plan";
import { getUserZone, useToday } from "../../lib/utils/user-zone";
import { dayLoads, dayMinutes, formatDayMinutes, lightestDay, loadWord } from "../../lib/utils/task/day-load";
import { useDurationGuesser } from "../../hooks/ai/use-duration-guess";
import { useEffortGuess } from "../../hooks/tasks/use-effort-guess";
import { useLoadShare } from "../../hooks/sharing/use-load-share";
import { FindTimeDayContext, useFindTime } from "../../hooks/tasks/use-find-time";
import { PlanningOfferProvider, usePlanningOffers } from "../../hooks/ai/use-planning-offers";
import { PlanningOfferChip } from "../tasks/PlanningOfferChip";
import { PlaceReceiptToast } from "../tasks/FindTimeToast";
import { useSettings } from "../../hooks/core/use-settings";
import { useEditableProjects } from "../../hooks/projects/use-own-projects";
import { useProcessInboxToTask } from "../../hooks/inbox/use-process-inbox-to-task";
import { overridesOf, placementFor } from "../../lib/utils/task/suggested-placement";
import { computeNlp, loadParse, TASK_FIELDS, type ParseFn } from "../../hooks/use-nlp-parse";

export const dayLabel = (day: LocalDate) => formatShortDateLabel(day);

export function useWeekLoad(start: LocalDate, enabled = true, days = 7) {
    const end = addDays(start, days - 1);
    const { data: tasks = [] } = useTasks({ state: "ACTIVE", range: { from: start, to: end }, enabled });
    const guessOf = useEffortGuess();
    const shareOf = useLoadShare();
    const loads = dayLoads(
        tasks.filter((t) => !t.isHabit),
        start,
        days,
        (task) => guessOf(task)?.level,
        shareOf,
    );
    return { tasks, loads, lightest: lightestDay(new Map([...loads].slice(0, 7)))! };
}

export const PLACE_DROP = "place:";

export const CAPTURE_COLUMN_DROP = "capture-column:";
export type CaptureColumn = "new" | "no-day";

type PlaceDragData = { title: string; onPlace: (day: LocalDate) => void; onColumn?: (column: CaptureColumn) => void };

export function CaptureColumnDrop({
    column,
    className = "",
    children,
}: {
    column: CaptureColumn;
    className?: string;
    children: ReactNode;
}) {
    const { setNodeRef, isOver } = useDroppable({ id: `${CAPTURE_COLUMN_DROP}${column}` });
    return (
        <div
            ref={setNodeRef}
            className={`${className} rounded-[28px] transition-shadow ${isOver ? "ring-2 ring-accent-primary/40" : ""}`}
        >
            {children}
        </div>
    );
}

export function PlaceDndProvider({ children }: { children: ReactNode }) {
    const [active, setActive] = useState<string | null>(null);
    const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }));
    return (
        <DndContext
            sensors={sensors}
            onDragStart={(e) => setActive((e.active.data.current as PlaceDragData | undefined)?.title ?? null)}
            onDragCancel={() => setActive(null)}
            onDragEnd={({ active: drag, over }) => {
                setActive(null);
                const id = String(over?.id ?? "");
                const data = drag.data.current as PlaceDragData | undefined;
                if (id.startsWith(PLACE_DROP)) data?.onPlace(id.slice(PLACE_DROP.length));
                if (id.startsWith(CAPTURE_COLUMN_DROP))
                    data?.onColumn?.(id.slice(CAPTURE_COLUMN_DROP.length) as CaptureColumn);
            }}
        >
            {children}
            <DragOverlay dropAnimation={null}>
                {active && (
                    <div className="max-w-xs cursor-grabbing truncate rounded-2xl border border-accent-primary/40 bg-twilight-surface px-4 py-2.5 text-sm font-medium text-twilight-text shadow-[0_16px_48px_rgba(0,0,0,0.5)] backdrop-blur-md">
                        {active}
                    </div>
                )}
            </DragOverlay>
        </DndContext>
    );
}

export function PlaceDraggable({
    id,
    title,
    onPlace,
    onColumn,
    className = "",
    children,
}: { id: string; className?: string; children: ReactNode } & PlaceDragData) {
    const { setNodeRef, listeners, isDragging } = useDraggable({
        id,
        data: { title, onPlace, onColumn } satisfies PlaceDragData,
    });
    return (
        <div
            ref={setNodeRef}
            {...listeners}
            data-dnd-draggable="true"
            className={`${className} ${isDragging ? "opacity-40" : ""}`}
        >
            {children}
        </div>
    );
}

export function usePlaceTask() {
    const updateTask = useUpdateTask();
    const find = useFindTime();
    return async (task: Task, day: LocalDate) => {
        const placed = { dueDate: day, endDate: null, scheduledStart: null, scheduledEnd: null };
        await updateTask.mutateAsync({ id: task.id, ...placed });
        const undo = () =>
            updateTask.mutate({
                id: task.id,
                dueDate: task.dueDate,
                endDate: task.endDate,
                scheduledStart: task.scheduledStart,
                scheduledEnd: task.scheduledEnd,
            });
        const description = task.projectId ? placementLabel(day) : placementReceipt(day);
        const show = (offerFor: string | null) =>
            toast.custom(
                (id) => (
                    <PlaceReceiptToast
                        id={id}
                        title={toastName(task.title)}
                        description={description}
                        offer={offerFor}
                        onOffer={() => void find.run({ ...task, ...placed }, { day })}
                        onUndo={undo}
                    />
                ),
                { id: `place-${task.id}`, duration: CADENCE_UNDO_DURATION },
            );
        show(null);
        try {
            const plan = await find.planFor({ ...task, ...placed }, day);
            if (plan.proposals[0]) show(proposalTime(plan.proposals[0].start));
        } catch {}
    };
}

export function useThoughtAsTask() {
    const { data: settings } = useSettings();
    const { data: projects = [] } = useEditableProjects();
    return (item: InboxItem, parseText: ParseFn) => {
        const overrides = overridesOf(item);
        const dismissedEntityIds = (item.analysis?.dismissedEntityIds ?? []) as string[];
        const dateStyle = settings?.dateTime.dateStyle ?? "mdy";
        const draft = computeNlp(parseText, {
            input: item.rawText,
            projects,
            tags: [],
            dismissedEntityIds,
            sourceSurface: "inbox",
            dateStyle,
            capabilities: TASK_FIELDS,
        });
        const where = placementFor(item, { cue: draft.projectId });
        return {
            inboxItemId: item.id,
            rawText: item.rawText,
            title: overrides.title ?? draft.cleanedTitle,
            projectId: where?.projectId ?? null,
            sectionId: where?.sectionId ?? null,
            tagIds: overrides.tagIds,
            reminderAt: draft.fields.reminderAt,
            notBefore: draft.fields.notBefore,
            nlp: {
                rawInput: item.rawText,
                sourceSurface: "inbox" as const,
                dateStyle,
                dismissedEntityIds,
                userOverrides: overrides,
            },
        };
    };
}

export function usePlaceThought() {
    const asTask = useThoughtAsTask();
    const process = useProcessInboxToTask();
    return async (item: InboxItem, day: LocalDate) =>
        process.mutateAsync({ ...asTask(item, await loadParse()), scheduledDay: day });
}

const CHIP = "touch-target inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium";
const CHIP_IDLE = "surface-control text-twilight-text-soft";

function sizedNoteOf(minutes: number, unsized: number) {
    if (minutes <= 0) return "";
    return ` · about ${formatDayMinutes(minutes)}${unsized ? ` · ${unsized} not sized` : ""}`;
}

function placeFooter({
    task,
    selected,
    place,
    close,
    navigate,
}: {
    task: Task | null;
    selected: LocalDate;
    place: (task: Task, day: LocalDate) => unknown;
    close: () => void;
    navigate: ReturnType<typeof useNavigate>;
}) {
    return (
        <div className="border-t border-twilight-border px-4 pb-4 pt-3">
            {task ? (
                <Button
                    type="button"
                    className="min-h-12 w-full"
                    onClick={() => {
                        void Promise.resolve(place(task, selected))
                            .then(close)
                            .catch(() => {});
                    }}
                >
                    Place on {dayLabel(selected)}
                </Button>
            ) : (
                <Button
                    type="button"
                    variant="secondary"
                    className="min-h-12 w-full"
                    onClick={() => {
                        close();
                        navigate(`/schedule?date=${selected}`);
                    }}
                >
                    Open in Schedule
                </Button>
            )}
        </div>
    );
}

export function PlaceSheet({
    open,
    task,
    onClose,
    onOpenTask,
    onPlace,
}: {
    open: boolean;
    task: Task | null;
    onClose: () => void;
    onOpenTask: (taskId: string) => void;
    onPlace?: (task: Task, day: LocalDate) => void;
}) {
    const navigate = useNavigate();
    const defaultPlace = usePlaceTask();
    const place = onPlace ?? defaultPlace;
    const todayIso = useToday();
    const [stripStart, setStripStart] = useState<LocalDate>(todayIso);
    const [picked, setPicked] = useState<LocalDate | null>(null);
    const { tasks, loads, lightest } = useWeekLoad(stripStart, open);
    const selected = picked ?? (task && stripStart === todayIso ? lightest : stripStart);
    const dayTasks = tasks.filter((t) => taskDay(t, getUserZone()) === selected);
    const offers = usePlanningOffers(open ? dayTasks : []);
    const guessOf = useDurationGuesser();
    const { minutes, unsized } = dayMinutes(dayTasks, guessOf);
    const sizedNote = sizedNoteOf(minutes, unsized);

    const close = () => {
        onClose();
        setPicked(null);
        setStripStart(todayIso);
    };
    const jump = (day: LocalDate) => {
        setStripStart(day);
        setPicked(day);
    };
    const shift = (days: number) => {
        const next = addDays(stripStart, days);
        setStripStart(next);
        setPicked(next);
    };

    const band = (
        <div className="shrink-0 space-y-3 border-b border-twilight-border px-4 py-3">
            <div className="flex items-center gap-2">
                <DatePicker
                    label="Pick a date"
                    value={selected}
                    onChange={(date) => date && jump(date)}
                    className="min-w-0 flex-1"
                >
                    <Button
                        variant="ghost"
                        size="none"
                        type="button"
                        className="min-w-0 flex-1 flex-col items-start gap-0 rounded-xl text-left font-normal hover:bg-transparent"
                    >
                        <span className="block truncate font-display text-lg font-semibold text-twilight-text">
                            {dayLabel(selected)}
                        </span>
                        <span className="text-sm text-twilight-text-soft">
                            {loadWord(loads.get(selected) ?? 0)} day{sizedNote} · tap to pick a date
                        </span>
                    </Button>
                </DatePicker>
                {selected !== todayIso && (
                    <Button
                        variant="ghost"
                        size="none"
                        type="button"
                        onClick={() => jump(todayIso)}
                        className={`${CHIP} ${CHIP_IDLE} font-sans`}
                    >
                        Today
                    </Button>
                )}
            </div>

            <div className="flex items-center gap-1">
                <Button
                    variant="ghost"
                    size="none"
                    type="button"
                    onClick={() => shift(-7)}
                    aria-label="Previous week"
                    className="mobile-icon-button shrink-0"
                >
                    <ChevronLeft size={18} aria-hidden="true" />
                </Button>
                <motion.div
                    drag="x"
                    dragConstraints={{ left: 0, right: 0 }}
                    dragElastic={0.2}
                    onDragEnd={(_, info) => {
                        if (Math.abs(info.offset.x) > 50) shift(info.offset.x < 0 ? 7 : -7);
                    }}
                    className="grid flex-1 grid-cols-7 gap-1 touch-pan-y"
                >
                    {[...loads].map(([iso, load]) => {
                        const isSel = iso === selected;
                        return (
                            <Button
                                variant="ghost"
                                size="none"
                                key={iso}
                                type="button"
                                onClick={() => setPicked(iso)}
                                aria-pressed={isSel}
                                aria-label={`${dayLabel(iso)}, ${loadWord(load)}`}
                                className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl text-twilight-text transition-colors ${
                                    isSel
                                        ? "bg-accent-primary text-twilight-void hover:bg-accent-primary hover:text-twilight-void"
                                        : iso === todayIso
                                          ? "ring-1 ring-accent-primary/50 hover:text-twilight-text"
                                          : "hover:surface-item hover:text-twilight-text"
                                }`}
                            >
                                <span
                                    className={`text-[10px] font-semibold uppercase ${isSel ? "" : "text-twilight-text-muted"}`}
                                >
                                    {formatWeekdayNarrow(iso)}
                                </span>
                                <span className="text-base font-semibold">{Number(iso.slice(8, 10))}</span>
                                <span
                                    aria-hidden="true"
                                    className={`h-1 rounded-full ${isSel ? "bg-twilight-void/60" : "bg-accent-primary/70"}`}
                                    style={{ width: `${Math.min(load, 6) * 3}px` }}
                                />
                            </Button>
                        );
                    })}
                </motion.div>
                <Button
                    variant="ghost"
                    size="none"
                    type="button"
                    onClick={() => shift(7)}
                    aria-label="Next week"
                    className="mobile-icon-button shrink-0"
                >
                    <ChevronRight size={18} aria-hidden="true" />
                </Button>
            </div>
        </div>
    );

    const footer = placeFooter({ task, selected, place, close, navigate });

    return (
        <UtilitySheet
            title={task ? `Place “${task.title}”` : "Pick a day"}
            open={open}
            onClose={close}
            band={band}
            footer={footer}
        >
            <section aria-label={`On ${dayLabel(selected)}`} className="space-y-2">
                <h3 className="px-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-twilight-text-muted">
                    On {dayLabel(selected)}
                </h3>
                {dayTasks.length ? (
                    <FindTimeDayContext.Provider value={selected}>
                        <PlanningOfferProvider shown={offers.shown}>
                            <div className="flex flex-col gap-0.5">
                                {dayTasks.map((t) => (
                                    <div key={t.id}>
                                        <TaskCard
                                            task={t}
                                            onSelect={(id) => {
                                                close();
                                                onOpenTask(id);
                                            }}
                                        />
                                        {offers.task?.id === t.id && offers.kind ? (
                                            <div className="px-3 pb-2">
                                                <PlanningOfferChip
                                                    kind={offers.kind}
                                                    onAccept={offers.accept}
                                                    onNotNow={offers.notNow}
                                                />
                                            </div>
                                        ) : null}
                                    </div>
                                ))}
                            </div>
                        </PlanningOfferProvider>
                    </FindTimeDayContext.Provider>
                ) : (
                    <EmptyState variant="place" size="inline" title="Wide open." description="Room to breathe." />
                )}
            </section>
        </UtilitySheet>
    );
}
