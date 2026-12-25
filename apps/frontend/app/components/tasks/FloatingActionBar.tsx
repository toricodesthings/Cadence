import type { ComponentProps } from "react";
import { accessOf } from "@cadence/domain/sharing";
import { cn } from "../../lib/utils";
import {
    X,
    type LucideIcon,
    Calendar,
    Trash2,
    Sun,
    ArrowRight,
    FolderOpen,
    CheckCircle2,
    Sunrise,
    Tag,
} from "lucide-react";
import { useTaskSelectionStore } from "../../stores/task-selection-store";
import {
    useBatchStateTransition,
    useBatchDeleteTasks,
    useBatchRescheduleTasks,
    useTrashTasks,
} from "../../hooks/tasks/use-batch-state";
import { useUpdateTask } from "../../hooks/tasks/use-update-task";
import { useEditableProjects } from "../../hooks/projects/use-own-projects";
import { useProjects } from "../../hooks/projects/use-projects";
import { guardMoveToShared } from "../sharing/MoveToSharedConfirm";
import { useTaskLookup } from "../assistant/widgets/card-lookups";
import { useTags } from "../../hooks/tags/use-tags";
import { useAddTaskTag } from "../../hooks/tags/use-task-tags";
import * as Popover from "../primitives/Popover";
import { Button } from "../primitives/Button";
import { DeadlinePickerPopover } from "./DeadlinePickerPopover";
import { addDays, type LocalDate } from "@cadence/domain/time";
import { nextMonday } from "../../lib/utils/date-format";
import { today } from "../../lib/utils/user-zone";
import type { ScheduleUpdates } from "./QuickScheduleSurface";
import { PickerChoice } from "./QuickAddActionTray";

function BarButton({
    icon: Icon,
    label,
    className,
    ...rest
}: { icon: LucideIcon; label: string } & Omit<ComponentProps<typeof Button>, "children" | "variant" | "size">) {
    return (
        <Button
            variant="ghost"
            size="sm"
            className={cn("shrink-0 text-twilight-text-soft hover:text-white", className)}
            {...rest}
        >
            <Icon size={14} className="opacity-80" />
            {label}
        </Button>
    );
}

export function FloatingActionBar() {
    const { selectedTaskIds, clearSelection } = useTaskSelectionStore();

    const selectedArray = Array.from(selectedTaskIds);

    const count = selectedArray.length;

    const batchState = useBatchStateTransition();
    const batchDelete = useBatchDeleteTasks();
    const trashTasks = useTrashTasks();
    const batchReschedule = useBatchRescheduleTasks();
    const updateTask = useUpdateTask();
    const addTaskTag = useAddTaskTag();
    const { data: projects = [] } = useEditableProjects();
    const { data: tags = [] } = useTags();
    const { data: allProjects = [] } = useProjects();
    const lookupTask = useTaskLookup();

    if (count === 0) return null;

    const handleMarkComplete = () => {
        batchState.mutate({ taskIds: selectedArray, state: "COMPLETE" }, { onSuccess: clearSelection });
    };

    const handleDelete = () => {
        batchDelete.mutate({ taskIds: selectedArray });
        clearSelection();
    };

    const handleArchive = () => trashTasks(selectedArray, clearSelection);

    const handleReschedule = (updates: ScheduleUpdates) => {
        const when = updates.scheduledStart
            ? { scheduledStart: updates.scheduledStart }
            : updates.dueDate
              ? { date: updates.dueDate }
              : null;
        if (!when) return;
        batchReschedule.mutate({ taskIds: selectedArray, ...when }, { onSuccess: clearSelection });
    };

    const rescheduleTo = (date: LocalDate) =>
        batchReschedule.mutate({ taskIds: selectedArray, date }, { onSuccess: clearSelection });

    const access = selectedArray.map((id) => {
        const projectId = lookupTask(id)?.projectId;
        return accessOf(allProjects.find((project) => project.id === projectId));
    });
    const ownsAll = access.every((entry) => entry.isOwner);

    const moveSelected = async (projectId: string | null) => {
        await Promise.all(
            selectedArray.map((taskId) => updateTask.mutateAsync({ id: taskId, projectId, sectionId: null })),
        );
        clearSelection();
    };

    const handleMove = (projectId: string | null) =>
        guardMoveToShared(
            projects.find((project) => project.id === projectId),
            access.every((entry) => entry.isShared),
            () => void moveSelected(projectId),
            count > 1 ? "selection" : "task",
        );

    const handleTag = async (tagId: string) => {
        await Promise.all(selectedArray.map((taskId) => addTaskTag.mutateAsync({ taskId, tagId })));
        clearSelection();
    };

    return (
        <div className="layer-floating-bar fixed bottom-8 left-1/2 -translate-x-1/2 flex items-center gap-1.5 rounded-2xl border border-twilight-border bg-twilight-surface p-1.5 shadow-2xl animate-in slide-in-from-bottom-5 fade-in duration-300">
            <div className="flex items-center justify-center gap-2 pl-3 pr-2 border-r border-twilight-border/50">
                <span className="flex h-5 items-center justify-center rounded-full bg-accent-primary/20 px-2 text-[11px] font-bold text-accent-primary tracking-wide">
                    {count}
                </span>
                <span className="text-[11px] font-medium text-twilight-text-muted uppercase tracking-wide">
                    selected
                </span>
            </div>

            <div className="flex items-center gap-1 px-1">
                <BarButton icon={CheckCircle2} label="Complete" onClick={handleMarkComplete} />

                <BarButton icon={Trash2} label="Trash" onClick={handleArchive} />

                <BarButton icon={Sun} label="Today" onClick={() => rescheduleTo(today())} />

                <BarButton icon={Sunrise} label="Tomorrow" onClick={() => rescheduleTo(addDays(today(), 1))} />

                <BarButton
                    icon={ArrowRight}
                    label="Next week"
                    onClick={() => rescheduleTo(nextMonday(today()))}
                    className="hidden sm:flex"
                />

                <DeadlinePickerPopover
                    dueDate={null}
                    scheduledStart={null}
                    recurrenceRule={null}
                    onChange={handleReschedule}
                >
                    <BarButton icon={Calendar} label="Reschedule" />
                </DeadlinePickerPopover>

                {ownsAll && (
                    <Popover.Root>
                        <Popover.Trigger asChild>
                            <BarButton icon={FolderOpen} label="Move" />
                        </Popover.Trigger>
                        <Popover.Content className="w-52 p-1">
                            <div className="space-y-1">
                                <button
                                    type="button"
                                    onClick={() => handleMove(null)}
                                    className="flex min-h-10 w-full items-center rounded-xl px-3 text-left text-sm text-twilight-text-soft hover:bg-wash/[0.05]"
                                >
                                    Capture
                                </button>
                                {projects.map((project) => (
                                    <PickerChoice
                                        key={project.id}
                                        item={project}
                                        onClick={() => handleMove(project.id)}
                                    />
                                ))}
                            </div>
                        </Popover.Content>
                    </Popover.Root>
                )}

                <Popover.Root>
                    <Popover.Trigger asChild>
                        <BarButton icon={Tag} label="Tag" />
                    </Popover.Trigger>
                    <Popover.Content className="w-52 p-1">
                        <div className="max-h-64 space-y-1 overflow-auto">
                            {tags.map((tag) => (
                                <PickerChoice key={tag.id} item={tag} onClick={() => void handleTag(tag.id)} />
                            ))}
                            {!tags.length ? (
                                <p className="px-3 py-3 text-sm text-twilight-text-muted">Create a tag first.</p>
                            ) : null}
                        </div>
                    </Popover.Content>
                </Popover.Root>

                <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleDelete}
                    className="shrink-0 text-feedback-error opacity-90 hover:opacity-100"
                >
                    <Trash2 size={14} />
                    Delete forever
                </Button>
            </div>

            <div className="pl-1 pr-1 border-l border-twilight-border/50">
                <Button
                    variant="ghost"
                    size="icon"
                    onClick={clearSelection}
                    aria-label="Clear selection"
                    className="h-7 w-7 hover:text-white"
                >
                    <X size={14} />
                </Button>
            </div>
        </div>
    );
}
