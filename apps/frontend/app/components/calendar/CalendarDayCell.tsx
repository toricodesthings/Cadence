import { Tip } from "../primitives/Tooltip";
import { MorePopover } from "./MorePopover";
import { useDroppable } from "@dnd-kit/core";
import { CalendarTaskChip } from "./CalendarTaskChip";
import type { CalendarEventInfo } from "./CalendarEventPopover";
import type { Task } from "@cadence/contracts/task";
import { weekdayOf, type LocalDate } from "@cadence/domain/time";
import { dayOfMonth } from "../../lib/utils/calendar/calendar-math";
import { splitMonthDay } from "../../lib/utils/calendar/schedule-day";
import { formatTime } from "../../lib/utils/date-format";

const MAX_VISIBLE_TASKS = 2;

interface CalendarDayCellProps {
    day: LocalDate | null;
    isToday: boolean;
    isPast?: boolean;
    isSelected: boolean;
    hasTask: boolean;
    hasHoliday?: boolean;
    hasBirthday?: boolean;
    hasPersonalEvent?: boolean;
    personalEventCount?: number;
    onSelect: (day: LocalDate) => void;
    variant?: "compact" | "full";
    tasks?: Task[];
    onSelectTask?: (taskId: string) => void;
    onContextAdd?: (info: CalendarEventInfo) => void;
}

type CompactDayCellProps = Pick<
    CalendarDayCellProps,
    "isToday" | "isSelected" | "hasTask" | "hasHoliday" | "hasBirthday" | "hasPersonalEvent" | "personalEventCount"
> & {
    day: LocalDate;
    onSelect: (day: LocalDate) => void;
};

function compactTone(isSelected: boolean, isToday: boolean): string {
    if (isToday) return "";
    return isSelected ? "bg-wash/[0.08] text-twilight-text ring-1 ring-wash/10" : "text-twilight-text-muted";
}

function CompactMarks({
    hasTask,
    hasHoliday,
    hasBirthday,
    hasPersonalEvent,
    personalEventCount,
}: Pick<CompactDayCellProps, "hasTask" | "hasHoliday" | "hasBirthday" | "hasPersonalEvent"> & {
    personalEventCount: number;
}) {
    return (
        <span className="absolute bottom-1 left-1/2 flex -translate-x-1/2 items-center gap-1">
            {hasTask && <span className="h-1 w-1 rounded-full bg-accent-primary/60" />}
            {hasHoliday && (
                <span className="h-1.5 w-1.5 rounded-full bg-solstice shadow-[0_0_6px_rgba(217,106,59,0.45)]" />
            )}
            {hasBirthday && (
                <span className="h-1.5 w-1.5 rounded-full bg-violet shadow-[0_0_6px_rgba(155,114,207,0.45)]" />
            )}
            {hasPersonalEvent ? <CompactEventMark count={personalEventCount} /> : null}
        </span>
    );
}

function CompactDayCell({
    day,
    isToday,
    isSelected,
    hasTask,
    hasHoliday,
    hasBirthday,
    hasPersonalEvent,
    personalEventCount = 0,
    onSelect,
}: CompactDayCellProps) {
    const marked = (hasTask || hasHoliday || hasBirthday || hasPersonalEvent) && !isToday;
    const tone = compactTone(isSelected, isToday);
    return (
        <button
            onClick={() => onSelect(day)}
            className={`
                relative aspect-square w-full max-w-8 rounded-lg flex items-center justify-center text-[13px]
                transition-colors duration-200 cursor-pointer
                ${
                    isToday
                        ? "bg-accent-primary/20 text-accent-primary ring-1 ring-accent-primary font-bold"
                        : "hover:bg-wash/[0.06]"
                }
                ${tone}
            `}
        >
            {dayOfMonth(day)}
            {marked && (
                <CompactMarks
                    hasTask={hasTask}
                    hasHoliday={hasHoliday}
                    hasBirthday={hasBirthday}
                    hasPersonalEvent={hasPersonalEvent}
                    personalEventCount={personalEventCount}
                />
            )}
        </button>
    );
}

function CompactEventMark({ count }: { count: number }) {
    if (count > 1) {
        return (
            <span className="inline-flex min-w-4 items-center justify-center rounded-full border border-accent-nav-schedule/20 bg-accent-nav-schedule/15 px-1 text-[11px] font-semibold text-accent-nav-schedule">
                {count}
            </span>
        );
    }
    return (
        <span className="h-1.5 w-1.5 rounded-full bg-accent-nav-schedule shadow-[0_0_6px_color-mix(in_srgb,var(--accent-nav-schedule)_45%,transparent)]" />
    );
}

function DayMarkers({
    hasHoliday,
    hasBirthday,
    hasPersonalEvent,
    personalEventCount = 0,
}: Pick<CalendarDayCellProps, "hasHoliday" | "hasBirthday" | "hasPersonalEvent" | "personalEventCount">) {
    return (
        <span className="flex items-center gap-1.5">
            {hasHoliday && (
                <Tip label="Holiday">
                    <span
                        role="img"
                        aria-label="Holiday"
                        className="h-2 w-2 shrink-0 rounded-full bg-solstice shadow-[0_0_8px_rgba(217,106,59,0.45)]"
                    />
                </Tip>
            )}
            {hasBirthday && (
                <Tip label="Birthday">
                    <span
                        role="img"
                        aria-label="Birthday"
                        className="h-2 w-2 shrink-0 rounded-full bg-violet shadow-[0_0_8px_rgba(155,114,207,0.45)]"
                    />
                </Tip>
            )}
            {hasPersonalEvent ? <FullEventMark count={personalEventCount} /> : null}
        </span>
    );
}

function FullEventMark({ count }: { count: number }) {
    if (count > 1) {
        return (
            <Tip label={`${count} personal events`}>
                <span
                    role="img"
                    aria-label={`${count} personal events`}
                    className="inline-flex min-w-5 items-center justify-center rounded-full border border-accent-nav-schedule/20 bg-accent-nav-schedule/12 px-1.5 py-0.5 text-[10px] font-semibold text-accent-nav-schedule"
                >
                    {count}
                </span>
            </Tip>
        );
    }
    return (
        <Tip label="Personal event">
            <span
                role="img"
                aria-label="Personal event"
                className="h-2 w-2 shrink-0 rounded-full bg-accent-nav-schedule shadow-[0_0_8px_color-mix(in_srgb,var(--accent-nav-schedule)_45%,transparent)]"
            />
        </Tip>
    );
}

type FixedLine = NonNullable<ReturnType<typeof splitMonthDay>["fixed"]>;

function FixedSummary({ fixed, onOpen }: { fixed: FixedLine; onOpen: () => void }) {
    const start = fixed.start ? formatTime(fixed.start.toISOString()) : null;
    const end = fixed.end ? formatTime(fixed.end.toISOString()) : null;
    return (
        <div className="relative z-10 w-full px-1 pb-0.5 @container">
            <button
                type="button"
                onClick={(e) => {
                    e.stopPropagation();
                    onOpen();
                }}
                aria-label={`${fixed.count} fixed${start && end ? `, ${start} to ${end}` : ""}. Open day`}
                className="flex w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-lg px-1.5 py-1 text-left text-[11px] tabular-nums text-twilight-text-soft transition-colors hover:bg-wash/[0.05]"
            >
                <span className="h-3 w-[3px] shrink-0 rounded-full bg-moonlit" aria-hidden="true" />
                <span className="min-w-0 truncate">
                    {start ? (
                        <>
                            <span>{start}</span>
                            <span className="hidden @[9.5rem]:inline">{end ? `–${end}` : ""}</span>
                        </>
                    ) : null}
                </span>
                <span className="shrink-0">
                    · {fixed.count}
                    <span className="hidden @[11rem]:inline"> fixed</span>
                </span>
            </button>
        </div>
    );
}

type DayChipsProps = { items: Task[]; sourceId: string; onSelectTask: (taskId: string) => void };

function DayChips({ items, sourceId, onSelectTask }: DayChipsProps) {
    const hiddenCount = items.length - MAX_VISIBLE_TASKS;
    const chip = (task: Task) => (
        <CalendarTaskChip key={task.id} task={task} variant="pill" month sourceId={sourceId} onSelect={onSelectTask} />
    );
    return (
        <div className="relative z-10 w-full px-1 pb-1 flex flex-col gap-[2px]">
            {items.slice(0, MAX_VISIBLE_TASKS).map(chip)}

            {hiddenCount > 0 && (
                <MorePopover count={hiddenCount} className="rounded-xl hover:bg-wash/[0.04]">
                    {items.slice(MAX_VISIBLE_TASKS).map(chip)}
                </MorePopover>
            )}
        </div>
    );
}

const noop = () => {};

export function CalendarDayCell(props: CalendarDayCellProps) {
    const { day, variant = "compact" } = props;
    if (!day) {
        if (variant === "compact") {
            return <div className="invisible aspect-square w-full max-w-8 rounded-lg" aria-hidden="true" />;
        }
        return <div className="invisible" aria-hidden="true" />;
    }
    if (variant === "compact") return <CompactDayCell {...props} day={day} />;
    return <FullDayCell {...props} day={day} />;
}

function dateToneClass(isToday: boolean, isSelected: boolean): string {
    if (isToday) return "text-accent-primary font-semibold";
    return isSelected ? "text-twilight-text" : "text-twilight-text-soft";
}

function cellState(isToday: boolean, isSelected: boolean) {
    if (isToday) return "today";
    return isSelected ? "selected" : undefined;
}

function cellStateClasses({
    day,
    isOver,
    isToday,
    isSelected,
    isPast,
}: {
    day: LocalDate;
    isOver: boolean;
    isToday: boolean;
    isSelected: boolean;
    isPast: boolean;
}): string {
    const dayOfWeek = weekdayOf(day);
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    return [
        isOver ? "!border-moonlit/40 !bg-[color-mix(in_srgb,var(--color-moonlit)_14%,transparent)]" : "",
        isWeekend && !isToday && !isSelected ? "opacity-[0.94]" : "",
        isToday ? "ring-1 ring-accent-primary/40" : "",
        isPast && !isToday ? "opacity-80 hover:opacity-100" : "",
    ].join(" ");
}

function FullDayCell({
    day,
    isToday,
    isPast = false,
    isSelected,
    hasHoliday,
    hasBirthday,
    hasPersonalEvent,
    personalEventCount,
    onSelect,
    tasks = [],
    onSelectTask,
    onContextAdd,
}: CalendarDayCellProps & { day: LocalDate }) {
    const dateStr = day;

    const handleContextMenu = (e: React.MouseEvent) => {
        e.preventDefault();
        if (!onContextAdd) return;
        onContextAdd({
            date: dateStr,
            startHour: 9,
            startMinute: 0,
            isAllDay: true,
        });
    };

    const { setNodeRef, isOver } = useDroppable({
        id: `day-${dateStr}`,
    });

    const { items, fixed } = splitMonthDay(tasks);
    const dateTone = dateToneClass(isToday, isSelected);

    return (
        <div
            ref={setNodeRef}
            data-day={dateStr}
            onContextMenu={handleContextMenu}
            data-lift
            data-state={cellState(isToday, isSelected)}
            className={`
                focus-inset surface-card relative flex h-full flex-col items-start rounded-2xl text-sm
                transition-[background-color,border-color,box-shadow,opacity] duration-200 cursor-pointer overflow-hidden
                ${cellStateClasses({ day, isOver, isToday, isSelected, isPast })}
            `}
            style={{ minHeight: 120 }}
        >
            <button
                type="button"
                onClick={() => onSelect(day)}
                className={`
                    px-2 py-1 w-full rounded-2xl text-left flex items-center justify-between cursor-pointer
                    after:absolute after:inset-0 after:content-['']
                    ${dateTone}
                `}
            >
                <span
                    className={`
                    font-display text-[13px] font-medium tracking-tight leading-none
                    w-6 h-6 inline-flex items-center justify-center shrink-0
                    ${isToday ? "rounded-full bg-accent-primary/20 text-accent-primary ring-1 ring-accent-primary shadow-[0_0_8px_color-mix(in_srgb,var(--accent-primary)_15%,transparent)]" : ""}
                `}
                >
                    {dayOfMonth(day)}
                </span>
                <DayMarkers
                    hasHoliday={hasHoliday}
                    hasBirthday={hasBirthday}
                    hasPersonalEvent={hasPersonalEvent}
                    personalEventCount={personalEventCount}
                />
            </button>

            {fixed ? <FixedSummary fixed={fixed} onOpen={() => onSelect(day)} /> : null}

            {items.length > 0 && (
                <DayChips items={items} sourceId={`day-${dateStr}`} onSelectTask={onSelectTask ?? noop} />
            )}
        </div>
    );
}
