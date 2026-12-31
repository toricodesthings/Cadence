import { useEffect, useRef, useState } from "react";
import { m } from "framer-motion";
import { GripVertical, Plus, X } from "lucide-react";
import type { Subtask } from "@cadence/contracts/subtask";
import {
    useCreateSubtask,
    useDeleteSubtask,
    useReorderSubtasks,
    useUpdateSubtask,
} from "../../hooks/tasks/use-subtasks";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import { Reveal } from "../shared/Reveal";
import { TitleArea, useTitleDraft } from "./SubtaskList";
import { SortableSubtaskList, type SortableSubtaskRenderProps } from "./SortableSubtaskList";
import { TaskCheckbox } from "./TaskCheckbox";
import { SuggestedSteps, SuggestStepsButton } from "./SuggestSteps";
import { useSuggestSteps } from "../../hooks/ai/use-suggest-steps";
import { byOrder } from "../../lib/utils/task/subtask-order";
import type { PanelProps } from "./InlineSubtasks";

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
    const titleClass = `ml-0.5 min-w-0 flex-1 text-sm leading-5 transition-colors pointer-coarse:py-1.5 ${
        subtask.isComplete
            ? "text-twilight-text-muted/90 line-through"
            : "text-twilight-text/90 pointer-coarse:text-twilight-text/80"
    }`;
    const reveal = isTouch ? "opacity-100" : "opacity-0 group-hover/sub:opacity-100 group-focus-within/sub:opacity-100";
    return (
        <m.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            className={`group/sub flex items-center rounded-xl px-1 py-0.5 transition-colors pointer-coarse:px-0 pointer-coarse:items-start pointer-coarse:py-1 hover:bg-wash/[0.03] ${
                isDragging ? "opacity-50" : "opacity-100"
            }`}
        >
            <div
                ref={dragHandleProps.ref}
                {...dragHandleProps.attributes}
                {...dragHandleProps.listeners}
                className={`relative shrink-0 cursor-grab touch-none select-none rounded-lg p-0.5 text-twilight-text-soft transition-opacity [-webkit-touch-callout:none] pointer-coarse:flex pointer-coarse:h-8 pointer-coarse:w-4 pointer-coarse:items-center pointer-coarse:justify-center pointer-coarse:after:absolute pointer-coarse:after:-inset-x-2 pointer-coarse:after:inset-y-0 ${reveal}`}
                data-no-dnd="true"
                data-no-open="true"
                aria-label="Drag to reorder subtask"
            >
                <GripVertical size={14} aria-hidden="true" />
            </div>
            <TaskCheckbox subtask={subtask} compact />
            {editing ? (
                <TitleArea
                    draft={draft}
                    autoFocus
                    onFocus={(e) => e.currentTarget.select()}
                    onBlur={() => {
                        draft.commit();
                        setEditing(false);
                    }}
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
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-feedback-error/70 transition-[opacity,color,background-color] hover:bg-feedback-error/10 hover:text-feedback-error pointer-coarse:text-twilight-text-muted/70 ${reveal}`}
                aria-label={`Delete subtask ${subtask.title}`}
            >
                <X size={14} aria-hidden="true" />
            </button>
        </m.div>
    );
}

export function InlineSubtaskRows({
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
                    <div className="flex items-center rounded-xl px-1 py-0.5 pointer-coarse:px-0 pointer-coarse:py-1">
                        <span className="w-[18px] shrink-0 pointer-coarse:w-4" aria-hidden="true" />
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
                                if (e.nativeEvent.isComposing) return;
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
                            className="flex min-w-0 flex-1 cursor-pointer items-center rounded-xl px-1 py-0.5 pointer-coarse:px-0 pointer-coarse:py-1 text-left text-sm leading-5 text-twilight-text-muted transition-colors hover:bg-wash/[0.03] hover:text-twilight-text-soft"
                        >
                            <span className="w-[18px] shrink-0 pointer-coarse:w-4" aria-hidden="true" />
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center" aria-hidden="true">
                                <Plus size={14} />
                            </span>
                            <span className="ml-0.5 whitespace-nowrap">Add subtask</span>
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
