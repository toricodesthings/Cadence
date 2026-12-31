import { countOn } from "./CalendarGrid";
import { getDaysInMonth, getFirstDayOfWeek, isoDay } from "@cadence/domain/time";
import { useLayoutEffect, useMemo, useRef, useState, type Ref } from "react";
import type { Task } from "@cadence/contracts/task";
import type { LocalDate } from "@cadence/domain/time";
import { MONTH_NAMES, getDateFormatConfig, weekdayLabels } from "../../lib/utils/date-format";
import { taskDays } from "../../lib/utils/calendar/schedule-day";
import { parseYMD } from "../../lib/utils/calendar/calendar-math";
import { useToday } from "../../lib/utils/user-zone";

const MONTHS = MONTH_NAMES.map((m) => m.slice(0, 3));

interface MiniMonthProps {
    weekStartsOn: 0 | 1 | 6;
    year: number;
    month: number;
    taskDateCounts: Map<LocalDate, number>;
    holidayDateSet?: Set<LocalDate>;
    birthdayDate?: LocalDate | null;
    personalEventDateSet?: Set<LocalDate>;
    personalEventsByDay?: ReadonlyMap<LocalDate, readonly unknown[]>;
    today: LocalDate;
    onSelectMonth: (month: number) => void;
    onSelectDay: (day: LocalDate) => void;
}

type MiniDayProps = Pick<
    MiniMonthProps,
    | "taskDateCounts"
    | "holidayDateSet"
    | "birthdayDate"
    | "personalEventDateSet"
    | "personalEventsByDay"
    | "today"
    | "onSelectDay"
> & {
    day: number;
    dayStr: LocalDate;
};

function heatStyle(taskCount: number, isToday: boolean) {
    if (!(taskCount > 0 && !isToday)) return undefined;
    const heatOpacity = Math.min(0.7, 0.15 + taskCount * 0.15);
    return {
        backgroundColor: `color-mix(in srgb, var(--accent-primary) ${Math.round(heatOpacity * 100)}%, transparent)`,
    };
}

function MiniDay({
    day,
    dayStr,
    today,
    taskDateCounts,
    holidayDateSet,
    birthdayDate,
    personalEventDateSet,
    personalEventsByDay,
    onSelectDay,
}: MiniDayProps) {
    const isToday = dayStr === today;
    const taskCount = taskDateCounts.get(dayStr) ?? 0;
    const hasHoliday = Boolean(holidayDateSet?.has(dayStr));
    const isBirthday = birthdayDate === dayStr;
    const hasPersonalEvent = Boolean(personalEventDateSet?.has(dayStr));
    const personalEventCount = countOn(personalEventsByDay, dayStr);

    return (
        <button
            type="button"
            onClick={() => onSelectDay(dayStr)}
            className={`
                relative w-full aspect-square flex items-center justify-center
                text-[11px] rounded-xl transition-colors duration-150 cursor-pointer
                ${
                    isToday
                        ? "bg-accent-primary/20 text-accent-primary ring-1 ring-accent-primary font-bold"
                        : "text-twilight-text-muted/90 hover:bg-wash/[0.05] hover:text-twilight-text-soft"
                }
            `}
            style={heatStyle(taskCount, isToday)}
        >
            {day}
            {hasHoliday && (
                <span className="absolute right-[3px] top-[3px] h-[4px] w-[4px] rounded-full bg-solstice shadow-[0_0_6px_rgba(217,106,59,0.4)]" />
            )}
            {isBirthday && (
                <span className="absolute left-[3px] top-[3px] h-[4px] w-[4px] rounded-full bg-violet shadow-[0_0_6px_rgba(155,114,207,0.4)]" />
            )}
            {hasPersonalEvent && <MiniEventMark count={personalEventCount} />}
        </button>
    );
}

function MiniEventMark({ count }: { count: number }) {
    if (count > 1) {
        return (
            <span className="absolute left-1/2 top-[3px] inline-flex min-w-4 -translate-x-1/2 items-center justify-center rounded-full border border-accent-nav-schedule/20 bg-accent-nav-schedule/18 px-1 text-[11px] leading-none font-semibold text-accent-nav-schedule">
                {count}
            </span>
        );
    }
    return (
        <span className="absolute left-1/2 -translate-x-1/2 top-[3px] h-[4px] w-[4px] rounded-full bg-accent-nav-schedule shadow-[0_0_6px_color-mix(in_srgb,var(--accent-nav-schedule)_40%,transparent)]" />
    );
}

function MiniMonth({
    year,
    month,
    taskDateCounts,
    holidayDateSet,
    birthdayDate,
    personalEventDateSet,
    personalEventsByDay,
    today,
    onSelectMonth,
    onSelectDay,
    weekStartsOn,
}: MiniMonthProps) {
    const todayStr = today;
    const daysInMonth = getDaysInMonth(year, month);
    const firstOffset = getFirstDayOfWeek(year, month, weekStartsOn);

    const cells = useMemo(() => {
        const arr: (number | null)[] = [];
        for (let i = 0; i < firstOffset; i++) arr.push(null);
        for (let d = 1; d <= daysInMonth; d++) arr.push(d);
        return arr;
    }, [daysInMonth, firstOffset]);

    return (
        <div data-lift className="surface-card flex flex-col gap-3 rounded-2xl p-4 transition-colors">
            <button
                type="button"
                onClick={() => onSelectMonth(month)}
                className="cursor-pointer pb-1 text-left font-display text-[14px] font-semibold text-twilight-text-soft transition-colors hover:text-accent-primary"
            >
                {MONTHS[month]}
            </button>

            <div className="grid grid-cols-7">
                {weekdayLabels(1, weekStartsOn).map((d, i) => (
                    <div
                        key={i}
                        className="text-center text-[10px] text-twilight-text-muted/90 uppercase font-semibold py-0.5"
                    >
                        {d}
                    </div>
                ))}
            </div>

            <div className="grid grid-cols-7 gap-y-0.5">
                {cells.map((day, i) =>
                    day ? (
                        <MiniDay
                            key={i}
                            day={day}
                            dayStr={isoDay(year, month, day)}
                            today={todayStr}
                            taskDateCounts={taskDateCounts}
                            holidayDateSet={holidayDateSet}
                            birthdayDate={birthdayDate}
                            personalEventDateSet={personalEventDateSet}
                            personalEventsByDay={personalEventsByDay}
                            onSelectDay={onSelectDay}
                        />
                    ) : (
                        <div key={i} />
                    ),
                )}
            </div>
        </div>
    );
}

export interface YearViewProps {
    weekStartsOn?: 0 | 1 | 6;
    year: number;
    tasks: Task[];
    holidayDateSet?: Set<LocalDate>;
    birthdayDate?: LocalDate | null;
    personalEventDateSet?: Set<LocalDate>;
    personalEventsByDay?: ReadonlyMap<LocalDate, readonly unknown[]>;
    onSelectMonth: (month: number, year?: number) => void;
    onSelectDay: (day: LocalDate) => void;
    onYearChange?: (year: number) => void;
    compact?: boolean;
    focusMonth?: number;
}

export function YearView({
    year,
    tasks,
    holidayDateSet,
    birthdayDate,
    personalEventDateSet,
    personalEventsByDay,
    onSelectMonth,
    onSelectDay,
    onYearChange,
    compact = false,
    focusMonth = 0,
    weekStartsOn = getDateFormatConfig().weekStartsOn,
}: YearViewProps) {
    const today = useToday();

    const taskDateCounts = useMemo(() => {
        const map = new Map<LocalDate, number>();
        for (const t of tasks) {
            for (const day of taskDays(t)) map.set(day, (map.get(day) ?? 0) + 1);
        }
        return map;
    }, [tasks]);

    if (compact) {
        return (
            <PhoneYear
                year={year}
                taskDateCounts={taskDateCounts}
                today={today}
                focusMonth={focusMonth}
                onSelectMonth={onSelectMonth}
                onYearChange={onYearChange}
                weekStartsOn={weekStartsOn}
            />
        );
    }

    return (
        <div className="h-full overflow-y-auto">
            <div className="grid grid-cols-3 gap-4 p-1 pb-6">
                {Array.from({ length: 12 }, (_, m) => (
                    <MiniMonth
                        key={m}
                        weekStartsOn={weekStartsOn}
                        year={year}
                        month={m}
                        taskDateCounts={taskDateCounts}
                        holidayDateSet={holidayDateSet}
                        birthdayDate={birthdayDate}
                        personalEventDateSet={personalEventDateSet}
                        personalEventsByDay={personalEventsByDay}
                        today={today}
                        onSelectMonth={onSelectMonth}
                        onSelectDay={onSelectDay}
                    />
                ))}
            </div>
        </div>
    );
}

function PhoneYear({
    year,
    taskDateCounts,
    today,
    focusMonth,
    onSelectMonth,
    onYearChange,
    weekStartsOn,
}: {
    focusMonth: number;
    weekStartsOn: 0 | 1 | 6;
    year: number;
    taskDateCounts: Map<LocalDate, number>;
    today: LocalDate;
    onSelectMonth: (month: number, year: number) => void;
    onYearChange?: (year: number) => void;
}) {
    const { scrollRef, focusRef, anchor, seen, step, handleScroll } = useEndlessYears(year, onYearChange);
    const { y: todayYear } = parseYMD(today);

    return (
        <div
            ref={scrollRef}
            onScroll={handleScroll}
            className="touch-scroll-y h-full px-3 pb-(--orb-clearance) [overflow-anchor:none]"
        >
            {Array.from({ length: YEAR_REACH * 2 + 1 }, (_, i) => anchor - YEAR_REACH + i).map((y) => (
                <section key={y} data-year={y} aria-label={String(y)} style={{ height: step || undefined }}>
                    {Math.abs(y - seen) <= 1 && (
                        <div data-filled className="pt-3">
                            <h2
                                className={`mb-3 border-b border-twilight-border/40 pb-2 font-display text-2xl font-semibold ${y === todayYear ? "text-accent-primary" : "text-twilight-text"}`}
                            >
                                {y}
                            </h2>
                            <div className="grid grid-cols-2 gap-x-4 gap-y-5">
                                {Array.from({ length: 12 }, (_, month) => (
                                    <PhoneMonth
                                        key={month}
                                        ref={y === anchor && month === focusMonth ? focusRef : undefined}
                                        year={y}
                                        month={month}
                                        today={today}
                                        taskDateCounts={taskDateCounts}
                                        onSelectMonth={onSelectMonth}
                                        weekStartsOn={weekStartsOn}
                                    />
                                ))}
                            </div>
                        </div>
                    )}
                </section>
            ))}
        </div>
    );
}

function PhoneMonth({
    ref,
    year,
    month,
    today,
    taskDateCounts,
    onSelectMonth,
    weekStartsOn,
}: {
    ref?: Ref<HTMLButtonElement>;
    year: number;
    month: number;
    today: LocalDate;
    taskDateCounts: Map<LocalDate, number>;
    onSelectMonth: (month: number, year: number) => void;
    weekStartsOn: 0 | 1 | 6;
}) {
    const { y: todayYear, m: todayMonth } = parseYMD(today);
    const todayStr = today;
    const isCurrent = todayYear === year && todayMonth === month;
    const offset = getFirstDayOfWeek(year, month, weekStartsOn);
    const days = getDaysInMonth(year, month);
    const cells = Array.from({ length: 42 }, (_, i) => (i >= offset && i < offset + days ? i - offset + 1 : 0));
    return (
        <button
            ref={ref}
            type="button"
            onClick={() => onSelectMonth(month, year)}
            aria-label={`${MONTH_NAMES[month]} ${year}`}
            data-lift
            className="surface-card flex cursor-pointer flex-col rounded-2xl p-2 text-left transition-colors"
        >
            <span
                className={`mb-1.5 block font-display text-[15px] font-semibold ${isCurrent ? "text-accent-primary" : "text-twilight-text"}`}
            >
                {MONTHS[month]}
            </span>
            {/* Cells keep the month view's 52:50 shape and digit height, so the zoom lands digit on digit. */}
            <span data-zoom-month={`${year}-${month}`} className="grid grid-cols-7" aria-hidden="true">
                {cells.map((day, i) => {
                    if (!day) return <span key={i} className="aspect-[52/50]" />;
                    const dayStr = isoDay(year, month, day);
                    const count = taskDateCounts.get(dayStr) ?? 0;
                    const isToday = dayStr === todayStr;
                    return (
                        <span key={i} className="flex aspect-[52/50] items-start justify-center">
                            <span
                                className={`flex size-4 items-center justify-center rounded-full text-[10.5px] leading-none tabular-nums ${
                                    isToday
                                        ? "bg-accent-primary font-bold text-twilight-void"
                                        : "text-twilight-text-soft"
                                }`}
                                style={
                                    count > 0 && !isToday
                                        ? {
                                              backgroundColor: `color-mix(in srgb, var(--accent-primary) ${Math.min(45, 12 + count * 8)}%, transparent)`,
                                          }
                                        : undefined
                                }
                            >
                                {day}
                            </span>
                        </span>
                    );
                })}
            </span>
        </button>
    );
}

// shortcut: a century either side of the year opened on, widen it if anyone reaches an end.
const YEAR_REACH = 100;

// Every year keeps its place and only those near the view are drawn. Nothing moves `scrollTop` while it
// scrolls: iOS momentum overrides such a write, which once ran the years back to the 1900s.
function useEndlessYears(year: number, onYearChange?: (year: number) => void) {
    const scrollRef = useRef<HTMLDivElement | null>(null);
    const focusRef = useRef<HTMLButtonElement | null>(null);
    const [anchor] = useState(year);
    const [seen, setSeen] = useState(year);
    const [step, setStep] = useState(0);

    const measure = () => scrollRef.current?.querySelector<HTMLElement>("[data-filled]")?.offsetHeight ?? 0;

    // Before paint, so the zoom measures the month where it will rest.
    useLayoutEffect(() => {
        setStep(measure());
    }, []);

    const placed = useRef(false);
    useLayoutEffect(() => {
        const box = scrollRef.current;
        const tile = focusRef.current;
        if (!box || !tile || !step || placed.current) return;
        placed.current = true;
        const offset = tile.getBoundingClientRect().top - box.getBoundingClientRect().top;
        box.scrollTop += offset - (box.clientHeight - tile.offsetHeight) / 2;
    }, [step]);

    const handleScroll = () => {
        const box = scrollRef.current;
        const height = measure() || step;
        if (!box || !height) return;
        if (height !== step) setStep(height);
        const visible = anchor - YEAR_REACH + Math.floor((box.scrollTop + box.clientHeight / 3) / height);
        if (visible === seen) return;
        setSeen(visible);
        onYearChange?.(visible);
    };

    return { scrollRef, focusRef, anchor, seen, step, handleScroll };
}
