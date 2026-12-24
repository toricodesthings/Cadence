import { getDaysInMonth, getFirstDayOfWeek, isoDay } from "@cadence/domain/time";
import { useMemo } from "react";
import type { LocalDate } from "@cadence/domain/time";
import { getDateFormatConfig, weekdayLabels } from "../../lib/utils/date-format";
import { useToday } from "../../lib/utils/user-zone";
import { CalendarDayCell } from "./CalendarDayCell";
import type { CalendarEventInfo } from "./CalendarEventPopover";
import type { Task } from "@cadence/contracts/task";

interface CalendarGridProps {
    weekStartsOn?: 0 | 1 | 6;
    year: number;
    month: number;
    selectedDate: LocalDate | "";
    datesWithTasks: Set<LocalDate>;
    holidayDays?: Set<LocalDate>;
    birthdayDate?: LocalDate | null;
    personalEventDays?: Set<LocalDate>;
    personalEventCountsByDay?: Record<LocalDate, number>;
    onSelectDate: (day: LocalDate) => void;
    variant?: "compact" | "full";
    tasksByDay?: Record<LocalDate, Task[]>;
    onSelectTask?: (taskId: string) => void;
    onContextAdd?: (info: CalendarEventInfo) => void;
}

function dayCellData(
    day: LocalDate | null,
    {
        today,
        selectedDate,
        datesWithTasks,
        holidayDays,
        birthdayDate,
        personalEventDays,
        personalEventCountsByDay,
        tasksByDay,
    }: Pick<
        CalendarGridProps,
        | "selectedDate"
        | "datesWithTasks"
        | "holidayDays"
        | "birthdayDate"
        | "personalEventDays"
        | "personalEventCountsByDay"
        | "tasksByDay"
    > & { today: LocalDate },
) {
    if (day === null) {
        return {
            isPast: false,
            isSelected: false,
            hasTask: false,
            hasHoliday: false,
            hasBirthday: false,
            hasPersonalEvent: false,
            personalEventCount: 0,
            tasks: [],
        };
    }
    return {
        isPast: day < today,
        isSelected: day === selectedDate,
        hasTask: datesWithTasks.has(day),
        hasHoliday: holidayDays?.has(day) ?? false,
        hasBirthday: day === birthdayDate,
        hasPersonalEvent: personalEventDays?.has(day) ?? false,
        personalEventCount: personalEventCountsByDay?.[day] ?? 0,
        tasks: tasksByDay?.[day] ?? [],
    };
}

export function CalendarGrid({
    year,
    month,
    selectedDate,
    datesWithTasks,
    holidayDays,
    birthdayDate,
    personalEventDays,
    personalEventCountsByDay,
    onSelectDate,
    variant = "compact",
    tasksByDay,
    onSelectTask,
    onContextAdd,
    weekStartsOn = getDateFormatConfig().weekStartsOn,
}: CalendarGridProps) {
    const today = useToday();

    const cells = useMemo(() => {
        const total = getDaysInMonth(year, month);
        const first = getFirstDayOfWeek(year, month, weekStartsOn);
        const arr: (LocalDate | null)[] = [];
        for (let i = 0; i < first; i++) arr.push(null);
        for (let d = 1; d <= total; d++) arr.push(isoDay(year, month, d));
        if (variant === "compact") {
            while (arr.length < 42) arr.push(null);
        }
        return arr;
    }, [month, variant, weekStartsOn, year]);

    const isCompact = variant === "compact";
    const dayLabels = weekdayLabels(isCompact ? 2 : 3, weekStartsOn);

    return (
        <div className={isCompact ? "" : "h-full flex flex-col"}>
            <div className="grid grid-cols-7 mb-1 shrink-0">
                {dayLabels.map((d) => (
                    <div
                        key={d}
                        className={`text-center uppercase py-1.5
                            ${
                                isCompact
                                    ? "text-[10px] text-twilight-text-soft tracking-widest font-semibold"
                                    : "pb-4 text-[12px] font-semibold text-twilight-text-soft tracking-[0.18em]"
                            }`}
                    >
                        {d}
                    </div>
                ))}
            </div>

            <div className={`grid grid-cols-7 ${isCompact ? "grid-rows-6 gap-0.5" : "gap-1.5 flex-1 auto-rows-[1fr]"}`}>
                {cells.map((day, i) => (
                    <CalendarDayCell
                        key={day ?? `blank-${i}`}
                        day={day}
                        isToday={day === today}
                        {...dayCellData(day, {
                            today,
                            selectedDate,
                            datesWithTasks,
                            holidayDays,
                            birthdayDate,
                            personalEventDays,
                            personalEventCountsByDay,
                            tasksByDay,
                        })}
                        onSelect={onSelectDate}
                        variant={variant}
                        onSelectTask={onSelectTask}
                        onContextAdd={onContextAdd}
                    />
                ))}
            </div>
        </div>
    );
}
