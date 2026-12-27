import { useState } from "react";
import { useNavigate } from "react-router";
import { m } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Task } from "@cadence/contracts/task";
import { UtilitySheet } from "../shared/UtilitySheet";
import { DatePicker } from "../shared/DatePicker";
import { TaskCard } from "../tasks/TaskCard";
import { EmptyState } from "../tasks/EmptyState";
import { Button } from "../primitives/Button";
import { addDays, type LocalDate } from "@cadence/domain/time";
import { taskDay } from "@cadence/domain/task-recurrence";
import { formatWeekdayNarrow, formatShortDateLabel } from "../../lib/utils/date-format";
import { getUserZone, useToday } from "../../lib/utils/user-zone";
import { dayMinutes, formatDayMinutes, loadWord } from "../../lib/utils/task/day-load";
import { useDurationGuesser } from "../../hooks/ai/use-duration-guess";
import { FindTimeDayContext } from "../../hooks/tasks/use-find-time";
import { PlanningOfferProvider, usePlanningOffers } from "../../hooks/ai/use-planning-offers";
import { PlanningOfferChip } from "../tasks/PlanningOfferChip";
import { usePlaceTask, useWeekLoad } from "./placing";

const CHIP = "touch-target inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium";
const CHIP_IDLE = "surface-control text-twilight-text-soft";

function sizedNoteOf(minutes: number, unsized: number) {
    if (minutes <= 0) return "";
    return ` · about ${formatDayMinutes(minutes)}${unsized ? ` · ${unsized} not sized` : ""}`;
}

function placeFooter({
    task,
    selected,
    place,
    close,
    navigate,
}: {
    task: Task | null;
    selected: LocalDate;
    place: (task: Task, day: LocalDate) => unknown;
    close: () => void;
    navigate: ReturnType<typeof useNavigate>;
}) {
    return (
        <div className="border-t border-twilight-border px-4 pb-4 pt-3">
            {task ? (
                <Button
                    type="button"
                    className="min-h-12 w-full"
                    onClick={() => {
                        void Promise.resolve(place(task, selected))
                            .then(close)
                            .catch(() => {});
                    }}
                >
                    Place on {formatShortDateLabel(selected)}
                </Button>
            ) : (
                <Button
                    type="button"
                    variant="secondary"
                    className="min-h-12 w-full"
                    onClick={() => {
                        close();
                        navigate(`/schedule?date=${selected}`);
                    }}
                >
                    Open in Schedule
                </Button>
            )}
        </div>
    );
}

export function PlaceSheet({
    open,
    task,
    onClose,
    onOpenTask,
    onPlace,
}: {
    open: boolean;
    task: Task | null;
    onClose: () => void;
    onOpenTask: (taskId: string) => void;
    onPlace?: (task: Task, day: LocalDate) => void;
}) {
    const navigate = useNavigate();
    const defaultPlace = usePlaceTask();
    const place = onPlace ?? defaultPlace;
    const todayIso = useToday();
    const [stripStart, setStripStart] = useState<LocalDate>(todayIso);
    const [picked, setPicked] = useState<LocalDate | null>(null);
    const { tasks, loads, lightest } = useWeekLoad(stripStart, open);
    const selected = picked ?? (task && stripStart === todayIso ? lightest : stripStart);
    const dayTasks = tasks.filter((t) => taskDay(t, getUserZone()) === selected);
    const offers = usePlanningOffers(open ? dayTasks : []);
    const guessOf = useDurationGuesser();
    const { minutes, unsized } = dayMinutes(dayTasks, guessOf);
    const sizedNote = sizedNoteOf(minutes, unsized);

    const close = () => {
        onClose();
        setPicked(null);
        setStripStart(todayIso);
    };
    const jump = (day: LocalDate) => {
        setStripStart(day);
        setPicked(day);
    };
    const shift = (days: number) => {
        const next = addDays(stripStart, days);
        setStripStart(next);
        setPicked(next);
    };

    const band = (
        <div className="shrink-0 space-y-3 border-b border-twilight-border px-4 py-3">
            <div className="flex items-center gap-2">
                <DatePicker
                    label="Pick a date"
                    value={selected}
                    onChange={(date) => date && jump(date)}
                    className="min-w-0 flex-1"
                >
                    <Button
                        variant="ghost"
                        size="none"
                        type="button"
                        className="min-w-0 flex-1 flex-col items-start gap-0 rounded-xl text-left font-normal hover:bg-transparent"
                    >
                        <span className="block truncate font-display text-lg font-semibold text-twilight-text">
                            {formatShortDateLabel(selected)}
                        </span>
                        <span className="text-sm text-twilight-text-soft">
                            {loadWord(loads.get(selected) ?? 0)} day{sizedNote} · tap to pick a date
                        </span>
                    </Button>
                </DatePicker>
                {selected !== todayIso && (
                    <Button
                        variant="ghost"
                        size="none"
                        type="button"
                        onClick={() => jump(todayIso)}
                        className={`${CHIP} ${CHIP_IDLE} font-sans`}
                    >
                        Today
                    </Button>
                )}
            </div>

            <div className="flex items-center gap-1">
                <Button
                    variant="ghost"
                    size="none"
                    type="button"
                    onClick={() => shift(-7)}
                    aria-label="Previous week"
                    className="mobile-icon-button shrink-0"
                >
                    <ChevronLeft size={18} aria-hidden="true" />
                </Button>
                <m.div
                    drag="x"
                    dragConstraints={{ left: 0, right: 0 }}
                    dragElastic={0.2}
                    onDragEnd={(_, info) => {
                        if (Math.abs(info.offset.x) > 50) shift(info.offset.x < 0 ? 7 : -7);
                    }}
                    className="grid flex-1 grid-cols-7 gap-1 touch-pan-y"
                >
                    {[...loads].map(([iso, load]) => {
                        const isSel = iso === selected;
                        return (
                            <Button
                                variant="ghost"
                                size="none"
                                key={iso}
                                type="button"
                                onClick={() => setPicked(iso)}
                                aria-pressed={isSel}
                                aria-label={`${formatShortDateLabel(iso)}, ${loadWord(load)}`}
                                className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl text-twilight-text transition-colors ${
                                    isSel
                                        ? "bg-accent-primary text-twilight-void hover:bg-accent-primary hover:text-twilight-void"
                                        : iso === todayIso
                                          ? "ring-1 ring-accent-primary/50 hover:text-twilight-text"
                                          : "hover:surface-item hover:text-twilight-text"
                                }`}
                            >
                                <span
                                    className={`text-[10px] font-semibold uppercase ${isSel ? "" : "text-twilight-text-muted"}`}
                                >
                                    {formatWeekdayNarrow(iso)}
                                </span>
                                <span className="text-base font-semibold">{Number(iso.slice(8, 10))}</span>
                                <span
                                    aria-hidden="true"
                                    className={`h-1 rounded-full ${isSel ? "bg-twilight-void/60" : "bg-accent-primary/70"}`}
                                    style={{ width: `${Math.min(load, 6) * 3}px` }}
                                />
                            </Button>
                        );
                    })}
                </m.div>
                <Button
                    variant="ghost"
                    size="none"
                    type="button"
                    onClick={() => shift(7)}
                    aria-label="Next week"
                    className="mobile-icon-button shrink-0"
                >
                    <ChevronRight size={18} aria-hidden="true" />
                </Button>
            </div>
        </div>
    );

    const footer = placeFooter({ task, selected, place, close, navigate });

    return (
        <UtilitySheet
            title={task ? `Place “${task.title}”` : "Pick a day"}
            open={open}
            onClose={close}
            band={band}
            footer={footer}
        >
            <section aria-label={`On ${formatShortDateLabel(selected)}`} className="space-y-2">
                <h3 className="px-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-twilight-text-muted">
                    On {formatShortDateLabel(selected)}
                </h3>
                {dayTasks.length ? (
                    <FindTimeDayContext.Provider value={selected}>
                        <PlanningOfferProvider shown={offers.shown}>
                            <div className="flex flex-col gap-0.5">
                                {dayTasks.map((t) => (
                                    <div key={t.id}>
                                        <TaskCard
                                            task={t}
                                            onSelect={(id) => {
                                                close();
                                                onOpenTask(id);
                                            }}
                                        />
                                        {offers.task?.id === t.id && offers.kind ? (
                                            <div className="px-3 pb-2">
                                                <PlanningOfferChip
                                                    kind={offers.kind}
                                                    onAccept={offers.accept}
                                                    onNotNow={offers.notNow}
                                                />
                                            </div>
                                        ) : null}
                                    </div>
                                ))}
                            </div>
                        </PlanningOfferProvider>
                    </FindTimeDayContext.Provider>
                ) : (
                    <EmptyState variant="place" size="inline" title="Wide open." description="Room to breathe." />
                )}
            </section>
        </UtilitySheet>
    );
}
