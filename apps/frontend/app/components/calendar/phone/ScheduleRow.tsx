import { useLayoutEffect, useRef, useState } from "react";
import { motion, useMotionValue, useTransform, type MotionValue, type PanInfo } from "framer-motion";
import { useDraggable } from "@dnd-kit/core";
import { Check, CalendarDays, ArrowRight, Clock } from "lucide-react";
import type { Task } from "@cadence/contracts/task";
import { AgendaRow } from "../../shared/AgendaRow";
import { RoutineAgendaRow } from "../../shared/RoutineAgendaRow";
import { TaskCheckbox } from "../../tasks/TaskCheckbox";
import { SharedMark } from "../../sharing/SharedMark";
import { formatTime } from "../../../lib/utils/date-format";
import { isTimed, scheduleKind, taskDays } from "../../../lib/utils/calendar/schedule-day";
import { today } from "../../../lib/utils/user-zone";
import { isRecurringTask, isRecurringTaskInstance } from "../../../lib/utils/task/task-scheduling";
import { PendingMark } from "../../shared/PendingMark";
import { SPRINGS } from "../../../lib/constants/motion";

const COMMIT = 88;
const FLICK = 520;
const ACTIONS_WIDTH = 220;

export interface ScheduleRowHandlers {
    onOpen: (task: Task) => void;
    onComplete: (task: Task) => void | Promise<unknown>;
    onLater: (task: Task) => void;
    onPickDay: (task: Task) => void;
}

export interface ScheduleRowProps extends ScheduleRowHandlers {
    task: Task;
    routineEmoji?: string | null;
    past?: boolean;
    laterToday?: { time: string; place: () => void } | null;
    dragActive?: boolean;
    reducedMotion?: boolean;
}

function timeRange(task: Task) {
    if (!isTimed(task)) return null;
    const start = formatTime(task.scheduledStart!);
    return task.scheduledEnd ? `${start} – ${formatTime(task.scheduledEnd)}` : start;
}

function rowAbilities(task: Task) {
    const kind = scheduleKind(task);
    const done = task.state === "COMPLETE";
    return {
        kind,
        done,
        movable: kind === "task" && !isRecurringTask(task) && !isRecurringTaskInstance(task),
        canSwipeRight: kind !== "fixed" && !done,
    };
}

function RowBody({
    task,
    kind,
    done,
    routineEmoji,
    onOpen,
    onComplete,
}: {
    task: Task;
    kind: ReturnType<typeof scheduleKind>;
    done: boolean;
    routineEmoji?: string | null;
    onOpen: () => void;
    onComplete: ScheduleRowHandlers["onComplete"];
}) {
    const meta = timeRange(task);
    if (kind === "routine") {
        return (
            <RoutineAgendaRow
                title={task.title}
                emoji={routineEmoji}
                timeLabel={meta}
                done={done}
                onOpen={onOpen}
                onComplete={() => onComplete(task)}
            />
        );
    }
    return (
        <AgendaRow
            leading={
                kind === "fixed" ? (
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center" aria-hidden="true">
                        <span className="h-8 w-1 rounded-full bg-moonlit/70" />
                    </span>
                ) : (
                    <TaskCheckbox task={task} />
                )
            }
            onOpen={onOpen}
            ariaLabel={`Open ${kind === "fixed" ? "fixed block" : "task"} ${task.title}${meta ? `, ${meta}` : ""}`}
            className={`items-center py-1.5 ${kind === "fixed" ? "hover:bg-moonlit/[0.05]" : "hover:bg-wash/[0.04]"}`}
            trailing={<SharedMark task={task} size={16} className="pr-1" />}
        >
            <span className="block truncate text-[15px] leading-snug text-twilight-text">
                {task.title}
                <PendingMark id={task.id} />
            </span>
            {meta ? (
                <span
                    className={`block text-[12px] tabular-nums ${kind === "fixed" ? "text-moonlit" : "text-twilight-text-soft"}`}
                >
                    {meta}
                </span>
            ) : null}
        </AgendaRow>
    );
}

function SwipeTray({
    trayRef,
    opacity,
    task,
    actionsOpen,
    setActionsOpen,
    laterToday,
    onLater,
    onPickDay,
}: {
    trayRef: React.RefObject<HTMLDivElement | null>;
    opacity: MotionValue<number>;
    task: Task;
    actionsOpen: boolean;
    setActionsOpen: (open: boolean) => void;
    laterToday: ScheduleRowProps["laterToday"];
    onLater: ScheduleRowHandlers["onLater"];
    onPickDay: ScheduleRowHandlers["onPickDay"];
}) {
    const anchor = taskDays(task)[0];
    const laterLabel = !anchor || anchor <= today() ? "Tomorrow" : "Next day";
    return (
        <motion.div
            ref={trayRef}
            style={{ opacity }}
            className="absolute inset-y-0 right-0 flex items-center gap-1.5 pr-2"
            aria-hidden={!actionsOpen}
        >
            <button
                type="button"
                tabIndex={actionsOpen ? 0 : -1}
                onClick={() => {
                    setActionsOpen(false);
                    onLater(task);
                }}
                className="flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-2xl bg-wash/[0.07] px-3 text-[13px] font-medium text-twilight-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50"
            >
                <ArrowRight size={14} aria-hidden="true" />
                {laterLabel}
            </button>
            <button
                type="button"
                tabIndex={actionsOpen ? 0 : -1}
                onClick={() => {
                    setActionsOpen(false);
                    onPickDay(task);
                }}
                className="flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-2xl bg-wash/[0.07] px-3 text-[13px] font-medium text-twilight-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50"
            >
                <CalendarDays size={14} aria-hidden="true" />
                Pick day
            </button>
            {laterToday ? (
                <button
                    type="button"
                    tabIndex={actionsOpen ? 0 : -1}
                    aria-label={`Later today at ${laterToday.time}`}
                    onClick={() => {
                        setActionsOpen(false);
                        laterToday.place();
                    }}
                    className="flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-2xl bg-accent-primary/15 px-3 text-[13px] font-medium text-twilight-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50"
                >
                    <Clock size={14} aria-hidden="true" />
                    {laterToday.time}
                </button>
            ) : null}
        </motion.div>
    );
}

function SwipeSurface({
    swipeable,
    movable,
    canSwipeRight,
    reducedMotion,
    actionsOpen,
    actionsWidth,
    x,
    onDragStart,
    onDragEnd,
    children,
}: {
    swipeable: boolean;
    movable: boolean;
    canSwipeRight: boolean;
    reducedMotion?: boolean;
    actionsOpen: boolean;
    actionsWidth: number;
    x: MotionValue<number>;
    onDragStart: () => void;
    onDragEnd: (event: unknown, info: PanInfo) => void;
    children: React.ReactNode;
}) {
    return (
        <motion.div
            drag={swipeable ? "x" : false}
            dragDirectionLock
            dragConstraints={{ left: movable ? -actionsWidth : 0, right: 0 }}
            dragElastic={reducedMotion ? 0 : { left: 0.08, right: canSwipeRight ? 0.6 : 0 }}
            dragMomentum={false}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
            animate={{ x: actionsOpen ? -actionsWidth : 0 }}
            transition={reducedMotion ? { duration: 0 } : SPRINGS.GLIDE}
            style={{ x }}
            className="relative rounded-[26px]"
        >
            {children}
        </motion.div>
    );
}

export function ScheduleRow({
    task,
    routineEmoji,
    past,
    laterToday,
    dragActive,
    reducedMotion,
    onOpen,
    onComplete,
    onLater,
    onPickDay,
}: ScheduleRowProps) {
    const { kind, done, movable, canSwipeRight } = rowAbilities(task);
    const [actionsOpen, setActionsOpen] = useState(false);
    const swiped = useRef(false);
    const x = useMotionValue(0);
    const doneOpacity = useTransform(x, [0, COMMIT], [0, 1]);
    const tray = useRef<HTMLDivElement>(null);
    const [actionsWidth, setActionsWidth] = useState(ACTIONS_WIDTH);
    useLayoutEffect(() => {
        const el = tray.current;
        if (!movable || !el) return;
        setActionsWidth(el.offsetWidth);
        if (typeof ResizeObserver === "undefined") return;
        const observer = new ResizeObserver(() => setActionsWidth(el.offsetWidth));
        observer.observe(el);
        return () => observer.disconnect();
    }, [movable]);
    const actionsOpacity = useTransform(x, [-actionsWidth, -24, 0], [1, 0.4, 0]);

    const { setNodeRef, listeners, isDragging } = useDraggable({
        id: `phone-row-${task.id}`,
        data: { taskId: task.id },
        disabled: !movable,
    });

    const handleDragEnd = (_: unknown, info: PanInfo) => {
        const { offset, velocity } = info;
        swiped.current = true;
        window.setTimeout(() => {
            swiped.current = false;
        }, 0);
        if (canSwipeRight && (offset.x > COMMIT || (velocity.x > FLICK && offset.x > 24))) {
            void onComplete(task);
            setActionsOpen(false);
            return;
        }
        if (movable) setActionsOpen(offset.x < -COMMIT / 2 || (velocity.x < -FLICK && offset.x < -12));
        else setActionsOpen(false);
    };

    const open = () => {
        if (swiped.current) return;
        if (actionsOpen) setActionsOpen(false);
        else onOpen(task);
    };

    const swipeable = (canSwipeRight || movable) && !dragActive;

    return (
        <div
            ref={setNodeRef}
            onTouchStart={listeners?.onTouchStart as React.TouchEventHandler<HTMLDivElement> | undefined}
            data-dnd-draggable={movable ? "true" : undefined}
            className={`relative overflow-hidden rounded-[26px] transition-opacity ${past || isDragging ? "opacity-55" : ""}`}
        >
            {canSwipeRight ? (
                <motion.div
                    aria-hidden="true"
                    style={{ opacity: doneOpacity }}
                    className="absolute inset-0 flex items-center rounded-[26px] bg-accent-primary/15 pl-5 text-accent-primary"
                >
                    <Check size={18} />
                </motion.div>
            ) : null}
            {movable ? (
                <SwipeTray
                    trayRef={tray}
                    opacity={actionsOpacity}
                    task={task}
                    actionsOpen={actionsOpen}
                    setActionsOpen={setActionsOpen}
                    laterToday={laterToday}
                    onLater={onLater}
                    onPickDay={onPickDay}
                />
            ) : null}
            <SwipeSurface
                swipeable={swipeable}
                movable={movable}
                canSwipeRight={canSwipeRight}
                reducedMotion={reducedMotion}
                actionsOpen={actionsOpen}
                actionsWidth={actionsWidth}
                x={x}
                onDragStart={() => {
                    swiped.current = true;
                }}
                onDragEnd={handleDragEnd}
            >
                <RowBody
                    task={task}
                    kind={kind}
                    done={done}
                    routineEmoji={routineEmoji}
                    onOpen={open}
                    onComplete={onComplete}
                />
            </SwipeSurface>
        </div>
    );
}
