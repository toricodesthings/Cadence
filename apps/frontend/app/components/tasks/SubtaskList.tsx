import { useOnChange } from "../../hooks/core/use-on-change";
import React, { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { inlineEditKeys } from "../../lib/utils/inline-edit-keys";
import { fitHeight } from "../../lib/utils/dom";
import { X, GripVertical } from "lucide-react";
import { m } from "framer-motion";
import {
    useSubtasks,
    useCreateSubtask,
    useUpdateSubtask,
    useDeleteSubtask,
    useReorderSubtasks,
} from "../../hooks/tasks/use-subtasks";
import { TaskCheckbox } from "./TaskCheckbox";
import { SortableSubtaskList, type SortableSubtaskRenderProps } from "./SortableSubtaskList";
import { SuggestedSteps, SuggestStepsButton } from "./SuggestSteps";
import { useSuggestSteps } from "../../hooks/ai/use-suggest-steps";

interface EditableItem {
    id: string;
    title: string;
    orderIndex: number;
    isComplete?: boolean;
}

interface EditableSubtaskRowProps<T extends EditableItem> extends SortableSubtaskRenderProps<T> {
    onDelete: (id: string) => void;
    onTitleChange: (id: string, newTitle: string) => void;
    leading?: ReactNode;
    deleteLabel?: string;
}

export function useTitleDraft(title: string, onCommit: (next: string) => void) {
    const [value, setValue] = useState(title);
    const cancelled = useRef(false);
    useOnChange(title, () => setValue(title));
    const commit = () => {
        if (cancelled.current) {
            cancelled.current = false;
            return;
        }
        const next = value.trim() || title;
        setValue(next);
        if (next !== title) onCommit(next);
    };
    const cancel = () => {
        cancelled.current = true;
        setValue(title);
    };
    return { value, setValue, commit, cancel };
}

export function TitleArea({
    draft,
    className,
    ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { draft: ReturnType<typeof useTitleDraft> }) {
    return (
        <textarea
            {...props}
            ref={(el) => {
                if (el) fitHeight(el);
            }}
            rows={1}
            value={draft.value}
            onChange={(e) => draft.setValue(e.target.value.replace(/\n+/g, " "))}
            onKeyDown={inlineEditKeys(draft.cancel)}
            className={`resize-none overflow-hidden ${className}`}
        />
    );
}

export function EditableSubtaskRow<T extends EditableItem>({
    subtask,
    isDragging,
    dragHandleProps,
    onDelete,
    onTitleChange,
    leading,
    deleteLabel = "Delete subtask",
}: EditableSubtaskRowProps<T>) {
    const draft = useTitleDraft(subtask.title, (next) => onTitleChange(subtask.id, next));

    return (
        <m.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className={`group flex items-center gap-2 py-3 ${isDragging ? "opacity-50" : "opacity-100"}`}
        >
            <div
                ref={dragHandleProps.ref}
                {...dragHandleProps.attributes}
                {...dragHandleProps.listeners}
                className="shrink-0 touch-none select-none rounded-xl p-0.5 [-webkit-touch-callout:none] pointer-coarse:p-1.5 text-twilight-text-muted/50 opacity-60 transition-opacity hover:bg-wash/[0.04] hover:text-twilight-text-muted group-hover:opacity-100 touch-reveal cursor-grab"
                data-no-dnd="true"
                data-no-open="true"
            >
                <GripVertical size={16} />
            </div>
            {leading}

            <TitleArea
                draft={draft}
                aria-label="Subtask name"
                onBlur={draft.commit}
                className={`flex-1 min-w-0 bg-transparent text-[14px] leading-6 transition-colors duration-200 ${
                    subtask.isComplete ? "text-twilight-text-muted/50 line-through" : "text-twilight-text"
                }`}
            />

            <button
                type="button"
                onClick={() => onDelete(subtask.id)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-twilight-text-muted/50 opacity-0 transition-opacity hover:bg-feedback-error/10 hover:text-feedback-error group-hover:opacity-100 touch-reveal"
                aria-label={deleteLabel}
            >
                <X size={16} />
            </button>
        </m.div>
    );
}

export function SubtaskList({
    taskId,
    focusAdd = false,
    onFocused,
}: {
    taskId: string;
    focusAdd?: boolean;
    onFocused?: () => void;
}) {
    const { data: subtasks = [], isLoading } = useSubtasks(taskId);
    const createSubtask = useCreateSubtask(taskId);
    const updateSubtask = useUpdateSubtask(taskId);
    const deleteSubtask = useDeleteSubtask(taskId);
    const reorderSubtasks = useReorderSubtasks(taskId);
    const suggest = useSuggestSteps(taskId, subtasks);

    const [newTitle, setNewTitle] = useState("");
    const addRef = useRef<HTMLInputElement>(null);
    const notifyFocused = useEffectEvent(() => {
        onFocused?.();
    });
    useEffect(() => {
        if (!focusAdd || isLoading) return;
        addRef.current?.focus();
        notifyFocused();
    }, [focusAdd, isLoading]);

    const handleCreate = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter" && newTitle.trim()) {
            const orderIndex = subtasks.length > 0 ? subtasks[subtasks.length - 1].orderIndex + 1 : 0;
            createSubtask.mutate({ title: newTitle.trim(), orderIndex });
            setNewTitle("");
        }
    };

    if (isLoading) return null;

    return (
        <div className="mt-4 border-t border-twilight-border/40 pt-4">
            <span className="flex items-center justify-between pl-1 text-[11px] font-display font-semibold uppercase tracking-wider text-twilight-text-muted/50">
                Subtasks
            </span>

            <div className="mt-2">
                <SortableSubtaskList
                    subtasks={subtasks}
                    onReorder={(payload) => reorderSubtasks.mutate(payload)}
                    renderItem={(props) => (
                        <EditableSubtaskRow
                            {...props}
                            leading={<TaskCheckbox subtask={props.subtask} compact />}
                            onDelete={(id) => deleteSubtask.mutate(id)}
                            onTitleChange={(id, title) => updateSubtask.mutate({ id, title })}
                        />
                    )}
                />

                <div className="mt-2 flex items-center gap-2 py-2 pl-12">
                    <input
                        ref={addRef}
                        type="text"
                        value={newTitle}
                        onChange={(e) => setNewTitle(e.target.value)}
                        onKeyDown={handleCreate}
                        placeholder="Add a subtask…"
                        className="w-full bg-transparent text-[14px] leading-6 text-twilight-text-muted/90 placeholder:text-twilight-text-muted/80"
                    />
                    <SuggestStepsButton s={suggest} iconOnly={newTitle.trim().length > 0} />
                </div>
                <div className="pl-10">
                    <SuggestedSteps s={suggest} />
                </div>
            </div>
        </div>
    );
}
