import { useTaskDetailSelection } from "../hooks/ui/use-task-detail-selection";
import { ShowOlder } from "../components/shared/ShowOlder";
import { MainLayout } from "../components/layout/MainLayout";
import { ScrollAreaWrapper } from "../components/shared/ScrollAreaWrapper";
import { CheckCircle2 } from "lucide-react";
import { PhoneTaskDetails, TaskDetailsRail } from "../components/shared/TaskDetailsPanels";
import { usePagedTasks, useTasks } from "../hooks/tasks/use-tasks";
import { useHasPassed } from "../hooks/tasks/use-has-passed";
import { TaskCard } from "../components/tasks/TaskCard";
import { TaskListSkeleton } from "../components/tasks/TaskListSkeleton";
import { EmptyState } from "../components/tasks/EmptyState";
import { PageContent } from "../components/layout/PageLayout";

export default function CompletedView() {
    const { data: tasks, isLoading, isFetching, loadMore } = usePagedTasks("COMPLETE");
    const passed = useHasPassed();
    const { data: open } = useTasks({ state: "ACTIVE" });
    // Ended Fixed blocks are archived here: they are never Done, so they come from the open tasks.
    const ended = (open ?? [])
        .filter(passed)
        .sort((a, b) => (b.scheduledStart ?? b.dueDate ?? "").localeCompare(a.scheduledStart ?? a.dueDate ?? ""));
    const shown = [...ended, ...(tasks ?? [])];
    const selection = useTaskDetailSelection();
    const { selectedTaskId, setSelectedTaskId, handleSelectTask } = selection;

    const sidePanel = <TaskDetailsRail selection={selection} ariaLabel="Resize completed sidebar" />;

    return (
        <MainLayout
            requireAuth
            hideContextualOrb
            sidePanel={sidePanel}
            sidePanelActive={Boolean(selectedTaskId)}
            onCloseSidePanel={() => setSelectedTaskId(null)}
            sidePanelLabel="Task"
            shellHeader={{
                title: "Completed",
                icon: <CheckCircle2 size={18} aria-hidden="true" />,
                accentColor: "var(--accent-primary)",
            }}
        >
            <ScrollAreaWrapper>
                <PageContent width="default">
                    {isLoading ? (
                        <TaskListSkeleton />
                    ) : shown.length > 0 ? (
                        <div className="flex flex-col gap-1">
                            {shown.map((task) => (
                                <TaskCard
                                    key={task.id}
                                    task={task}
                                    isSelected={task.id === selectedTaskId}
                                    onSelect={handleSelectTask}
                                />
                            ))}
                        </div>
                    ) : (
                        <EmptyState variant="completed" />
                    )}
                    <ShowOlder loadMore={loadMore} isFetching={isFetching} />
                </PageContent>
            </ScrollAreaWrapper>

            <PhoneTaskDetails selection={selection} ariaLabel="Completed task details" clearOnClose />
        </MainLayout>
    );
}
