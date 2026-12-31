import { useOnChange } from "../../hooks/core/use-on-change";
import { useState, useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "../primitives/Dialog";
import { Button } from "../primitives/Button";
import { useUpdateTask } from "../../hooks/tasks/use-update-task";

interface RenameTaskDialogProps {
    taskId: string | null;
    currentName: string;
    onClose: () => void;
}

export function RenameTaskDialog({ taskId, currentName, onClose }: RenameTaskDialogProps) {
    const [name, setName] = useState(currentName);
    const inputRef = useRef<HTMLInputElement>(null);
    const updateTask = useUpdateTask();
    const [renamedId, setRenamedId] = useState(taskId);
    if (taskId && taskId !== renamedId) setRenamedId(taskId);

    // Opened from a menu that is gone by now, so focus is handed back to the task's row.
    const focusRow = (event: Event) => {
        const row = document.querySelector<HTMLElement>(`[data-focus-id="${renamedId}"] [aria-label^="Open "]`);
        if (!row) return;
        event.preventDefault();
        row.focus();
    };

    // Every opening starts from the stored title, not from an abandoned edit.
    useOnChange(`${taskId}:${currentName}`, () => setName(currentName));

    const handleSubmit = () => {
        const trimmed = name.trim();
        if (!trimmed || !taskId) return;
        if (trimmed !== currentName) {
            updateTask.mutate({ id: taskId, title: trimmed });
        }
        onClose();
    };

    return (
        <Dialog
            open={!!taskId}
            onOpenChange={(open) => {
                if (!open) onClose();
            }}
        >
            <DialogContent
                size="md"
                onOpenAutoFocus={(event) => {
                    event.preventDefault();
                    inputRef.current?.select();
                }}
                onCloseAutoFocus={focusRow}
            >
                <DialogHeader>
                    <DialogTitle>Rename Task</DialogTitle>
                </DialogHeader>
                <input
                    ref={inputRef}
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.nativeEvent.isComposing) return;
                        if (e.key === "Enter") handleSubmit();
                        if (e.key === "Escape") onClose();
                    }}
                    placeholder="Task name…"
                    className="w-full bg-wash/[0.04] border border-twilight-border rounded-xl px-4 py-3 text-[15px] text-twilight-text placeholder:text-twilight-text-muted/80 outline-none focus:border-accent-primary/30 transition-colors"
                />
                <DialogFooter>
                    <Button variant="ghost" size="md" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button variant="cardPrimary" size="md" onClick={handleSubmit} disabled={!name.trim()}>
                        Rename
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
