import { TaskComposerSheet } from "../components/tasks/TaskComposerSheet";
import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { EllipsisVertical, Pencil, Tag as TagIcon, Trash2, X } from "lucide-react";
import { MainLayout } from "../components/layout/MainLayout";
import { PageContent } from "../components/layout/PageLayout";
import { ScrollAreaWrapper } from "../components/shared/ScrollAreaWrapper";
import { TaskList } from "../components/tasks/TaskList";
import { TaskListSkeleton } from "../components/tasks/TaskListSkeleton";
import { PhoneTaskDetails, TaskDetailsRail } from "../components/shared/TaskDetailsPanels";
import { ContextualAddOrb } from "../components/shared/ContextualAddOrb";

import { UtilitySheet } from "../components/shared/UtilitySheet";
import { Swatches, TAG_SWATCHES } from "../components/shared/Swatches";

import * as DropdownMenu from "../components/primitives/DropdownMenu";
import { Button } from "../components/primitives/Button";
import { Tip } from "../components/primitives";
import { useTags } from "../hooks/tags/use-tags";
import { useUpdateTag } from "../hooks/tags/use-update-tag";
import { useDeleteTag } from "../hooks/tags/use-delete-tag";
import { useTasks } from "../hooks/tasks/use-tasks";
import { useHasPassed } from "../hooks/tasks/use-has-passed";
import { useShellMode } from "../hooks/ui/use-shell-mode";
import { useTaskDetailSelection } from "../hooks/ui/use-task-detail-selection";
import { useRouteFocus } from "../hooks/search/use-route-focus";
import { sortTasks } from "../lib/utils/task/sort-tasks";
import { resolveTagColor } from "../lib/utils/color-resolver";
import type { Task } from "@cadence/contracts/task";
import { ClaimHeaderMenu, LayoutScaleMenuRow } from "../components/layout/LayoutScaleMenu";

function TagTaskSheet({
    open,
    onClose,
    tag,
    tasks,
}: {
    open: boolean;
    onClose: () => void;
    tag: { id: string; name: string };
    tasks: Task[];
}) {
    return <TaskComposerSheet open={open} onClose={onClose} tasks={tasks} lockedTag={tag} />;
}

function tagBody({
    isLoading,
    tasks,
    selectedTaskId,
    onSelectTask,
    accent,
    tagName,
}: {
    isLoading: boolean;
    tasks: Task[];
    selectedTaskId: ReturnType<typeof useTaskDetailSelection>["selectedTaskId"];
    onSelectTask: ReturnType<typeof useTaskDetailSelection>["handleSelectTask"];
    accent: string;
    tagName: string | undefined;
}) {
    if (isLoading) return <TaskListSkeleton />;
    if (tasks.length > 0) {
        return (
            <TaskList tasks={tasks} selectedTaskId={selectedTaskId} onSelectTask={onSelectTask} reorderable={false} />
        );
    }
    return (
        <div className="flex flex-col items-center justify-center px-4 py-20 text-center">
            <div
                className="mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-twilight-surface ring-1 ring-twilight-border"
                style={{ color: accent }}
            >
                <TagIcon size={24} aria-hidden="true" />
            </div>
            <h3 className="mb-2 text-lg font-medium text-twilight-text">No active tasks tagged "{tagName}"</h3>
            <p className="max-w-sm text-sm text-twilight-text-muted">
                Add the tag from any task's editor, or tap + to add a task with it.
            </p>
        </div>
    );
}

function compactTagAdd({
    compact,
    tag,
    open,
    onOpen,
    onClose,
    activeTasks,
}: {
    compact: boolean;
    tag: { id: string; name: string } | undefined;
    open: boolean;
    onOpen: () => void;
    onClose: () => void;
    activeTasks: Task[] | undefined;
}) {
    if (!compact || !tag) return null;
    return (
        <>
            <ContextualAddOrb directCapture directLabel="Add task" onOpen={onOpen} />
            <TagTaskSheet open={open} onClose={onClose} tag={tag} tasks={activeTasks ?? []} />
        </>
    );
}

export default function TagView() {
    const { tagId = "" } = useParams();
    const navigate = useNavigate();
    const shell = useShellMode();
    const { data: tags } = useTags();
    const updateTag = useUpdateTag();
    const deleteTag = useDeleteTag();
    const { data: activeTasks, isLoading } = useTasks({ state: "ACTIVE" });
    const selection = useTaskDetailSelection();
    const { selectedTaskId, setSelectedTaskId, handleSelectTask } = selection;
    const [addOpen, setAddOpen] = useState(false);
    const [editOpen, setEditOpen] = useState(false);
    const [name, setName] = useState("");
    const [color, setColor] = useState("default");

    useRouteFocus();

    const tag = tags?.find((t) => t.id === tagId);
    const accent = resolveTagColor(tag?.color, "var(--color-twilight-text-soft)");
    const passed = useHasPassed();
    const tasks = useMemo(
        () =>
            sortTasks(
                (activeTasks ?? []).filter((t) => t.tagIds?.includes(tagId) && !passed(t)),
                "smart",
            ),
        [activeTasks, passed, tagId],
    );

    const openEdit = () => {
        setName(tag?.name ?? "");
        setColor(tag?.color ?? "default");
        setEditOpen(true);
    };

    const saveEdit = () => {
        const trimmed = name.trim();
        if (!trimmed || !tag) return;
        updateTag.mutate({ id: tag.id, name: trimmed, color });
        setEditOpen(false);
    };

    const handleDelete = () => {
        deleteTag.mutate({ id: tagId, name: tag?.name ?? "tag" });
        navigate("/");
    };

    const title = tag?.name ?? "Tag";

    if (tags && !tag) {
        return (
            <MainLayout requireAuth pageTitle="Tag not found">
                <PageContent width="default">
                    <div className="flex flex-col items-center justify-center px-4 py-24 text-center">
                        <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-twilight-surface ring-1 ring-twilight-border">
                            <X size={24} className="text-twilight-text-muted" />
                        </div>
                        <h3 className="mb-2 text-lg font-medium text-twilight-text">Tag not found</h3>
                        <p className="mb-6 max-w-sm text-sm text-twilight-text-muted">
                            This tag may have been deleted or the link is incorrect.
                        </p>
                        <Button variant="cardPrimary" size="md" onClick={() => void navigate("/")}>
                            Go to Capture
                        </Button>
                    </div>
                </PageContent>
            </MainLayout>
        );
    }

    return (
        <>
            <UtilitySheet
                title="Edit tag"
                open={editOpen}
                onClose={() => setEditOpen(false)}
                confirm={{ label: "Save", onConfirm: saveEdit, disabled: !name.trim() }}
            >
                <form
                    id="edit-tag"
                    className="space-y-5"
                    onSubmit={(e) => {
                        e.preventDefault();
                        saveEdit();
                    }}
                >
                    <input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Tag name"
                        aria-label="Tag name"
                        enterKeyHint="done"
                        className="min-h-12 w-full rounded-2xl border border-twilight-border bg-wash/[0.04] px-4 text-base text-twilight-text outline-none placeholder:text-twilight-text-muted/80 focus:border-accent-primary/40"
                    />
                    <Swatches options={TAG_SWATCHES} value={color} onChange={setColor} />
                </form>
            </UtilitySheet>

            <MainLayout
                requireAuth
                hideContextualOrb={shell.isCompact}
                sidePanel={
                    <TaskDetailsRail
                        selection={selection}
                        ariaLabel="Resize task panel"
                        minWidth={300}
                        maxWidth={500}
                    />
                }
                sidePanelActive={Boolean(selectedTaskId)}
                onCloseSidePanel={() => setSelectedTaskId(null)}
                sidePanelLabel="Task"
                compactHeaderRightInline
                headerRight={
                    tag ? (
                        <>
                            <ClaimHeaderMenu />
                            <DropdownMenu.Root>
                                <Tip label="Tag options">
                                    <DropdownMenu.Trigger asChild>
                                        <Button variant="ghost" size="icon" aria-label="Tag options">
                                            <EllipsisVertical size={18} aria-hidden="true" />
                                        </Button>
                                    </DropdownMenu.Trigger>
                                </Tip>
                                <DropdownMenu.Content align="end" className="w-52">
                                    <DropdownMenu.Item className="min-h-11" onSelect={openEdit}>
                                        <Pencil size={15} aria-hidden="true" /> Rename or recolour
                                    </DropdownMenu.Item>
                                    <DropdownMenu.Separator />
                                    <DropdownMenu.Item variant="danger" className="min-h-11" onSelect={handleDelete}>
                                        <Trash2 size={15} aria-hidden="true" /> Delete tag
                                    </DropdownMenu.Item>
                                    <LayoutScaleMenuRow />
                                </DropdownMenu.Content>
                            </DropdownMenu.Root>
                        </>
                    ) : undefined
                }
                pageTitle={title}
                shellHeader={{
                    title,
                    icon: (
                        <span
                            className="h-3 w-3 rounded-full"
                            style={{ backgroundColor: accent, boxShadow: `0 0 10px ${accent}` }}
                            aria-hidden="true"
                        />
                    ),
                    accentColor: accent,
                }}
            >
                <ScrollAreaWrapper>
                    <PageContent width="default">
                        {tagBody({
                            isLoading,
                            tasks,
                            selectedTaskId,
                            onSelectTask: handleSelectTask,
                            accent,
                            tagName: tag?.name,
                        })}
                    </PageContent>
                </ScrollAreaWrapper>

                {compactTagAdd({
                    compact: shell.isCompact,
                    tag,
                    open: addOpen,
                    onOpen: () => setAddOpen(true),
                    onClose: () => setAddOpen(false),
                    activeTasks,
                })}
            </MainLayout>

            <PhoneTaskDetails selection={selection} ariaLabel="Tag task details" />
        </>
    );
}
