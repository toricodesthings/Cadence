import { TaskMetadata } from "./TaskMetadata";
import { useState, Suspense, type ElementType } from "react";
import {
    Calendar,
    CalendarRange,
    CheckCircle2,
    Columns3,
    EyeOff,
    Hourglass,
    ListChecks,
    Repeat,
    StickyNote,
    Tag,
    UserCheck,
} from "lucide-react";
import type { Task } from "@cadence/contracts/task";
import { formatMinutes } from "@cadence/domain/duration-chips";
import { useSections } from "../../hooks/sections/use-sections";
import { useAddTaskTag, useRemoveTaskTag } from "../../hooks/tags/use-task-tags";
import { useSubtasks } from "../../hooks/tasks/use-subtasks";
import { useTaskNote } from "../../hooks/tasks/use-task-note";
import { PRIORITY_CONFIG } from "../../lib/constants/priority";
import { formatShortDate } from "../../lib/utils/date-format";
import {
    getTaskRecurrenceSummary,
    getTaskScheduleSummary,
    isPassiveTimetableTask,
    scheduleFieldLabelOf,
} from "../../lib/utils/task/task-scheduling";
import { Skeleton } from "../primitives/Skeleton";
import { AppPane } from "../shared/AppPane";
import { CARD, FieldBlock, FieldRow, PanelHeader, PanelTrigger } from "../shared/DetailPanelSections";
import { DetailPanelLayout } from "../shared/DetailPanelLayout";
import { Reveal } from "../shared/Reveal";
import { TagField } from "./TagField";
import { TaskReminderRow } from "./TaskReminderRow";
import { EFFORT_OPTIONS, PRIORITY_OPTIONS } from "./task-choice-options";
import { TaskCheckbox } from "./TaskCheckbox";
import { lazyNamed } from "../shared/lazy-named";

const TaskNoteInline = lazyNamed(() => import("./TaskNoteInline"), "TaskNoteInline");

type Fact = { icon: ElementType; label: string; value: string; tone?: string };

type MaybeFact = Fact | false | null | undefined | "" | 0;

function stateFacts(task: Task): MaybeFact[] {
    return [
        task.state === "WAITING" && { icon: UserCheck, label: "Waiting on", value: task.waitingOn || "Someone" },
        task.state === "COMPLETE" && {
            icon: CheckCircle2,
            label: "Complete",
            value: task.completedAt ? formatShortDate(task.completedAt) : "Done",
            tone: "text-feedback-success",
        },
    ];
}

function scheduleFacts(task: Task): MaybeFact[] {
    const schedule = getTaskScheduleSummary(task);
    const recurrence = getTaskRecurrenceSummary(task);
    return [
        (schedule || recurrence) && {
            icon: schedule?.isDuration ? CalendarRange : Calendar,
            label: scheduleFieldLabelOf(task),
            value: recurrence?.label ?? schedule?.primaryLabel ?? "",
        },
    ];
}

function timingFacts(task: Task): MaybeFact[] {
    const recurrence = getTaskRecurrenceSummary(task);
    return [
        task.recurrenceRule &&
            recurrence?.detailLabel && { icon: Repeat, label: "Repeats", value: recurrence.detailLabel },
        task.durationEstimate &&
            !task.scheduledStart && { icon: Hourglass, label: "Takes", value: formatMinutes(task.durationEstimate) },
        task.notBefore && { icon: EyeOff, label: "Hidden until", value: formatShortDate(task.notBefore) },
    ];
}

function useFacts(task: Task): Fact[] {
    const { data: sections = [] } = useSections(task.projectId);
    const priority = PRIORITY_OPTIONS.find((p) => p.value === task.priority && p.value > 0);
    const effort = EFFORT_OPTIONS.find((e) => e.value === task.effort);
    const section = sections.find((s) => s.id === task.sectionId);
    const facts: MaybeFact[] = [
        ...stateFacts(task),
        ...scheduleFacts(task),
        ...timingFacts(task),
        priority && {
            icon: priority.icon,
            label: "Priority",
            value: priority.label,
            tone: PRIORITY_CONFIG[priority.value].color,
        },
        effort && { icon: effort.icon, label: "Effort", value: effort.label },
        section && { icon: Columns3, label: "Section", value: section.name },
    ];
    return facts.filter((f): f is Fact => Boolean(f));
}

type ViewSubtask = NonNullable<ReturnType<typeof useSubtasks>["data"]>[number];

function subtaskSummaryOf(subtasks: ViewSubtask[]) {
    const done = subtasks.filter((s) => s.isComplete).length;
    return subtasks.length ? `${done}/${subtasks.length} complete` : "No subtasks";
}

const noteSummaryOf = (words: number) =>
    words ? `${words.toLocaleString()} word${words === 1 ? "" : "s"}` : "No notes";

function FactList({ facts }: { facts: Fact[] }) {
    if (!facts.length) return null;
    return (
        <section className={`${CARD} flex flex-col px-4 py-1.5`} aria-label="Details">
            {facts.map((fact) => (
                <FieldRow key={fact.label} icon={fact.icon} label={fact.label}>
                    <span className={`truncate text-right text-[13px] ${fact.tone ?? "text-twilight-text-soft"}`}>
                        {fact.value}
                    </span>
                </FieldRow>
            ))}
        </section>
    );
}

function NotesPane({
    taskId,
    open,
    mounted,
    loaded,
    words,
    summary,
    onToggle,
}: {
    taskId: string;
    open: boolean;
    mounted: boolean;
    loaded: boolean;
    words: number;
    summary: string;
    onToggle: () => void;
}) {
    return (
        <>
            {mounted ? (
                <div className={open ? `${CARD} flex shrink-0 flex-col gap-2 px-4 py-3` : "hidden"}>
                    <PanelHeader title="Notes" summary={summary} onDone={onToggle} />
                    <Suspense fallback={<Skeleton className="h-40 w-full rounded-2xl" />}>
                        <TaskNoteInline taskId={taskId} readOnly present={open} />
                    </Suspense>
                </div>
            ) : null}
            {!loaded ? (
                <Skeleton className="h-16 w-full shrink-0 rounded-2xl" aria-hidden="true" />
            ) : open ? null : (
                <PanelTrigger icon={StickyNote} title="Notes" summary={summary} onOpen={words ? onToggle : undefined} />
            )}
        </>
    );
}

function SubtaskPane({
    open,
    subtasks,
    summary,
    onToggle,
}: {
    open: boolean;
    subtasks: ViewSubtask[];
    summary: string;
    onToggle: () => void;
}) {
    return (
        <>
            {open ? null : (
                <PanelTrigger
                    icon={ListChecks}
                    title="Subtasks"
                    summary={summary}
                    onOpen={subtasks.length ? onToggle : undefined}
                />
            )}
            <Reveal open={open} className={`${CARD} flex flex-col px-4 py-3`}>
                <PanelHeader title="Subtasks" summary={summary} onDone={onToggle} />
                <ul className="mt-2 flex flex-col">
                    {subtasks.map((subtask) => (
                        <li key={subtask.id} className="flex min-h-11 items-center gap-3">
                            <TaskCheckbox subtask={subtask} compact readOnly />
                            <span
                                className={`min-w-0 flex-1 text-sm ${subtask.isComplete ? "text-twilight-text-muted line-through" : "text-twilight-text-soft"}`}
                            >
                                {subtask.title}
                            </span>
                        </li>
                    ))}
                </ul>
            </Reveal>
        </>
    );
}

type TaskViewPanelProps = {
    task: Task;
    onClose: () => void;
    detailMode?: "peek" | "focus";
    onDetailModeChange?: (mode: "peek" | "focus") => void;
};

function useOpenPane(hasNote: boolean) {
    const [open, setOpen] = useState<"notes" | "subtasks" | null>(null);
    const [autoOpened, setAutoOpened] = useState(false);
    const [noteMounted, setNoteMounted] = useState(false);
    if (hasNote && !autoOpened) {
        setAutoOpened(true);
        setOpen((current) => current ?? "notes");
    }
    if (open === "notes" && !noteMounted) setNoteMounted(true);
    const toggle = (pane: "notes" | "subtasks") => () => setOpen((current) => (current === pane ? null : pane));
    return { open, toggle, noteMounted };
}

export function TaskViewPanel({ task, onClose, detailMode = "peek", onDetailModeChange }: TaskViewPanelProps) {
    const facts = useFacts(task);
    const { data: subtasks = [] } = useSubtasks(task.id);
    const { state: noteState } = useTaskNote(task.id);
    const addTagAssoc = useAddTaskTag();
    const removeTagAssoc = useRemoveTaskTag();
    const words = (noteState?.body ?? "").trim().split(/\s+/).filter(Boolean).length;
    const subtaskSummary = subtaskSummaryOf(subtasks);
    const noteSummary = noteSummaryOf(words);
    const { open, toggle, noteMounted } = useOpenPane(words > 0);

    return (
        <DetailPanelLayout
            mode={detailMode}
            onModeChange={onDetailModeChange}
            onClose={onClose}
            closeLabel="Close task details"
            title={isPassiveTimetableTask(task) ? "Fixed" : "Task"}
            leading={<TaskCheckbox task={task} compact />}
        >
            <section className={`${CARD} shrink-0 px-5 py-4`}>
                <h2 className="font-display text-[1.3rem] font-semibold leading-[1.25] tracking-[-0.025em] text-twilight-text">
                    {task.title}
                </h2>
            </section>

            <FactList facts={facts} />

            <AppPane
                value={task.linkedAppId}
                url={task.linkedUrl}
                title={task.title}
                kind="task"
                open={false}
                onOpenChange={() => {}}
                onChange={() => {}}
                readOnly
            />

            <NotesPane
                taskId={task.id}
                open={open === "notes"}
                mounted={noteMounted}
                loaded={!!noteState?.loaded}
                words={words}
                summary={noteSummary}
                onToggle={toggle("notes")}
            />

            <SubtaskPane
                open={open === "subtasks"}
                subtasks={subtasks}
                summary={subtaskSummary}
                onToggle={toggle("subtasks")}
            />

            <fieldset className={`${CARD} flex flex-col px-4 py-1.5`} aria-label="Personal reminder and tags">
                <TaskReminderRow task={task} />
                <FieldBlock icon={Tag} label="Tags">
                    <TagField
                        tagIds={task.tagIds ?? []}
                        onAdd={(id) => addTagAssoc.mutate({ taskId: task.id, tagId: id })}
                        onRemove={(id) => removeTagAssoc.mutate({ taskId: task.id, tagId: id })}
                    />
                </FieldBlock>
            </fieldset>

            <TaskMetadata task={task} format={formatShortDate} />
        </DetailPanelLayout>
    );
}
