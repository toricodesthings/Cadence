import { getDaysInMonth, getFirstDayOfWeek, isoDay } from "@cadence/domain/time";
import { useEffect, useMemo, useRef } from "react";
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
    personalEventDateCounts?: Record<LocalDate, number>;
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
    | "personalEventDateCounts"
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
    personalEventDateCounts,
    onSelectDay,
}: MiniDayProps) {
    const isToday = dayStr === today;
    const taskCount = taskDateCounts.get(dayStr) ?? 0;
    const hasHoliday = Boolean(holidayDateSet?.has(dayStr));
    const isBirthday = birthdayDate === dayStr;
    const hasPersonalEvent = Boolean(personalEventDateSet?.has(dayStr));
    const personalEventCount = personalEventDateCounts?.[dayStr] ?? 0;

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
    personalEventDateCounts,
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
                            personalEventDateCounts={personalEventDateCounts}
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
    personalEventDateCounts?: Record<LocalDate, number>;
    onSelectMonth: (month: number) => void;
    onSelectDay: (day: LocalDate) => void;
    compact?: boolean;
}

export function YearView({
    year,
    tasks,
    holidayDateSet,
    birthdayDate,
    personalEventDateSet,
    personalEventDateCounts,
    onSelectMonth,
    onSelectDay,
    compact = false,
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
                onSelectMonth={onSelectMonth}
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
                        personalEventDateCounts={personalEventDateCounts}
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
    onSelectMonth,
    weekStartsOn,
}: {
    weekStartsOn: 0 | 1 | 6;
    year: number;
    taskDateCounts: Map<LocalDate, number>;
    today: LocalDate;
    onSelectMonth: (month: number) => void;
}) {
    const todayStr = today;
    const { y: todayYear, m: todayMonth } = parseYMD(today);
    const currentRef = useRef<HTMLButtonElement | null>(null);

    useEffect(() => {
        currentRef.current?.scrollIntoView({ block: "center" });
    }, [year]);

    return (
        <div className="touch-scroll-y h-full px-3 pb-(--orb-clearance) pt-2">
            <div className="grid grid-cols-2 gap-x-4 gap-y-5">
                {Array.from({ length: 12 }, (_, month) => {
                    const isCurrent = todayYear === year && todayMonth === month;
                    const cells = [
                        ...Array.from({ length: getFirstDayOfWeek(year, month, weekStartsOn) }, () => 0),
                        ...Array.from({ length: getDaysInMonth(year, month) }, (_, i) => i + 1),
                    ];
                    return (
                        <button
                            key={month}
                            ref={isCurrent ? currentRef : undefined}
                            type="button"
                            onClick={() => onSelectMonth(month)}
                            aria-label={`${MONTH_NAMES[month]} ${year}`}
                            data-lift
                            className="surface-card cursor-pointer rounded-2xl p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50"
                        >
                            <span
                                className={`mb-1.5 block font-display text-[15px] font-semibold ${isCurrent ? "text-accent-primary" : "text-twilight-text"}`}
                            >
                                {MONTHS[month]}
                            </span>
                            <span className="grid grid-cols-7 gap-y-0.5" aria-hidden="true">
                                {cells.map((day, i) => {
                                    if (!day) return <span key={i} />;
                                    const dayStr = isoDay(year, month, day);
                                    const count = taskDateCounts.get(dayStr) ?? 0;
                                    const isToday = dayStr === todayStr;
                                    return (
                                        <span
                                            key={i}
                                            className={`flex aspect-square items-center justify-center rounded-full text-[10.5px] tabular-nums ${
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
                                    );
                                })}
                            </span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
