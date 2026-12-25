import { InlineRenameInput } from "../shared/InlineRenameInput";
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Check, ChevronRight, GripVertical, Plus, X } from "lucide-react";
import type { Subtask } from "@cadence/contracts/subtask";
import {
    useCreateSubtask,
    useDeleteSubtask,
    useReorderSubtasks,
    useUpdateSubtask,
} from "../../hooks/tasks/use-subtasks";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import { Reveal } from "../shared/Reveal";
import { useTitleDraft } from "./SubtaskList";
import { SortableSubtaskList, type SortableSubtaskRenderProps } from "./SortableSubtaskList";
import { TaskCheckbox } from "./TaskCheckbox";
import { SuggestedSteps, SuggestStepsButton } from "./SuggestSteps";
import { useSuggestSteps } from "../../hooks/ai/use-suggest-steps";
import { useSubtaskOpenStore } from "../../stores/subtask-open-store";
import { useTaskDetailIntentStore } from "../../stores/task-detail-intent-store";

export function useInlineSubtasks(taskId: string) {
    const open = useSubtaskOpenStore((state) => !!state.open[taskId]);
    const setOpen = useSubtaskOpenStore((state) => state.setOpen);
    const [adding, setAdding] = useState(false);
    const startAdding = () => {
        setOpen(taskId, true);
        setAdding(true);
    };
    const asked = useTaskDetailIntentStore((state) => state.addStepsFor === taskId);
    const consume = useTaskDetailIntentStore((state) => state.consume);
    useEffect(() => {
        if (!asked) return;
        setOpen(taskId, true);
        setAdding(true);
        consume(taskId);
    }, [asked, consume, setOpen, taskId]);
    return {
        open,
        adding,
        toggle: () => setOpen(taskId, !open),
        startAdding,
        setAdding,
    };
}

export const SUBTASK_RAIL = "pointer-events-none w-px bg-gradient-to-b from-wash/[0.14] via-wash/[0.08] to-transparent";

const ICON_COLUMN = "flex w-5 shrink-0 items-center justify-center";

const byOrder = (subtasks: Subtask[]) => [...subtasks].sort((a, b) => a.orderIndex - b.orderIndex);

export function SubtaskChip({
    subtasks,
    open,
    onToggle,
    controls,
}: {
    subtasks: Subtask[];
    open: boolean;
    onToggle: () => void;
    controls?: string;
}) {
    if (!subtasks.length) return null;
    const done = subtasks.filter((s) => s.isComplete).length;
    const allDone = done === subtasks.length;
    const next = open ? undefined : byOrder(subtasks).find((s) => !s.isComplete);
    return (
        <button
            type="button"
            onClick={(e) => {
                e.stopPropagation();
                onToggle();
            }}
            data-no-dnd="true"
            data-no-open="true"
            aria-expanded={open}
            aria-controls={controls}
            aria-label={`${open ? "Hide" : "Show"} subtasks, ${done} of ${subtasks.length} done`}
            className="-mx-1.5 flex min-h-9 w-[calc(100%+0.75rem)] min-w-0 cursor-pointer items-center gap-2 rounded-lg px-1.5 text-left text-[12px] font-medium tabular-nums text-twilight-text-soft transition-colors hover:bg-wash/[0.03] hover:text-twilight-text"
        >
            <span className={ICON_COLUMN} aria-hidden="true">
                <ChevronRight size={13} className={`transition-transform duration-200 ${open ? "rotate-90" : ""}`} />
            </span>
            {open ? (
                <span aria-hidden="true">Subtasks</span>
            ) : allDone ? (
                <Check size={13} aria-hidden="true" className="shrink-0 text-feedback-success" />
            ) : (
                <span
                    className="flex h-1.5 w-6 shrink-0 overflow-hidden rounded-full bg-wash/[0.06]"
                    aria-hidden="true"
                >
                    <span
                        className="h-full w-full origin-left rounded-full bg-feedback-success/60 transition-transform duration-300"
                        style={{ transform: `scaleX(${done / subtasks.length})` }}
                    />
                </span>
            )}
            {open ? null : (
                <span aria-hidden="true" className={`shrink-0 ${allDone ? "text-feedback-success" : ""}`}>
                    {done}/{subtasks.length} subtasks
                </span>
            )}
            {next ? (
                <span aria-hidden="true" className="min-w-0 truncate font-normal text-twilight-text-muted">
                    · Next: {next.title}
                </span>
            ) : null}
        </button>
    );
}

function InlineSubtaskItem({
    subtask,
    onDelete,
    onRename,
    dragHandleProps,
    isDragging,
}: {
    subtask: Subtask;
    onDelete: (id: string) => void;
    onRename: (id: string, title: string) => void;
    dragHandleProps: SortableSubtaskRenderProps["dragHandleProps"];
    isDragging: boolean;
}) {
    const { isTouch } = useShellMode();
    const [editing, setEditing] = useState(false);
    const draft = useTitleDraft(subtask.title, (next) => onRename(subtask.id, next));
    const titleClass = `ml-0.5 min-w-0 flex-1 text-sm leading-5 transition-colors ${
        subtask.isComplete ? "text-twilight-text-muted/90 line-through" : "text-twilight-text/90"
    }`;
    const reveal = isTouch ? "opacity-100" : "opacity-0 group-hover/sub:opacity-100 group-focus-within/sub:opacity-100";
    return (
        <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            className={`group/sub flex items-center rounded-xl px-1 py-0.5 transition-colors hover:bg-wash/[0.03] ${
                isDragging ? "opacity-50" : "opacity-100"
            }`}
        >
            <div
                ref={dragHandleProps.ref}
                {...dragHandleProps.attributes}
                {...dragHandleProps.listeners}
                className={`relative shrink-0 cursor-grab rounded-lg p-0.5 text-twilight-text-soft transition-opacity ${reveal}`}
                data-no-dnd="true"
                data-no-open="true"
                aria-label="Drag to reorder subtask"
            >
                <GripVertical size={14} aria-hidden="true" />
            </div>
            <TaskCheckbox subtask={subtask} compact />
            {editing ? (
                <InlineRenameInput
                    draft={draft}
                    onDone={() => setEditing(false)}
                    data-no-dnd="true"
                    data-no-open="true"
                    aria-label="Subtask name"
                    className={`${titleClass} bg-transparent `}
                />
            ) : (
                <button
                    type="button"
                    onClick={() => setEditing(true)}
                    data-no-dnd="true"
                    data-no-open="true"
                    aria-label={`Rename subtask ${subtask.title}`}
                    className={`${titleClass} cursor-text rounded-md text-left`}
                >
                    {subtask.title}
                </button>
            )}
            <button
                type="button"
                onClick={() => onDelete(subtask.id)}
                data-no-dnd="true"
                data-no-open="true"
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-feedback-error/70 transition-[opacity,color,background-color] hover:bg-feedback-error/10 hover:text-feedback-error ${reveal}`}
                aria-label={`Delete subtask ${subtask.title}`}
            >
                <X size={14} aria-hidden="true" />
            </button>
        </motion.div>
    );
}

type PanelProps = {
    id?: string;
    taskId: string;
    subtasks: Subtask[];
    open: boolean;
    adding: boolean;
    onAddingChange: (adding: boolean) => void;
};

// Each panel costs about ten observers, so a card builds it on first open.
export function InlineSubtaskPanel(props: PanelProps) {
    const wanted = (props.open && props.subtasks.length > 0) || props.adding;
    const [openedAtMount] = useState(wanted);
    const [mounted, setMounted] = useState(wanted);
    if (wanted && !mounted) setMounted(true);
    return mounted ? <SubtaskPanel {...props} animateOnMount={!openedAtMount} /> : null;
}

function SubtaskPanel({
    id,
    taskId,
    subtasks,
    open,
    adding,
    onAddingChange,
    animateOnMount,
}: PanelProps & { animateOnMount: boolean }) {
    const createSubtask = useCreateSubtask(taskId);
    const deleteSubtask = useDeleteSubtask(taskId);
    const updateSubtask = useUpdateSubtask(taskId);
    const reorderSubtask = useReorderSubtasks(taskId);
    const suggest = useSuggestSteps(taskId, subtasks);
    const [title, setTitle] = useState("");
    const inputRef = useRef<HTMLInputElement>(null);
    const ordered = byOrder(subtasks);

    useEffect(() => {
        if (!adding) return;
        // A menu that asked for this still traps focus until the next frame.
        const frame = requestAnimationFrame(() => inputRef.current?.focus());
        return () => cancelAnimationFrame(frame);
    }, [adding]);

    const stopAdding = () => {
        onAddingChange(false);
        setTitle("");
    };
    const submit = () => {
        const value = title.trim();
        if (!value) return stopAdding();
        const orderIndex = ordered.length ? ordered[ordered.length - 1].orderIndex + 1 : 0;
        createSubtask.mutate({ title: value, orderIndex });
        setTitle("");
    };

    const visible = (open && ordered.length > 0) || adding || !!suggest.draft || suggest.status !== "idle";
    return (
        <Reveal open={visible} id={id} className="-ml-7" animateOnMount={animateOnMount}>
            <div className="pt-0.5">
                {ordered.length > 0 && (
                    <SortableSubtaskList
                        subtasks={ordered}
                        onReorder={(payload) => reorderSubtask.mutate(payload)}
                        renderItem={({ subtask, dragHandleProps, isDragging }) => (
                            <InlineSubtaskItem
                                subtask={subtask}
                                onDelete={(subtaskId) => deleteSubtask.mutate(subtaskId)}
                                onRename={(id, next) => updateSubtask.mutate({ id, title: next })}
                                dragHandleProps={dragHandleProps}
                                isDragging={isDragging}
                            />
                        )}
                    />
                )}
                {adding ? (
                    <div className="flex items-center rounded-xl px-1 py-0.5">
                        <span className="w-[18px] shrink-0" aria-hidden="true" />
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center" aria-hidden="true">
                            <span className="h-5 w-5 rounded-full border-[1.5px] border-twilight-text-muted/70" />
                        </span>
                        <input
                            ref={inputRef}
                            type="text"
                            data-no-dnd="true"
                            data-no-open="true"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") submit();
                                if (e.key === "Escape") stopAdding();
                            }}
                            onBlur={() => {
                                if (title.trim()) submit();
                                stopAdding();
                            }}
                            placeholder="Add subtask..."
                            aria-label="New subtask"
                            className="ml-0.5 min-w-0 flex-1 bg-transparent text-sm leading-5 text-twilight-text/90 placeholder:text-twilight-text-muted"
                        />
                        <SuggestStepsButton s={suggest} iconOnly={title.trim().length > 0} />
                    </div>
                ) : (
                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            onClick={() => onAddingChange(true)}
                            data-no-dnd="true"
                            data-no-open="true"
                            className="flex min-w-0 flex-1 cursor-pointer items-center rounded-xl px-1 py-0.5 text-left text-sm leading-5 text-twilight-text-muted transition-colors hover:bg-wash/[0.03] hover:text-twilight-text-soft"
                        >
                            <span className="w-[18px] shrink-0" aria-hidden="true" />
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center" aria-hidden="true">
                                <Plus size={14} />
                            </span>
                            <span className="ml-0.5">Add subtask</span>
                        </button>
                        <SuggestStepsButton s={suggest} />
                    </div>
                )}
                <div className="pl-7">
                    <SuggestedSteps s={suggest} />
                </div>
            </div>
        </Reveal>
    );
}
