import * as chrono from "chrono-node";
import {
    addDaysLocal,
    daysBetweenLocal,
    endOfMonthLocal,
    weekdayLocal,
    type LocalDate,
    type WallTime,
    type NlpClock,
} from "../core/index.js";
import type { DateEntity, DateValue, ConfidenceTier, DateStyle } from "../core/index.js";
import { expandShortcuts } from "./shortcuts.js";

const HIGH_CONFIDENCE_PATTERNS = [
    /\btoday\b/i,
    /\btomorrow\b/i,
    /\byesterday\b/i,
    /\bnext\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month)\b/i,
    /\bthis\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|weekend)\b/i,
    /\bin\s+\d+\s+(day|days|week|weeks|month|months)\b/i,
    /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\s+\d{1,2}/i,
    /\b\d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i,
    /\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/,
    /\b\d{4}-\d{2}-\d{2}\b/,
    /\bat\s+\d{1,2}(:\d{2})?\s*(am|pm)?\b/i,
    /\b\d{1,2}(:\d{2})?\s*(am|pm)\b/i,
];

const FALSE_POSITIVE_GUARDS = [
    /\bmonthly\s+report\b/i,
    /\bfriday'?s?\s+notes?\b/i,
    /\bweekly\s+standup\b/i,
    /\bdaily\s+digest\b/i,
    /\bsummer\b/i,
    /\bspring\b/i,
    /\bfall\b/i,
    /\bwinter\b/i,
    /\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)'s\s+\w/i,
    /\w+'s\s+(night|day|morning|evening|dawn|dusk)\b/i,
    /\b(black|good|casual)\s+friday\b/i,
    /\bmay\s+day\b/i,
    /\bsunday\s+(best|school|league|roast|brunch)\b/i,
    /\bsaturday\s+(night|morning)\s+(live|fever)\b/i,
    /\b\w+day\s+(night|morning)\b/i,
    /\bmarch\s+(madness|of\s+the)\b/i,
    /\bmay\s+(flower|pole|queen)\b/i,
    /\bjune\s+bug\b/i,
    /\baugust\s+(rush|wilson|moon)\b/i,
    /\b(daily|weekly|monthly|yearly|annual)\s+\w+/i,
    /\b(morning|evening|afternoon|night)\s+(routine|walk|nap|jog|meditation|yoga|workout|ritual|commute|shift)\b/i,
    /\b(one|some|any|each|every)\s+day\b/i,
    /\bday\s+(off|shift|trip|care|dream|job)\b/i,
    /\byesterday'?s\s+\w+/i,
    /\bhappy\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i,
    /\btgif\b/i,
];

function isHighConfidenceDate(text: string): boolean {
    return HIGH_CONFIDENCE_PATTERNS.some((p) => p.test(text));
}

function guardRanges(input: string): Array<{ start: number; end: number }> {
    const ranges: Array<{ start: number; end: number }> = [];
    for (const p of FALSE_POSITIVE_GUARDS) {
        const m = p.exec(input);
        if (m) ranges.push({ start: m.index, end: m.index + m[0].length });
    }
    return ranges;
}

const WINDOW_RE =
    /\b(?:within\s+(?:the\s+)?(?:next\s+)?|in\s+the\s+next\s+)(\d+|one|two|three|four|five|six|seven)\s+days?\b/i;
const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatHumanLabel(day: LocalDate, time: WallTime | null, today: LocalDate): string {
    const diff = daysBetweenLocal(today, day);
    let label: string;
    if (diff === 0) label = "Today";
    else if (diff === 1) label = "Tomorrow";
    else label = `${DAYS[weekdayLocal(day)]}, ${MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}`;

    if (time) {
        const [hours, minutes] = time.split(":").map(Number);
        const h = hours % 12 || 12;
        const m = minutes > 0 ? `:${String(minutes).padStart(2, "0")}` : "";
        label += ` at ${h}${m} ${hours >= 12 ? "PM" : "AM"}`;
    }
    return label;
}

const pad = (n: number) => String(n).padStart(2, "0");

export interface DateParseOptions {
    clock: NlpClock;
    dateStyle?: DateStyle;
}

export interface DateParseResult {
    entities: DateEntity[];
    consumedRanges: Array<{ start: number; end: number }>;
}

export function parseDates(input: string, options: DateParseOptions): DateParseResult {
    const expanded = expandShortcuts(input);
    if (expanded.text === input) return capShortcuts(readDates(input, options), expanded, input);
    const read = readDates(expanded.text, options);
    const span = (r: { start: number; end: number }) => ({ start: expanded.start(r.start), end: expanded.end(r.end) });
    return capShortcuts(
        {
            entities: read.entities.map((e) => {
                const at = span(e);
                return { ...e, ...at, sourceText: input.slice(at.start, at.end) };
            }),
            consumedRanges: read.consumedRanges.map(span),
        },
        expanded,
        input,
    );
}

function capShortcuts(
    result: DateParseResult,
    expanded: ReturnType<typeof expandShortcuts>,
    input: string,
): DateParseResult {
    for (const e of result.entities)
        if (e.confidence === "high" && expanded.shortcut(e, input)) e.confidence = "medium";
    return result;
}

type Range = { start: number; end: number };
type Reading = ReturnType<typeof chrono.en.parse>[number];
type DateKind = "not_before" | "reminder" | "due_date" | "scheduled_start";

const overlaps = (a: Range, b: Range) => a.start < b.end && a.end > b.start;
const slug = (text: string) => text.toLowerCase().replace(/\s+/g, "_");
const dayOfDate = (date: Date): LocalDate =>
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
const wallTimeAt = (date: Date, shift = 0): WallTime =>
    `${pad(date.getUTCHours() + shift)}:${pad(date.getUTCMinutes())}`;
const readsTime = ({ start }: Reading) => start.isCertain("hour") || start.isCertain("minute");

function deadlinePhrase(
    match: RegExpExecArray,
    day: LocalDate,
    today: LocalDate,
    confidence: "low" | "medium",
): DateEntity {
    const humanLabel = formatHumanLabel(day, null, today);
    return {
        id: `due_date:${slug(match[0])}`,
        type: "due_date",
        sourceText: match[0],
        start: match.index,
        end: match.index + match[0].length,
        confidence,
        normalizedValue: { date: day, time: null, hasTime: false, humanLabel },
        explanation: `${confidence === "low" ? "Possible" : "Detected"} deadline: ${humanLabel}`,
    };
}

function windowDeadline(input: string, today: LocalDate): DateEntity | null {
    const match = WINDOW_RE.exec(input);
    if (!match) return null;
    const days = NUMBER_WORDS[match[1].toLowerCase()] ?? Number(match[1]);
    return deadlinePhrase(match, addDaysLocal(today, days), today, "low");
}

const MONTH_END_RE = /\b(?:(?:by|before)\s+)?(?:the\s+)?end\s+of\s+(this|next|the)\s+month\b/i;

function monthEndDeadline(match: RegExpExecArray, today: LocalDate): DateEntity | null {
    if (/^before\b/i.test(match[0])) return null;
    const base = /next/i.test(match[1]) ? addDaysLocal(endOfMonthLocal(today), 1) : today;
    return deadlinePhrase(match, endOfMonthLocal(base), today, "medium");
}

const isLeapYear = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

function nextLeapDay(today: LocalDate): Date {
    let year = Number(today.slice(0, 4));
    while (!isLeapYear(year) || `${year}-02-29` < today) year++;
    return new Date(Date.UTC(year, 1, 29, 12));
}

function leapDaysMissedIn(input: string, readings: Reading[], today: LocalDate): Reading[] {
    return [...input.matchAll(/\bfeb(?:ruary)?\.?\s+29(?:st|nd|rd|th)?\b/gi)]
        .filter(({ index, 0: text }) => {
            const span = { start: index, end: index + text.length };
            return !readings.some((r) => overlaps(span, { start: r.index, end: r.index + r.text.length }));
        })
        .map(
            ({ index, 0: text }) =>
                ({
                    text,
                    index,
                    start: { date: () => nextLeapDay(today), isCertain: () => false },
                    end: null,
                }) as unknown as Reading,
        );
}

function readingsOf(input: string, { clock, dateStyle = "mdy" }: DateParseOptions): Reading[] {
    const [y, mo, d] = clock.today.split("-").map(Number);
    const [h, mi] = clock.now.split(":").map(Number);
    const reference = { instant: new Date(Date.UTC(y, mo - 1, d, h, mi)), timezone: 0 };
    const parser = dateStyle === "dmy" ? chrono.en.GB : chrono.en;
    const readings = parser.parse(input, reference, { forwardDate: true });
    return [...readings, ...leapDaysMissedIn(input, readings, clock.today)].sort((a, b) => a.index - b.index);
}

function sourceOf({ text, index }: Reading): (Range & { sourceText: string }) | null {
    const filler = /^(?:the\s+)?day\s+(?=at\s+\d)/i.exec(text)?.[0].length ?? 0;
    const bareDay = /^(?:the\s+)?day$/i.test(text);
    if (bareDay || /^(?:in\s+the\s+)?(?:morning|afternoon|evening|night)$/i.test(text)) return null;
    return { sourceText: text.slice(filler), start: index + filler, end: index + text.length };
}

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

function dayRead(reading: Reading, sourceText: string, lead: string, clock: NlpClock): LocalDate {
    const parsed = reading.start.date();
    const weekday = /^(?:(?:on|this)\s+)?(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/i.exec(sourceText);
    if (!weekday || /\b(?:next|last|past)\b/i.test(lead.slice(-6) + sourceText)) return dayOfDate(parsed);
    const ahead = (WEEKDAYS.indexOf(weekday[1].toLowerCase()) - weekdayLocal(clock.today) + 7) % 7;
    const alreadyPassed = ahead === 0 && readsTime(reading) && wallTimeAt(parsed) <= clock.now;
    return addDaysLocal(clock.today, alreadyPassed ? 7 : ahead);
}

const CUES: Array<[DateKind, RegExp]> = [
    ["not_before", /\b(?:(?:hide|hidden|snooze)(?:\s+it)?\s+until|not\s+before)\s+$/i],
    ["reminder", /\b(?:remind(?:\s+me)?|reminder)(?:\s+(?:at|on|for))?\s+$/i],
    ["due_date", /\b(?:by|before|due(?:\s+(?:at|by|on))?)\s+$/i],
    ["scheduled_start", /\bon\s+$/i],
];

function cueIn(lead: string): { type: DateKind; length: number } {
    for (const [type, pattern] of CUES) {
        const cue = pattern.exec(lead);
        if (cue) return { type, length: cue[0].length };
    }
    return { type: "scheduled_start", length: 0 };
}

const lengthAfter = (input: string, at: number, pattern: RegExp) => pattern.exec(input.slice(at))?.[0].length ?? 0;

function claimedRange(input: string, span: Range, cue: ReturnType<typeof cueIn>, negated: Range | null): Range {
    const claimed = { start: span.start - cue.length, end: span.end };
    if (negated && /^[\s,;]*(?:but\s+)?$/i.test(input.slice(negated.end, span.start))) {
        claimed.start = Math.min(claimed.start, negated.start);
        claimed.end += lengthAfter(input, span.end, /^\s+instead\b/i);
    }
    if (cue.type === "reminder") claimed.end += lengthAfter(input, span.end, /^\s+to(?=\s)/i);
    return claimed;
}

const settlesMeridiem = (text: string) =>
    /\d\s*(?:a\.?m|p\.?m)\b|\b(?:tonight|morning|afternoon|evening|night|noon|midnight)\b|\b(?:minutes?|mins?|hours?|hrs?)\b/i.test(
        text,
    ) ||
    /(?:^|\D)(?:0\d|1[3-9]|2[0-3]):\d\d/.test(text) ||
    /\bat\s+(?:1[3-9]|2[0-3])\b/i.test(text);

function couldBeEitherHalf(type: DateKind, hour: number, words: string): boolean {
    if (type !== "scheduled_start" && type !== "reminder") return false;
    return hour >= 1 && hour <= 11 && !settlesMeridiem(words);
}

const HEDGE_RE = /\b(?:maybe|perhaps|possibly|probably|sometime|someday|might|whenever|around)\s+(?:\w+\s+){0,2}$/i;
const ANCHOR_RE = /\b(?:starting|starts?|beginning|from)\s+$/i;
const VAGUE_RE = /^(?:(?:this|next|the)\s+(?:week|month|year)|(?:in\s+)?a\s+(?:week|month))$/i;

const isUnsure = (lead: string, sourceText: string) =>
    HEDGE_RE.test(lead) || (!ANCHOR_RE.test(lead) && VAGUE_RE.test(sourceText.trim()));

function confidenceOf(type: DateKind, timed: boolean, sourceText: string): ConfidenceTier {
    if ((type === "due_date" && timed) || (type === "reminder" && !timed)) return "low";
    return isHighConfidenceDate(sourceText) ? "high" : "medium";
}

const EXPLAIN: Record<DateKind, string> = {
    due_date: "Detected deadline",
    not_before: "Hidden until",
    reminder: "Reminder",
    scheduled_start: "Detected date",
};

const HALVES = [
    { shift: 0, suffix: ":am" },
    { shift: 12, suffix: ":pm" },
];

const endOf = ({ end }: Reading): Date | null => (end?.isCertain("hour") ? end.date() : null);

function entitiesFrom(
    reading: Reading,
    source: Range & { sourceText: string },
    lead: string,
    type: DateKind,
    clock: NlpClock,
): DateEntity[] {
    const { sourceText, start, end } = source;
    const parsed = reading.start.date();
    const timed = readsTime(reading) && type !== "not_before";
    const isDayBefore = type === "due_date" && !timed && /\bbefore\s+$/i.test(lead);
    const day = addDaysLocal(dayRead(reading, sourceText, lead, clock), isDayBefore ? -1 : 0);
    const until = timed ? endOf(reading) : null;

    const ambiguous = timed && couldBeEitherHalf(type, parsed.getUTCHours(), `${lead.slice(-12)}${sourceText}`);
    const confidence = ambiguous || isUnsure(lead, sourceText) ? "low" : confidenceOf(type, timed, sourceText);

    return (ambiguous ? HALVES : [{ shift: 0, suffix: "" }]).map(({ shift, suffix }) => {
        const time = timed ? wallTimeAt(parsed, shift) : null;
        const value: DateValue = {
            date: day,
            time,
            hasTime: timed,
            humanLabel: formatHumanLabel(day, time, clock.today),
            ...(until && { endDate: dayOfDate(until), endTime: wallTimeAt(until, shift) }),
        };
        return {
            id: `${type}:${slug(sourceText)}${suffix}`,
            type,
            sourceText,
            start,
            end,
            confidence,
            normalizedValue: value,
            explanation: `${EXPLAIN[type]}: ${value.humanLabel}`,
        };
    });
}

function doubtCompetingDates(entities: DateEntity[]) {
    for (const type of ["due_date", "scheduled_start", "not_before", "reminder"]) {
        const clear = entities.filter((e) => e.type === type && e.confidence !== "low");
        if (clear.length > 1) for (const e of clear) e.confidence = "low";
    }
}

function readDates(input: string, options: DateParseOptions): DateParseResult {
    const { clock } = options;
    const monthEnd = MONTH_END_RE.exec(input);
    const phrases = [windowDeadline(input, clock.today), monthEnd && monthEndDeadline(monthEnd, clock.today)].filter(
        (entity) => entity !== null,
    );

    const entities: DateEntity[] = [...phrases];
    const consumedRanges: Range[] = phrases.map(({ start, end }) => ({ start, end }));
    const taken = [...guardRanges(input), ...consumedRanges];
    if (monthEnd) taken.push({ start: monthEnd.index, end: monthEnd.index + monthEnd[0].length });

    let negated: Range | null = null;
    for (const reading of readingsOf(input, options)) {
        const source = sourceOf(reading);
        if (!source || taken.some((range) => overlaps(source, range))) continue;

        const lead = input.slice(Math.max(0, source.start - 28), source.start);
        const not = /\bnot\s+(?:on\s+)?$/i.exec(lead);
        if (not) {
            negated = { start: source.start - not[0].length, end: source.end };
            continue;
        }

        const cue = cueIn(lead);
        const claimed = claimedRange(input, source, cue, negated);
        negated = null;
        for (const entity of entitiesFrom(reading, source, lead, cue.type, clock)) {
            entities.push(entity);
            consumedRanges.push({ ...claimed });
        }
    }

    doubtCompetingDates(entities);
    return { entities, consumedRanges };
}
