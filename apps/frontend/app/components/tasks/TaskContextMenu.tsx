import { useRef, useState } from "react";
import { EllipsisVertical } from "lucide-react";
import * as DropdownMenu from "../primitives/DropdownMenu";
import { Button } from "../primitives/Button";
import { useUpdateTask } from "../../hooks/tasks/use-update-task";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import { UtilitySheet } from "../shared/UtilitySheet";
import { DeferredMount } from "../shared/DeferredMount";
import { lazyWarm } from "../shared/lazy-named";
import { QuickScheduleSkeleton } from "../shared/calendar-skeletons";
import { TaskMenuItems, TaskQuickActions } from "./task-menu-parts";
import type { Task } from "@cadence/contracts/task";

const QuickScheduleSurface = lazyWarm(
    () => import("./QuickScheduleSurface"),
    "QuickScheduleSurface",
    QuickScheduleSkeleton,
);

export interface TaskContextMenuProps {
    task: Task;
    onAddSubtask?: () => void;
    onRename?: () => void;
    onOpen?: () => void;
    holdingContext?: boolean;
}

export function TaskContextMenu({ task, onAddSubtask, onRename, onOpen, holdingContext }: TaskContextMenuProps) {
    const [open, setOpen] = useState(false);
    const shell = useShellMode();
    const updateTask = useUpdateTask();
    const [picking, setPicking] = useState(false);
    const pickNext = useRef(false);
    const addingStep = useRef(false);

    return (
        <DropdownMenu.Root open={open} onOpenChange={setOpen}>
            <DropdownMenu.Trigger asChild>
                <Button
                    variant="ghost"
                    size="icon"
                    className="pointer-fine:h-9 pointer-fine:w-9"
                    aria-label={`Open actions for ${task.title}`}
                >
                    <EllipsisVertical size={16} />
                </Button>
            </DropdownMenu.Trigger>

            {shell.isCompact ? (
                <DropdownMenu.Content
                    // The floor lets the taller Reschedule rows overflow, which flips the menu to the roomier side.
                    className="w-64 max-h-[max(var(--radix-dropdown-menu-content-available-height),min(23rem,50dvh))]!"
                    side="bottom"
                    align="end"
                    sideOffset={4}
                    // Opened as the menu hands focus back, so the sheet returns it to the ⋮.
                    onCloseAutoFocus={() => {
                        if (pickNext.current) setPicking(true);
                        pickNext.current = false;
                    }}
                >
                    <TaskQuickActions
                        task={task}
                        onCloseMenu={() => setOpen(false)}
                        onCustomDate={() => (pickNext.current = true)}
                    />
                </DropdownMenu.Content>
            ) : (
                <DropdownMenu.Content
                    className="w-[22rem]"
                    side="right"
                    align="start"
                    sideOffset={8}
                    onCloseAutoFocus={(event) => {
                        // The new step input has focus by now; handing it back to the ⋮ would end the add.
                        if (addingStep.current) event.preventDefault();
                        addingStep.current = false;
                    }}
                >
                    <TaskMenuItems
                        task={task}
                        onAddSubtask={
                            onAddSubtask &&
                            (() => {
                                addingStep.current = true;
                                onAddSubtask();
                            })
                        }
                        onRename={onRename}
                        onOpen={onOpen}
                        MenuComponents={DropdownMenu}
                        onCloseMenu={() => setOpen(false)}
                        holdingContext={holdingContext}
                    />
                </DropdownMenu.Content>
            )}
            {/* shortcut: a date that moves the task off this view closes the sheet, lift it above the row if time-after-date matters */}
            <DeferredMount active={picking}>
                <UtilitySheet title="Custom schedule" open={picking} onClose={() => setPicking(false)} fit>
                    <QuickScheduleSurface
                        dueDate={task.dueDate}
                        endDate={task.endDate}
                        scheduledStart={task.scheduledStart}
                        scheduledEnd={task.scheduledEnd}
                        recurrenceRule={task.recurrenceRule}
                        isOpen={picking}
                        onChange={(updates) => updateTask.mutate({ id: task.id, ...updates })}
                        onRequestClose={() => setPicking(false)}
                    />
                </UtilitySheet>
            </DeferredMount>
        </DropdownMenu.Root>
    );
}
