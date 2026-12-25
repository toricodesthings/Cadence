import { formatWallTime } from "../date-format";
import { atLocal, minutesToWallTime, type Instant, type LocalDate } from "@cadence/domain/time";

export { minutesToWallTime };
import { getUserZone } from "../user-zone";

export const CALENDAR_SLOT_MINUTES = 15;
export const CALENDAR_SLOT_COUNT = (24 * 60) / CALENDAR_SLOT_MINUTES;

export interface CalendarDropPreview {
    kind: "timed" | "allday";
    dateStr: LocalDate;
    startMinutes?: number;
    endMinutes?: number;
    label?: string;
}

export function buildCalendarTimedDropId(dateStr: LocalDate, minutes: number) {
    return `slot-${dateStr}__${minutes}`;
}

export function buildCalendarAllDayDropId(dateStr: LocalDate) {
    return `allday-${dateStr}`;
}

export const CALENDAR_COLUMN_DROP_PREFIX = "column-";

export function buildCalendarColumnDropId(dateStr: LocalDate) {
    return `${CALENDAR_COLUMN_DROP_PREFIX}${dateStr}`;
}

export function parseCalendarTimedDropId(dropId: string) {
    const match = /^slot-(\d{4}-\d{2}-\d{2})__(\d{1,4})$/.exec(dropId);
    if (!match) return null;

    const [, dateStr, rawMinutes] = match;
    const minutes = Number(rawMinutes);

    if (!Number.isFinite(minutes) || minutes < 0 || minutes >= 24 * 60) {
        return null;
    }

    return { dateStr, minutes };
}

export function getDateFromTimedDropId(dropId: string): { iso: Instant; date: LocalDate; minutes: number } {
    const parsed = parseCalendarTimedDropId(dropId);
    if (!parsed) {
        throw new Error(`Invalid calendar timed drop id: ${dropId}`);
    }

    return {
        iso: atLocal(parsed.dateStr, minutesToWallTime(parsed.minutes), getUserZone()),
        date: parsed.dateStr,
        minutes: parsed.minutes,
    };
}

export function getDropMinutesLabel(minutes: number) {
    return formatWallTime(minutesToWallTime(minutes));
}
