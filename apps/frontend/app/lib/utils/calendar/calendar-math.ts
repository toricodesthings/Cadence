import {
    addMonthsToDay,
    addYearsToDay,
    dayOfMonth,
    daysIn,
    formatInZone,
    parseYMD,
    type LocalDate,
} from "@cadence/domain/time";

export { addMonthsToDay, addYearsToDay, dayOfMonth, daysIn, parseYMD };

export const weekdayName = (day: LocalDate, width: "long" | "short" | "narrow" = "long"): string =>
    formatInZone(day, "UTC", { weekday: width });

export const dayHeading = (day: LocalDate): string =>
    `${weekdayName(day)} ${dayOfMonth(day)} ${formatInZone(day, "UTC", { month: "long" })}`;

export const dayShortHeading = (day: LocalDate): string => `${weekdayName(day, "short")} ${dayOfMonth(day)}`;
