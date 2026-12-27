import { lazyWarm } from "../shared/lazy-named";
import React, { useRef, useState } from "react";
import * as ContextMenu from "../primitives/ContextMenu";
import { RenameTaskDialog } from "./RenameTaskDialog";
import { trackUsageEvent } from "../../lib/api/track-event";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import { useTaskDetailIntentStore } from "../../stores/task-detail-intent-store";
import type { Task } from "@cadence/contracts/task";

const TaskMenuItems = lazyWarm(() => import("./TaskMenuItems"), "TaskMenuItems");

export interface TaskContextMenuWrapperProps {
    task: Task;
    children: React.ReactNode;
    onOpen?: () => void;
    holdingContext?: boolean;
}

export function TaskContextMenuWrapper({ task, children, onOpen, holdingContext }: TaskContextMenuWrapperProps) {
    const shell = useShellMode();
    const openSteps = useTaskDetailIntentStore((state) => state.openSteps);
    const addingStep = useRef(false);
    // Null until first opened, so a long list mounts no dialogs; then kept for its close animation.
    const [renaming, setRenaming] = useState<boolean | null>(null);
    if (shell.isCompact) return <>{children}</>;

    return (
        <>
            <ContextMenu.Root
                onOpenChange={(isOpen) => {
                    if (isOpen)
                        trackUsageEvent("task.context_menu_opened", {
                            object_type: "task",
                            input_method: "context_menu",
                        });
                }}
            >
                <ContextMenu.Trigger className="block w-full">{children}</ContextMenu.Trigger>
                <ContextMenu.Content
                    className="w-[22rem]"
                    onCloseAutoFocus={(event) => {
                        // The new step input has focus by now; handing it back to the card would end the add.
                        if (addingStep.current) event.preventDefault();
                        addingStep.current = false;
                    }}
                >
                    <TaskMenuItems
                        task={task}
                        onAddSubtask={
                            holdingContext
                                ? undefined
                                : () => {
                                      addingStep.current = true;
                                      openSteps(task.id);
                                  }
                        }
                        onRename={() => setRenaming(true)}
                        onOpen={onOpen}
                        MenuComponents={ContextMenu}
                        holdingContext={holdingContext}
                    />
                </ContextMenu.Content>
            </ContextMenu.Root>
            {renaming !== null && (
                <RenameTaskDialog
                    taskId={renaming ? task.id : null}
                    currentName={task.title}
                    onClose={() => setRenaming(false)}
                />
            )}
        </>
    );
}
