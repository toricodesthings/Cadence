import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { DndContext, DragOverlay, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { MouseSensor } from "../../lib/utils/dnd";
import type { Task } from "@cadence/contracts/task";
import type { InboxItem } from "@cadence/contracts/inbox";
import { useTasks } from "../../hooks/tasks/use-tasks";
import { useUpdateTask } from "../../hooks/tasks/use-update-task";
import { addDays, type LocalDate } from "@cadence/domain/time";
import { placementLabel, placementReceipt } from "../../lib/utils/date-format";
import { toastName } from "../../lib/utils/undo-toast";
import { CADENCE_UNDO_DURATION } from "../../lib/utils/cadence-toast";
import { proposalTime } from "../../lib/planning/day-plan";
import { dayLoads, lightestDay } from "../../lib/utils/task/day-load";
import { useEffortGuess } from "../../hooks/tasks/use-effort-guess";
import { useLoadShare } from "../../hooks/sharing/use-load-share";
import { useFindTime } from "../../hooks/tasks/use-find-time";
import { PlaceReceiptToast } from "../tasks/FindTimeToast";
import { useSettings } from "../../hooks/core/use-settings";
import { useEditableProjects } from "../../hooks/projects/use-own-projects";
import { useProcessInboxToTask } from "../../hooks/inbox/use-process-inbox-to-task";
import { overridesOf, placementFor } from "../../lib/utils/task/suggested-placement";
import { computeNlp, loadParse, TASK_FIELDS, type ParseFn } from "../../hooks/use-nlp-parse";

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
        const dismissedEntityIds = item.analysis?.dismissedEntityIds ?? [];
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
