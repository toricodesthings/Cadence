import { Fragment, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Flag, Inbox, Plus } from "lucide-react";
import type { Task } from "@cadence/contracts/task";
import type { HolidayRecord } from "@cadence/contracts/proxy";
import type { PersonalEvent, SharedEvent } from "@cadence/contracts/personal-event";
import { SharedEventMark } from "../../sharing/SharedEventMark";
import { atLocal, type Instant, type LocalDate } from "@cadence/domain/time";
import { formatTime } from "../../../lib/utils/date-format";
import { getUserZone, useToday } from "../../../lib/utils/user-zone";
import {
    formatDuration,
    freeGaps,
    itemEnd,
    itemStart,
    scheduleKind,
    splitDay,
    type FreeGap,
} from "../../../lib/utils/calendar/schedule-day";
import { useMinuteClock } from "../../../hooks/ui/use-realtime-clock";
import { useLaterToday } from "../../../hooks/tasks/use-find-time";
import { Reveal } from "../../shared/Reveal";
import { ScheduleRow, type ScheduleRowHandlers } from "./ScheduleRow";

let lastDayScrollTop = 0;

export interface DayAgendaProps extends ScheduleRowHandlers {
    dateIso: LocalDate;
    tasks: Task[];
    holidays?: HolidayRecord[];
    isBirthday?: boolean;
    personalEvents?: (PersonalEvent | SharedEvent)[];
    routineEmoji: (task: Task) => string | null;
    hasReady?: boolean;
    onOpenReady?: () => void;
    onAddAt: (start: Instant, minutes: number) => void;
    dragActive?: boolean;
    reducedMotion?: boolean;
}

const SECTION_LABEL = "px-2 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-twilight-text-muted";

const QUARTER_MS = 15 * 60_000;

function nextQuarter(date: Date): Instant {
    return new Date(Math.ceil(date.getTime() / QUARTER_MS) * QUARTER_MS).toISOString();
}

type FoldProps = {
    label: string;
    open: boolean;
    setOpen: React.Dispatch<React.SetStateAction<boolean>>;
    children: React.ReactNode;
};

function Fold({ label, open, setOpen, children }: FoldProps) {
    return (
        <>
            <button
                type="button"
                onClick={() => setOpen((value) => !value)}
                aria-expanded={open}
                className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-2xl px-3 text-[13px] text-twilight-text-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50"
            >
                <ChevronDown
                    size={14}
                    aria-hidden="true"
                    className={`transition-transform ${open ? "rotate-180" : ""}`}
                />
                {label}
            </button>
            <Reveal open={open}>{children}</Reveal>
        </>
    );
}

function GapRow({ gap, onAddAt }: { gap: FreeGap; onAddAt: DayAgendaProps["onAddAt"] }) {
    return (
        <button
            type="button"
            onClick={() => onAddAt(nextQuarter(gap.start), Math.min(60, gap.minutes))}
            className="group flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-2xl px-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50"
            aria-label={`Free until ${formatTime(gap.end.toISOString())}, ${formatDuration(gap.minutes)}. Add something here`}
        >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center" aria-hidden="true">
                <span className="h-6 w-px border-l border-dashed border-twilight-text-muted/60" />
            </span>
            <span className="min-w-0 flex-1 text-[13px] text-twilight-text-soft">
                Free until {formatTime(gap.end.toISOString())}
                <span className="text-twilight-text-muted"> · {formatDuration(gap.minutes)}</span>
            </span>
            <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-twilight-text-soft transition-colors group-hover:bg-wash/[0.06] group-hover:text-accent-primary"
                aria-hidden="true"
            >
                <Plus size={16} />
            </span>
        </button>
    );
}

type NowLineProps = { now: Date; current: Task | null; next: Task | null; gapAfterNow: boolean };

function nowCaption({ now, current, next, gapAfterNow }: NowLineProps) {
    if (current) return `${current.title} until ${formatTime(itemEnd(current).toISOString())}`;
    if (!next) return "Nothing else timed";
    if (gapAfterNow) return `Next: ${next.title}`;
    return `Next: ${next.title} in ${formatDuration(Math.max(1, Math.floor((itemStart(next).getTime() - now.getTime()) / 60_000)))}`;
}

function NowLine(props: NowLineProps) {
    const time = formatTime(props.now.toISOString());
    return (
        <div className="flex items-center gap-2 px-2 py-2" role="note" aria-label={`Now, ${time}`}>
            <span className="flex w-11 shrink-0 justify-center" aria-hidden="true">
                <span className="h-2.5 w-2.5 rounded-full bg-accent-primary shadow-[0_0_10px_color-mix(in_srgb,var(--accent-primary)_55%,transparent)]" />
            </span>
            <span className="text-[12px] font-semibold tabular-nums text-accent-primary">{time}</span>
            <span className="h-px flex-1 bg-accent-primary/40" aria-hidden="true" />
            <span className="max-w-[55%] truncate text-[12px] text-accent-primary/90">{nowCaption(props)}</span>
        </div>
    );
}

type DayMarkerPillsProps = {
    holidays: HolidayRecord[];
    isBirthday: boolean;
    personalEvents: (PersonalEvent | SharedEvent)[];
};

function DayMarkerPills({ holidays, isBirthday, personalEvents }: DayMarkerPillsProps) {
    return (
        <div className="flex flex-wrap gap-1.5 px-1 pt-3">
            {holidays.map((holiday) => (
                <span
                    key={holiday.name}
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-solstice/20 bg-solstice/12 px-3 text-xs font-medium text-solstice"
                >
                    <Flag size={12} strokeWidth={2.2} aria-hidden="true" />
                    {holiday.name}
                </span>
            ))}
            {isBirthday ? (
                <span className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-violet/20 bg-violet/12 px-3 text-xs font-medium text-violet">
                    <span aria-hidden="true">🎂</span> Your birthday
                </span>
            ) : null}
            {personalEvents.map((event) => (
                <span
                    key={event.id}
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-accent-nav-schedule/20 bg-accent-nav-schedule/12 px-3 text-xs font-medium text-accent-nav-schedule"
                >
                    <span aria-hidden="true">{event.emoji ?? "✦"}</span> {event.label}
                    {"access" in event ? <SharedEventMark event={event} /> : null}
                </span>
            ))}
        </div>
    );
}

type EmptyDayProps = { dateIso: LocalDate; isToday: boolean; now: Date; onAddAt: DayAgendaProps["onAddAt"] };

function EmptyDay({ dateIso, isToday, now, onAddAt }: EmptyDayProps) {
    const addAtNine = () => {
        const nineAm = atLocal(dateIso, "09:00", getUserZone());
        onAddAt(isToday ? nextQuarter(new Date(Math.max(now.getTime(), new Date(nineAm).getTime()))) : nineAm, 60);
    };
    return (
        <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
            <p className="font-display text-lg font-semibold text-twilight-text">Nothing planned</p>
            <p className="text-sm text-twilight-text-soft">The day is open.</p>
            <button
                type="button"
                onClick={addAtNine}
                className="mt-1 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-twilight-border/40 px-4 text-sm font-medium text-twilight-text-soft transition-colors hover:bg-wash/[0.05] hover:text-twilight-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50"
            >
                <Plus size={15} aria-hidden="true" />
                Add something
            </button>
        </div>
    );
}

function ReadyPrompt({
    hasReady = false,
    upcomingDay,
    onOpenReady,
}: {
    hasReady?: boolean;
    upcomingDay: boolean;
    onOpenReady?: () => void;
}) {
    if (!(hasReady && upcomingDay && onOpenReady)) return null;
    return (
        <button
            type="button"
            onClick={onOpenReady}
            className="mx-1 mt-3 flex min-h-11 w-[calc(100%-0.5rem)] cursor-pointer items-center gap-2.5 rounded-2xl border border-dashed border-accent-primary/30 px-3 text-left text-[13px] text-twilight-text-soft transition-colors hover:bg-accent-primary/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50"
        >
            <Inbox size={15} className="shrink-0 text-accent-primary" aria-hidden="true" />
            <span className="flex-1">Things are ready to place</span>
            <span className="text-accent-primary">Place here</span>
        </button>
    );
}

type RenderRow = (task: Task, past?: boolean) => React.ReactNode;
type SetOpen = React.Dispatch<React.SetStateAction<boolean>>;

function AnyTimeSection({
    allDay,
    row,
    open,
    setOpen,
}: {
    allDay: Task[];
    row: RenderRow;
    open: boolean;
    setOpen: SetOpen;
}) {
    if (allDay.length === 0) return null;
    const allDayOpen = allDay.filter((task) => !(task.isHabit && task.state === "COMPLETE"));
    const allDayDone = allDay.filter((task) => task.isHabit && task.state === "COMPLETE");
    return (
        <section aria-label="Any time">
            <h3 className={SECTION_LABEL}>Any time</h3>
            {allDayOpen.map((task) => row(task))}
            {allDayDone.length > 0 ? (
                <Fold label={`${allDayDone.length} done`} open={open} setOpen={setOpen}>
                    {allDayDone.map((task) => row(task))}
                </Fold>
            ) : null}
        </section>
    );
}

const hasTimeline = (earlier: Task[], upcoming: Task[], isToday: boolean) =>
    earlier.length > 0 || upcoming.length > 0 || isToday;

type TimelineSectionProps = {
    now: Date;
    isToday: boolean;
    earlier: Task[];
    upcoming: Task[];
    gapsAfter: Map<string, FreeGap>;
    current: Task | null;
    next: Task | null;
    headed: boolean;
    showEarlier: boolean;
    setShowEarlier: SetOpen;
    row: RenderRow;
    onAddAt: DayAgendaProps["onAddAt"];
};

function Timeline({
    now,
    isToday,
    earlier,
    upcoming,
    gapsAfter,
    current,
    next,
    headed,
    showEarlier,
    setShowEarlier,
    row,
    onAddAt,
}: TimelineSectionProps) {
    if (!hasTimeline(earlier, upcoming, isToday)) return null;
    const nowIndex = isToday ? upcoming.findIndex((task) => itemStart(task) > now) : -2;
    const gapRow = (gap: FreeGap) => <GapRow key={`gap-${gap.afterId}`} gap={gap} onAddAt={onAddAt} />;
    const nowLine = <NowLine key="now" now={now} current={current} next={next} gapAfterNow={gapsAfter.has("now")} />;
    const nowGap = isToday ? gapsAfter.get("now") : undefined;

    return (
        <section aria-label="Timeline">
            {headed ? <h3 className={SECTION_LABEL}>Timeline</h3> : null}
            {earlier.length > 0 ? (
                <Fold label="Earlier today" open={showEarlier} setOpen={setShowEarlier}>
                    {earlier.map((task) => row(task, true))}
                </Fold>
            ) : null}
            {isToday && (nowIndex === 0 || upcoming.length === 0) ? nowLine : null}
            {nowGap ? gapRow(nowGap) : null}
            {upcoming.map((task, index) => (
                <Fragment key={task.id}>
                    {isToday && index === nowIndex && index > 0 ? nowLine : null}
                    {row(task)}
                    {gapsAfter.get(task.id) ? gapRow(gapsAfter.get(task.id)!) : null}
                    {isToday && nowIndex === -1 && index === upcoming.length - 1 ? nowLine : null}
                </Fragment>
            ))}
        </section>
    );
}

export function DayAgenda({
    dateIso,
    tasks,
    holidays = [],
    isBirthday = false,
    personalEvents = [],
    routineEmoji,
    hasReady,
    onOpenReady,
    onAddAt,
    dragActive,
    reducedMotion,
    ...handlers
}: DayAgendaProps) {
    const now = useMinuteClock();
    const todayIso = useToday();
    const isToday = dateIso === todayIso;
    const [showEarlier, setShowEarlier] = useState(false);
    const [showDoneRoutines, setShowDoneRoutines] = useState(false);
    const scrollRef = useRef<HTMLDivElement | null>(null);

    useLayoutEffect(() => {
        const node = scrollRef.current;
        if (node) node.scrollTop = Math.min(lastDayScrollTop, Math.max(0, node.scrollHeight - node.clientHeight));
    }, [dateIso]);

    const handleScroll = useCallback((event: React.UIEvent<HTMLDivElement>) => {
        lastDayScrollTop = event.currentTarget.scrollTop;
    }, []);

    const { allDay, earlier, upcoming, gapsAfter, current, next } = useMemo(() => {
        const { allDay, timed } = splitDay(tasks);
        const earlier = isToday ? timed.filter((task) => itemEnd(task) <= now) : [];
        const upcoming = isToday ? timed.filter((task) => itemEnd(task) > now) : timed;
        const gapsAfter = new Map<string, FreeGap>();
        for (const gap of freeGaps(upcoming, isToday ? now : null)) gapsAfter.set(gap.afterId, gap);
        return {
            allDay,
            earlier,
            upcoming,
            gapsAfter,
            current: isToday
                ? (upcoming.find((task) => scheduleKind(task) !== "routine" && itemStart(task) <= now) ?? null)
                : null,
            next: isToday ? (upcoming.find((task) => itemStart(task) > now) ?? null) : null,
        };
    }, [isToday, now, tasks]);

    const hasMarkers = holidays.length > 0 || isBirthday || personalEvents.length > 0;
    const isEmpty = tasks.length === 0;

    const laterOf = useLaterToday(dateIso, tasks, isToday);
    const row = (task: Task, past?: boolean) => (
        <ScheduleRow
            key={task.id}
            task={task}
            routineEmoji={routineEmoji(task)}
            past={past}
            laterToday={laterOf(task)}
            dragActive={dragActive}
            reducedMotion={reducedMotion}
            {...handlers}
        />
    );

    return (
        <div
            ref={scrollRef}
            onScroll={handleScroll}
            className="touch-scroll-y h-full min-h-0 px-3 pb-(--orb-clearance)"
        >
            {hasMarkers ? (
                <DayMarkerPills holidays={holidays} isBirthday={isBirthday} personalEvents={personalEvents} />
            ) : null}

            <ReadyPrompt hasReady={hasReady} upcomingDay={dateIso >= todayIso} onOpenReady={onOpenReady} />

            {isEmpty ? <EmptyDay dateIso={dateIso} isToday={isToday} now={now} onAddAt={onAddAt} /> : null}

            <AnyTimeSection allDay={allDay} row={row} open={showDoneRoutines} setOpen={setShowDoneRoutines} />

            {isEmpty ? null : (
                <Timeline
                    now={now}
                    isToday={isToday}
                    earlier={earlier}
                    upcoming={upcoming}
                    gapsAfter={gapsAfter}
                    current={current}
                    next={next}
                    headed={allDay.length > 0 || hasMarkers}
                    showEarlier={showEarlier}
                    setShowEarlier={setShowEarlier}
                    row={row}
                    onAddAt={onAddAt}
                />
            )}
        </div>
    );
}
