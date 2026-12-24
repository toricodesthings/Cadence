import { getDaysInMonth, getFirstDayOfWeek, isoDay } from "@cadence/domain/time";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { Task } from "@cadence/contracts/task";
import type { LocalDate } from "@cadence/domain/time";
import { MONTH_NAMES, getDateFormatConfig, weekdayLabels } from "../../../lib/utils/date-format";
import { dayHeading, dayOfMonth, dayShortHeading, weekdayName } from "../../../lib/utils/calendar/calendar-math";
import { useToday } from "../../../lib/utils/user-zone";
import { dayLoad, scheduleKind, splitDay } from "../../../lib/utils/calendar/schedule-day";
import { loadWord } from "../../../lib/utils/task/day-load";
import { useLoadShare } from "../../../hooks/sharing/use-load-share";
import { ScheduleRow, type ScheduleRowHandlers } from "./ScheduleRow";

const FOLD_AT = 12;
const INTENT = 8;

export interface MonthFoldProps extends ScheduleRowHandlers {
    weekStartsOn?: 0 | 1 | 6;
    year: number;
    month: number;
    selectedIso: LocalDate;
    groups: Map<LocalDate, Task[]>;
    markers: Map<LocalDate, string[]>;
    routineEmoji: (task: Task) => string | null;
    onSelect: (iso: LocalDate) => void;
    onOpenDay: (iso: LocalDate) => void;
    onNextMonth: () => void;
    dragActive?: boolean;
    reducedMotion?: boolean;
}

function isBusy(iso: LocalDate, groups: Map<LocalDate, Task[]>, markers: Map<LocalDate, string[]>): boolean {
    return (groups.get(iso)?.length ?? 0) > 0 || (markers.get(iso)?.length ?? 0) > 0;
}

function anchorY(topY: number | null, y: number, direction: "up" | "down" | null): number {
    return topY === null || direction === "up" ? y : topY;
}

function foldIntent(
    t: { y: number; topY: number | null },
    y: number,
    folded: boolean,
    direction: "up" | "down" | null,
): boolean | null {
    if (!folded && direction === "up" && t.y - y > INTENT) return true;
    return folded && t.topY !== null && y - t.topY > INTENT ? false : null;
}

type MonthDay = {
    iso: LocalDate;
    items: Task[];
    names: string[] | undefined;
    selected: boolean;
    isToday: boolean;
    shareOf: ReturnType<typeof useLoadShare>;
};

function monthDayLabel({ iso, items, names, selected, isToday, shareOf }: MonthDay): string {
    const marked = (names?.length ?? 0) > 0;
    return `${dayHeading(iso)}${isToday ? ", today" : ""}${items.length ? `, ${loadWord(dayLoad(items, shareOf))}` : ", open"}${marked ? `, ${names!.join(", ")}` : ""}${selected ? ". Tap again to open the day" : ""}`;
}

function DayDots({ kinds, marked }: { kinds: Set<ReturnType<typeof scheduleKind>>; marked: boolean }) {
    return (
        <>
            {kinds.has("task") ? <span className="h-1.5 w-1.5 rounded-full bg-accent-primary/80" /> : null}
            {kinds.has("fixed") ? <span className="h-1.5 w-1.5 rounded-full bg-moonlit/80" /> : null}
            {kinds.has("routine") ? <span className="h-1.5 w-1.5 rounded-full border border-moonlit/70" /> : null}
            {marked ? <span className="h-1.5 w-1.5 rounded-full bg-solstice" /> : null}
        </>
    );
}

function MonthDayCell({ onPick, ...day }: MonthDay & { onPick: (iso: LocalDate) => void }) {
    const { iso, items, names, selected, isToday } = day;
    const kinds = new Set(items.filter((t) => t.state !== "COMPLETE").map(scheduleKind));
    const marked = (names?.length ?? 0) > 0;
    return (
        <span role="gridcell" aria-selected={selected}>
            <button
                type="button"
                onClick={() => onPick(iso)}
                aria-label={monthDayLabel(day)}
                className="flex min-h-11 w-full cursor-pointer flex-col items-center justify-center gap-1 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50 rounded-xl"
            >
                <span
                    className={`flex h-8 w-8 items-center justify-center rounded-full text-[14px] tabular-nums transition-colors ${
                        selected
                            ? "bg-accent-primary font-semibold text-twilight-void"
                            : isToday
                              ? "font-semibold text-accent-primary ring-1 ring-accent-primary/60"
                              : "text-twilight-text"
                    }`}
                >
                    {dayOfMonth(iso)}
                </span>
                <span className="flex h-1.5 items-center gap-0.5" aria-hidden="true">
                    <DayDots kinds={kinds} marked={marked} />
                </span>
            </button>
        </span>
    );
}

export function MonthFold({
    year,
    month,
    selectedIso,
    groups,
    markers,
    routineEmoji,
    onSelect,
    onOpenDay,
    onNextMonth,
    dragActive,
    reducedMotion,
    weekStartsOn = getDateFormatConfig().weekStartsOn,
    ...handlers
}: MonthFoldProps) {
    const todayIso = useToday();
    const shareOf = useLoadShare();
    const [folded, setFolded] = useState(false);
    const listRef = useRef<HTMLDivElement | null>(null);
    const touch = useRef<{ x: number; y: number; lastY: number; topY: number | null; onGrid: boolean } | null>(null);
    const direction = useRef<"up" | "down" | null>(null);

    const weeks = useMemo(() => {
        const cells: (LocalDate | null)[] = Array.from(
            { length: getFirstDayOfWeek(year, month, weekStartsOn) },
            () => null,
        );
        for (let day = 1; day <= getDaysInMonth(year, month); day++) cells.push(isoDay(year, month, day));
        while (cells.length % 7) cells.push(null);
        return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
    }, [month, weekStartsOn, year]);

    useEffect(() => {
        direction.current = null;
        listRef.current?.scrollTo({ top: 0 });
    }, [selectedIso]);

    const agenda = useMemo(() => {
        const blocks: Array<{ kind: "day"; iso: LocalDate } | { kind: "open"; from: LocalDate; to: LocalDate }> = [];
        const selectedDay = dayOfMonth(selectedIso);
        for (let day = selectedDay; day <= getDaysInMonth(year, month); day++) {
            const iso = isoDay(year, month, day);
            if (isBusy(iso, groups, markers) || iso === selectedIso) {
                blocks.push({ kind: "day", iso });
                continue;
            }
            const last = blocks[blocks.length - 1];
            if (last?.kind === "open") last.to = iso;
            else blocks.push({ kind: "open", from: iso, to: iso });
        }
        return blocks;
    }, [groups, markers, month, selectedIso, year]);

    const handleScroll = (event: React.UIEvent<HTMLDivElement>) => {
        const top = event.currentTarget.scrollTop;
        if (!folded && top > FOLD_AT) setFolded(true);
        else if (folded && top <= 0 && direction.current === "down") setFolded(false);
    };

    const atTop = () => (listRef.current?.scrollTop ?? 0) <= 0;

    const handleTouchStart = (event: React.TouchEvent) => {
        const { clientX: x, clientY: y } = event.touches[0];
        direction.current = null;
        const onGrid = !listRef.current?.contains(event.target as Node);
        touch.current = { x, y, lastY: y, topY: onGrid || atTop() ? y : null, onGrid };
    };

    const trackDirection = (t: { lastY: number }, y: number) => {
        if (y !== t.lastY) direction.current = y < t.lastY ? "up" : "down";
        t.lastY = y;
    };

    const handleTouchMove = (event: React.TouchEvent) => {
        const t = touch.current;
        if (!t || dragActive) return;
        const { clientX: x, clientY: y } = event.touches[0];
        trackDirection(t, y);
        if (Math.abs(y - t.y) <= Math.abs(x - t.x)) return;
        t.topY = !t.onGrid && !atTop() ? null : anchorY(t.topY, y, direction.current);
        const intent = foldIntent(t, y, folded, direction.current);
        if (intent !== null) setFolded(intent);
    };

    const handleWheel = (event: React.WheelEvent) => {
        if (folded && event.deltaY < -20 && atTop()) setFolded(false);
    };

    const handleCell = (iso: LocalDate) => {
        if (iso === selectedIso) onOpenDay(iso);
        else onSelect(iso);
    };

    const rowTransition = reducedMotion ? { duration: 0 } : { type: "spring" as const, stiffness: 420, damping: 40 };

    return (
        <div className="flex h-full min-h-0 flex-col" onTouchStart={handleTouchStart} onTouchMove={handleTouchMove}>
            <div className="shrink-0 px-3 pt-1">
                <div className="grid grid-cols-7" aria-hidden="true">
                    {weekdayLabels(1, weekStartsOn).map((label, i) => (
                        <span
                            key={i}
                            className="py-1 text-center text-[10px] font-semibold uppercase text-twilight-text-muted"
                        >
                            {label}
                        </span>
                    ))}
                </div>
                <div role="grid" aria-label={`${MONTH_NAMES[month]} ${year}`}>
                    <AnimatePresence initial={false}>
                        {weeks.map((week) => {
                            const visible = !folded || week.includes(selectedIso);
                            if (!visible) return null;
                            return (
                                <motion.div
                                    key={week.find(Boolean)}
                                    role="row"
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: "auto", opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    transition={rowTransition}
                                    className="grid grid-cols-7 overflow-hidden"
                                >
                                    {week.map((iso, i) => {
                                        if (!iso) return <span key={i} role="gridcell" aria-label="No day" />;
                                        return (
                                            <MonthDayCell
                                                key={iso}
                                                iso={iso}
                                                items={groups.get(iso) ?? []}
                                                names={markers.get(iso)}
                                                selected={iso === selectedIso}
                                                isToday={iso === todayIso}
                                                shareOf={shareOf}
                                                onPick={handleCell}
                                            />
                                        );
                                    })}
                                </motion.div>
                            );
                        })}
                    </AnimatePresence>
                </div>
                <button
                    type="button"
                    onClick={() => setFolded((value) => !value)}
                    aria-expanded={!folded}
                    aria-label={folded ? "Show the whole month" : "Fold the month into this week"}
                    className="hit-area mx-auto flex h-6 w-16 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50"
                >
                    {folded ? (
                        <ChevronDown size={16} className="text-twilight-text-soft" aria-hidden="true" />
                    ) : (
                        <span className="h-1 w-9 rounded-full bg-twilight-text-soft/35" aria-hidden="true" />
                    )}
                </button>
            </div>

            <div
                ref={listRef}
                onScroll={handleScroll}
                onWheel={handleWheel}
                className="touch-scroll-y min-h-0 flex-1 border-t border-twilight-border/40 px-3 pb-(--orb-clearance)"
            >
                {agenda.map((block) => {
                    if (block.kind === "open") {
                        const label =
                            block.from === block.to
                                ? dayShortHeading(block.from)
                                : `${dayShortHeading(block.from)} – ${dayShortHeading(block.to)}`;
                        return (
                            <button
                                key={block.from}
                                type="button"
                                onClick={() => onOpenDay(block.from)}
                                className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-2xl px-2 text-left text-[13px] text-twilight-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50"
                            >
                                <span className="text-twilight-text-soft">{label}</span>
                                <span aria-hidden="true">·</span>
                                <span>open</span>
                            </button>
                        );
                    }

                    const items = groups.get(block.iso) ?? [];
                    const { allDay, timed } = splitDay(items);
                    const relation = block.iso === todayIso ? "Today" : null;
                    const dayMarkers = markers.get(block.iso) ?? [];
                    return (
                        <section key={block.iso} aria-label={dayHeading(block.iso)} className="pb-2">
                            <button
                                type="button"
                                onClick={() => onOpenDay(block.iso)}
                                className="group flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-2xl px-2 pt-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50"
                            >
                                <span
                                    className={`font-display text-[15px] font-semibold ${relation ? "text-accent-primary" : "text-twilight-text"}`}
                                >
                                    {`${weekdayName(block.iso)} ${dayOfMonth(block.iso)}`}
                                </span>
                                {relation ? (
                                    <span className="text-[12px] text-accent-primary/90">{relation}</span>
                                ) : null}
                                <span className="min-w-0 flex-1 truncate text-[12px] text-twilight-text-soft">
                                    {[items.length ? loadWord(dayLoad(items, shareOf)) : null, ...dayMarkers]
                                        .filter(Boolean)
                                        .join(" · ")}
                                </span>
                                <ChevronRight
                                    size={15}
                                    className="shrink-0 text-twilight-text-muted transition-colors group-hover:text-twilight-text"
                                    aria-hidden="true"
                                />
                            </button>
                            {items.length === 0 ? (
                                <p className="px-2 pb-2 text-[13px] text-twilight-text-muted">Nothing planned.</p>
                            ) : (
                                [...allDay, ...timed].map((task) => (
                                    <ScheduleRow
                                        key={task.id}
                                        task={task}
                                        routineEmoji={routineEmoji(task)}
                                        dragActive={dragActive}
                                        reducedMotion={reducedMotion}
                                        {...handlers}
                                    />
                                ))
                            )}
                        </section>
                    );
                })}
                <button
                    type="button"
                    onClick={onNextMonth}
                    className="mx-auto mt-4 flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-4 text-[13px] text-twilight-text-soft transition-colors hover:bg-wash/[0.05] hover:text-twilight-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50"
                >
                    On to {MONTH_NAMES[(month + 1) % 12]}
                    <ChevronRight size={14} aria-hidden="true" />
                </button>
            </div>
        </div>
    );
}
