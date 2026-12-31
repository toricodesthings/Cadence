import { useEffect, useState } from "react";
import { Check, ChevronRight } from "lucide-react";
import type { Subtask } from "@cadence/contracts/subtask";
import { useSubtaskOpenStore } from "../../stores/subtask-open-store";
import { useTaskDetailIntentStore } from "../../stores/task-detail-intent-store";
import { byOrder } from "../../lib/utils/task/subtask-order";
import { Skeleton } from "../primitives/Skeleton";
import { lazyWarm } from "../shared/lazy-named";
import { StartupSuspense } from "../shared/StartupSuspense";

function InlineSubtaskSkeleton({ subtasks }: { subtasks: Subtask[] }) {
    return (
        <div role="status" aria-label="Loading subtasks" className="-ml-7 pt-0.5">
            {subtasks.map((subtask) => (
                <div key={subtask.id} className="flex h-9 items-center gap-2 pl-6 pr-1">
                    <Skeleton className="size-5 shrink-0 rounded-full" />
                    <Skeleton className="h-3.5 w-2/5 rounded" />
                </div>
            ))}
            <div className="h-9" />
        </div>
    );
}

const InlineSubtaskRows = lazyWarm(
    () => import("./InlineSubtaskRows"),
    "InlineSubtaskRows",
    InlineSubtaskSkeleton,
    StartupSuspense,
);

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

export const SUBTASK_RAIL =
    "pointer-events-none w-px pointer-coarse:hidden bg-gradient-to-b from-wash/[0.14] via-wash/[0.08] to-transparent";

const ICON_COLUMN = "flex w-5 shrink-0 items-center justify-center";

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

export type PanelProps = {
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
    return mounted ? <InlineSubtaskRows {...props} animateOnMount={!openedAtMount} /> : null;
}
