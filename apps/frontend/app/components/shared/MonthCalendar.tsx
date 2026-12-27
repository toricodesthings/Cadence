import { isoDay, isoMonthStart, type LocalDate } from "@cadence/domain/time";
import { useMemo } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { CalendarGrid } from "../calendar/CalendarGrid";
import { formatMonthName, formatMonthYear } from "../../lib/utils/date-format";
import { today } from "../../lib/utils/user-zone";

const NAV_BTN =
    "glass-none touch-target flex cursor-pointer items-center justify-center rounded-lg text-accent-primary transition-colors hover:bg-wash/[0.06] hover:text-twilight-text";
const NO_MARKS = new Set<number>();

export function MonthCalendar({
    viewDay,
    onViewDayChange,
    selectedDate,
    onSelectDate,
    marked = NO_MARKS,
    yearNav = false,
}: {
    viewDay: LocalDate;
    onViewDayChange: (day: LocalDate) => void;
    selectedDate: LocalDate | "";
    onSelectDate: (day: LocalDate) => void;
    marked?: Set<number>;
    yearNav?: boolean;
}) {
    const year = Number(viewDay.slice(0, 4));
    const month = Number(viewDay.slice(5, 7)) - 1;
    const go = (months: number) => {
        const index = year * 12 + month + months;
        onViewDayChange(isoMonthStart(Math.floor(index / 12), index % 12));
    };
    const yearOptions = useMemo(() => {
        const now = Number(today().slice(0, 4));
        const start = Math.min(year, now) - 100;
        return Array.from({ length: Math.max(year, now) + 20 - start + 1 }, (_, i) => start + i);
    }, [year]);

    return (
        <div>
            <div className="flex items-center justify-between gap-2 px-3 pb-1 pt-3">
                {yearNav ? (
                    <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-[12px] font-semibold text-twilight-text">
                            {formatMonthName(viewDay)}
                        </span>
                        <select
                            aria-label="Year"
                            value={year}
                            onChange={(e) => onViewDayChange(isoMonthStart(Number(e.target.value), month))}
                            className="min-h-8 cursor-pointer rounded-lg border border-wash/[0.08] bg-wash/[0.04] px-2 text-[12px] font-semibold text-twilight-text transition-colors hover:bg-wash/[0.06]"
                        >
                            {yearOptions.map((y) => (
                                <option key={y} value={y}>
                                    {y}
                                </option>
                            ))}
                        </select>
                    </span>
                ) : (
                    <span className="text-[12px] font-semibold text-twilight-text">{formatMonthYear(viewDay)}</span>
                )}
                <div className="flex shrink-0 items-center">
                    <button type="button" onClick={() => go(-1)} aria-label="Previous month" className={NAV_BTN}>
                        <ChevronLeft size={15} aria-hidden="true" />
                    </button>
                    <button type="button" onClick={() => go(1)} aria-label="Next month" className={NAV_BTN}>
                        <ChevronRight size={15} aria-hidden="true" />
                    </button>
                </div>
            </div>
            <div className="px-3 pb-3">
                <CalendarGrid
                    year={year}
                    month={month}
                    selectedDate={selectedDate}
                    datesWithTasks={new Set([...marked].map((day) => isoDay(year, month, day)))}
                    onSelectDate={onSelectDate}
                    variant="compact"
                />
            </div>
        </div>
    );
}
