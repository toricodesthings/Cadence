import { DeleteSharedRoutineConfirm } from "./DeleteSharedRoutineConfirm";
import {
    useEffect,
    useMemo,
    useState,
    type CSSProperties,
    type Dispatch,
    type ReactNode,
    type SetStateAction,
} from "react";
import * as Popover from "../primitives/Popover";
import { Tip } from "../primitives/Tooltip";
import { weekdayName } from "../../lib/utils/calendar/calendar-math";
import { addDays, weekdayOf, type LocalDate, isoMonthStart } from "@cadence/domain/time";
import {
    Archive,
    ArchiveRestore,
    ArrowUpRight,
    Bell,
    CalendarDays,
    CalendarRange,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    Clock,
    FolderOpen,
    ListChecks,
    LogOut,
    Repeat2,
    Palette,
    Pause,
    Play,
    SlidersHorizontal,
    StickyNote,
    Tag,
    Target,
    Trash2,
} from "lucide-react";
import type { Habit, HabitLog } from "@cadence/contracts/habit";
import { planningOn, resolveMode } from "@cadence/contracts/memory";
import { useUpdateHabit } from "../../hooks/habits/use-update-habit";
import { useRoutineActions } from "../../hooks/habits/use-routine-actions";
import { useHabitsRange } from "../../hooks/habits/use-habits";
import { useLeaveRoutine } from "../../hooks/sharing/use-share-routine";
import { useOwnProjects } from "../../hooks/projects/use-own-projects";
import { useSettings } from "../../hooks/core/use-settings";
import { DetailPanelLayout } from "../shared/DetailPanelLayout";
import { DetailTitle } from "../shared/DetailTitle";
import {
    CARD,
    PANEL_TRIGGER,
    PanelHeader,
    PanelTrigger,
    DetailGroup,
    FieldBlock,
    FieldRow,
    ValueSelect,
    RowFace,
} from "../shared/DetailPanelSections";
import { Swatches } from "../shared/Swatches";
import { AppPane } from "../shared/AppPane";
import { DatePicker } from "../shared/DatePicker";
import { TagField } from "../tasks/TagField";
import { CadencePicker } from "./CadencePicker";
import { DayTimes } from "./DayTimes";
import { RoutineDayCell } from "./RoutineDayCell";
import { RoutineMonthGrid } from "./RoutineMonthGrid";
import { RoutineStepChecklist, RoutineStepsEditor } from "./RoutineSteps";
import { listTimes, nextTime, RoutineTimeChecklist, RoutineTimes } from "./RoutineTimes";
import { logsByDay } from "./RoutineWeekRow";
import { Button } from "../primitives/Button";
import { Switch } from "../primitives/Switch";
import { TimePicker } from "../primitives/TimePicker";
import { EmojiMarkButton } from "../shared/EmojiMarkButton";
import {
    formatMonthYear,
    formatShortDate,
    formatTime,
    fromTimeValue,
    getMonthDateRange,
    getWeekDays,
    weekdayLabels,
    WEEK_START_INDEX,
} from "../../lib/utils/date-format";
import { today as todayDay, useToday } from "../../lib/utils/user-zone";
import { ROUTINE_DEFAULT_ACCENT, ROUTINE_SWATCHES, routineTone } from "../../lib/utils/habits";
import { RepeatKindPicker } from "../shared/RepeatKindPicker";
import { RoutineMark } from "./RoutineMark";
import { scheduleLabel } from "./schedule-label";
import { Reveal } from "../shared/Reveal";
import { useConvertRepeat } from "../../hooks/habits/use-convert-repeat";
import { RoutineTookRow } from "../tasks/TookRow";
import { useDurationGuesser } from "../../hooks/ai/use-duration-guess";
import { formatMinutes } from "@cadence/domain/duration-chips";

const FIELD =
    "w-full min-w-0 rounded-xl border border-twilight-border/35 bg-wash/[0.03] px-3 py-2.5 text-sm text-twilight-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50";
const PAUSES = [
    ["3 days", 3],
    ["1 week", 7],
    ["2 weeks", 14],
] as const;
const FIELD_CAPTION = "flex items-center gap-2 text-[13px] text-twilight-text-muted";
const VALUE_TIME =
    "border-transparent! bg-transparent! px-0! transition-colors hover:bg-wash/[0.06]! focus-within:bg-wash/[0.06]! [&_input]:w-[5.5rem] [&_input]:text-right [&_input]:text-[13px] [&_input]:text-twilight-text-soft";
const MENU_ITEM =
    "flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 text-left text-[13px] text-twilight-text-soft transition-colors hover:bg-wash/[0.06] hover:text-twilight-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50";

function PauseMenu({ onPause }: { onPause: (until: LocalDate) => void }) {
    const [open, setOpen] = useState(false);
    const pause = (until: LocalDate) => {
        onPause(until);
        setOpen(false);
    };
    return (
        <Popover.Root open={open} onOpenChange={setOpen}>
            <Popover.Trigger asChild>
                <Button variant="ghost" size="none" type="button" className={`${PANEL_TRIGGER} font-normal`}>
                    <RowFace icon={Pause} title="Pause" hint="Skip for a while, no catch-up." />
                    <ChevronDown size={16} className="shrink-0 text-twilight-text-muted" aria-hidden="true" />
                </Button>
            </Popover.Trigger>
            <Popover.Content align="end" side="top" className="w-60 p-1.5" aria-label="Pause for">
                {PAUSES.map(([label, days]) => (
                    <button
                        key={days}
                        type="button"
                        className={MENU_ITEM}
                        onClick={() => pause(addDays(todayDay(), days - 1))}
                    >
                        {label}
                    </button>
                ))}
                <DatePicker
                    value={null}
                    label="Pause until"
                    onChange={(date) => {
                        if (date) pause(date);
                    }}
                >
                    <button type="button" className={MENU_ITEM}>
                        Until a date…
                    </button>
                </DatePicker>
                <p className="border-t border-twilight-border/30 px-2.5 pb-1 pt-2 text-xs text-twilight-text-muted">
                    A pause starts today. Days you already logged stay.
                </p>
            </Popover.Content>
        </Popover.Root>
    );
}

function shiftMonth(day: LocalDate, delta: number): LocalDate {
    const index = Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1 + delta;
    return isoMonthStart(Math.floor(index / 12), index % 12);
}

function useRoutineInRange(habit: Habit, range: { start: string; end: string }, enabled = true) {
    const { data } = useHabitsRange({ ...range, archived: habit.archived, enabled });
    return data?.find((entry) => entry.id === habit.id);
}

function PanelActionRow({
    icon,
    title,
    hint,
    onClick,
}: {
    icon: React.ElementType;
    title: string;
    hint: string;
    onClick: () => void;
}) {
    return (
        <Button variant="ghost" size="none" type="button" onClick={onClick} className={`${PANEL_TRIGGER} font-normal`}>
            <RowFace icon={icon} title={title} hint={hint} />
        </Button>
    );
}

function DangerActionRow({
    icon: Icon,
    title,
    hint,
    ariaLabel,
    onClick,
}: {
    icon: React.ElementType;
    title: string;
    hint: string;
    ariaLabel: string;
    onClick: () => void;
}) {
    return (
        <Button
            variant="ghost"
            size="none"
            type="button"
            aria-label={ariaLabel}
            onClick={onClick}
            className={`${PANEL_TRIGGER} shrink-0 font-normal text-feedback-error`}
        >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-feedback-error/10">
                <Icon size={16} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{title}</span>
                <span className="block text-xs text-twilight-text-muted">{hint}</span>
            </span>
        </Button>
    );
}

function LeaveRoutineButton({ habit, onClose }: { habit: Habit; onClose: () => void }) {
    const leave = useLeaveRoutine();
    return (
        <DangerActionRow
            icon={LogOut}
            title="Remove from my routines"
            hint="Leave this shared routine."
            ariaLabel="Remove from my routines"
            onClick={() => {
                leave.mutate({ habitId: habit.id, title: habit.title });
                onClose();
            }}
        />
    );
}

type Section = "app" | "notes" | "steps" | "details" | "history" | null;
type Actions = ReturnType<typeof useRoutineActions>;
type Update = (patch: Omit<Parameters<ReturnType<typeof useUpdateHabit>["mutate"]>[0], "id">) => void;
type SectionProps = { habit: Habit; section: Section; setSection: (section: Section) => void; update: Update };

function initialSection(habit: Habit): Section {
    return habit.notes?.trim() || habit.description?.trim() ? "notes" : null;
}

function setTimesOf(habit: Habit) {
    return habit.times?.length ? habit.times : null;
}

function weekStartIndexOf(settings: ReturnType<typeof useSettings>["data"]) {
    return WEEK_START_INDEX[settings?.dateTime?.weekStart ?? "Sunday"];
}

function useRoutinePrefs() {
    const { data: settings } = useSettings();
    return {
        showStreaks: settings?.tasks?.showStreaks !== false,
        bloom: !settings?.tasks?.intelligence?.lowStimulationMode,
        weekStartsOn: weekStartIndexOf(settings),
        full: planningOn({ mode: resolveMode(settings?.assistant?.memoryMode) }),
    };
}

function useTypicalDuration(habit: Habit, full: boolean) {
    const guessOf = useDurationGuesser();
    const guess = full ? guessOf({ id: habit.id, title: habit.title, projectId: habit.projectId ?? null }) : null;
    return guess?.state === "supported" ? guess : null;
}

function statusOf(habit: Habit, isPaused: boolean) {
    if (habit.archived) return "Archived";
    return isPaused ? `Paused until ${formatShortDate(habit.pausedUntil!)}` : "Active";
}

function summaryOf(habit: Habit, times: string[] | null, today: LocalDate) {
    if (times) return `${habit.recurrenceRule === "FREQ=DAILY" ? "Every day" : "Repeats"} at ${listTimes(times)}`;
    return `${scheduleLabel(habit, today)}${habit.targetTime ? "" : ", any time"}`;
}

function statusLineOf(habit: Habit, isPaused: boolean, showStreaks: boolean) {
    if (habit.archived || isPaused) return statusOf(habit, isPaused);
    return showStreaks && habit.currentStreak > 0
        ? `${habit.currentStreak} in a row`
        : `${habit.totalCompletions} check-ins`;
}

function openInRoutinesButton(onOpenInRoutines: (() => void) | undefined) {
    if (!onOpenInRoutines) return null;
    return (
        <Tip label="Open in Routines" side="bottom">
            <Button
                variant="ghost"
                size="icon"
                type="button"
                aria-label="Open in Routines"
                onClick={onOpenInRoutines}
                className="btn-icon shrink-0 cursor-pointer text-twilight-text-muted hover:bg-wash/[0.06] hover:text-twilight-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50"
            >
                <ArrowUpRight size={16} aria-hidden="true" />
            </Button>
        </Tip>
    );
}

function weekStrip({
    habit,
    week,
    weekLogs,
    today,
    bloom,
}: {
    habit: Habit;
    week: LocalDate[];
    weekLogs: ReturnType<typeof logsByDay>;
    today: LocalDate;
    bloom: boolean;
}) {
    return (
        <div role="group" aria-label="This week" className="grid grid-cols-7 gap-1">
            {week.map((iso) => {
                return (
                    <div key={iso} className="flex flex-col items-center gap-1">
                        <span
                            aria-hidden="true"
                            className={`text-[10px] font-semibold uppercase ${iso === today ? "text-[var(--routine-tone)]" : "text-twilight-text-muted"}`}
                        >
                            {weekdayLabels(1, 0)[weekdayOf(iso)]}
                        </span>
                        <RoutineDayCell
                            size="sm"
                            habit={habit}
                            date={iso}
                            log={weekLogs.get(iso)}
                            today={today}
                            bloom={bloom}
                        />
                    </div>
                );
            })}
        </div>
    );
}

function tookRows(habit: Habit, day: LocalDate, times: string[] | null, log: HabitLog) {
    if (!times) return log.status === "COMPLETED" ? <RoutineTookRow habitId={habit.id} day={day} enabled /> : null;
    const tookTimes = Object.entries(log.timeMarks ?? {})
        .filter(([, mark]) => mark.status === "COMPLETED")
        .map(([time]) => time)
        .sort();
    return tookTimes.map((time) => <RoutineTookRow key={time} habitId={habit.id} day={day} time={time} enabled />);
}

function dayChecklist(heading: string, checklist: ReactNode) {
    return (
        <div className="border-t border-twilight-border/30 pt-1">
            <p className="pt-2 text-xs font-medium text-twilight-text-soft">{heading}</p>
            {checklist}
        </div>
    );
}

function dayDetails({
    habit,
    times,
    full,
    checkDay,
    dayLabel,
    checkLog,
}: {
    habit: Habit;
    times: string[] | null;
    full: boolean;
    checkDay: LocalDate;
    dayLabel: string;
    checkLog: HabitLog | undefined;
}) {
    if (habit.archived || !checkLog) return null;
    return (
        <>
            {times
                ? dayChecklist(
                      `${dayLabel} times`,
                      <RoutineTimeChecklist habit={habit} date={checkDay} log={checkLog} />,
                  )
                : null}
            {full ? tookRows(habit, checkDay, times, checkLog) : null}
            {habit.steps?.length
                ? dayChecklist(
                      `${dayLabel} steps`,
                      <RoutineStepChecklist habit={habit} date={checkDay} log={checkLog} />,
                  )
                : null}
        </>
    );
}

function summaryCard({
    habit,
    update,
    summary,
    statusLine,
    typical,
    times,
    full,
    checkDay,
    dayLabel,
    week,
    weekLogs,
    today,
    bloom,
}: {
    habit: Habit;
    update: Update;
    summary: string;
    statusLine: string;
    typical: ReturnType<typeof useTypicalDuration>;
    times: string[] | null;
    full: boolean;
    checkDay: LocalDate;
    dayLabel: string;
    week: LocalDate[];
    weekLogs: ReturnType<typeof logsByDay>;
    today: LocalDate;
    bloom: boolean;
}) {
    const checkLog = weekLogs.get(checkDay);
    return (
        <div className={`${CARD} space-y-3 px-4 py-3`}>
            <div className="flex items-center gap-3">
                <span className="text-[var(--routine-tone)]">
                    <EmojiMarkButton
                        emoji={habit.emoji}
                        onChange={(emoji) => update({ emoji })}
                        fallback={<RoutineMark size={18} />}
                    />
                </span>
                <div className="min-w-0">
                    <p className="truncate text-sm text-twilight-text">{summary}</p>
                    <p className="truncate text-xs text-twilight-text-muted">{statusLine}</p>
                    {typical ? (
                        <p className="truncate text-xs text-twilight-text-muted">
                            Usually about {formatMinutes(typical.minutes)}
                        </p>
                    ) : null}
                </div>
            </div>
            {habit.archived ? null : weekStrip({ habit, week, weekLogs, today, bloom })}
            {dayDetails({ habit, times, full, checkDay, dayLabel, checkLog })}
        </div>
    );
}

function notesSection({
    habit,
    section,
    setSection,
    update,
    notes,
    setNotes,
    purpose,
    setPurpose,
}: SectionProps & {
    notes: string;
    setNotes: (notes: string) => void;
    purpose: string;
    setPurpose: (purpose: string) => void;
}) {
    return (
        <>
            {section !== "notes" ? (
                <PanelTrigger
                    icon={StickyNote}
                    title="Notes"
                    summary={purpose.trim() || notes.trim() || "Why it matters, reflections, context"}
                    onOpen={() => setSection("notes")}
                />
            ) : null}
            <Reveal open={section === "notes"}>
                <section className={`${CARD} space-y-3 px-4 py-3`}>
                    <PanelHeader title="Notes" onDone={() => setSection(null)} />
                    <label className="flex flex-col gap-1.5">
                        <span className={FIELD_CAPTION}>
                            <Target size={14} className="opacity-80" aria-hidden="true" />
                            Purpose
                        </span>
                        <textarea
                            aria-label="Routine purpose"
                            rows={2}
                            maxLength={10000}
                            value={purpose}
                            onChange={(e) => setPurpose(e.target.value)}
                            onBlur={() => {
                                if (purpose !== (habit.description ?? ""))
                                    update({ description: purpose.trim() || null });
                            }}
                            placeholder="Why this routine matters to you…"
                            className={`${FIELD} resize-y`}
                        />
                    </label>
                    <label className="flex flex-col gap-1.5">
                        <span className={FIELD_CAPTION}>
                            <StickyNote size={14} className="opacity-80" aria-hidden="true" />
                            Notes
                        </span>
                        <textarea
                            aria-label="Routine notes"
                            rows={5}
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            onBlur={() => {
                                if (notes !== (habit.notes ?? "")) update({ notes: notes || null });
                            }}
                            placeholder="Reflections, intentions, context for this routine…"
                            className={`${FIELD} resize-y`}
                        />
                    </label>
                </section>
            </Reveal>
        </>
    );
}

function stepsSection({ habit, section, setSection, update, times }: SectionProps & { times: string[] | null }) {
    return (
        <>
            {times || section === "steps" ? null : (
                <PanelTrigger
                    icon={ListChecks}
                    title="Steps"
                    summary={
                        habit.steps?.length
                            ? habit.steps.map((step) => step.title).join(" → ")
                            : "Break it into a short sequence"
                    }
                    onOpen={() => setSection("steps")}
                />
            )}
            <Reveal open={!times && section === "steps"}>
                <section className={`${CARD} space-y-1 px-4 py-3`}>
                    <PanelHeader title="Steps" onDone={() => setSection(null)} />
                    <RoutineStepsEditor steps={habit.steps ?? []} onChange={(steps) => update({ steps })} />
                    <p className="pt-1 text-xs text-twilight-text-muted">
                        Tick or skip them one by one on any day. The day is done once every step is done or skipped.
                    </p>
                </section>
            </Reveal>
        </>
    );
}

function setTimesField(habit: Habit, times: string[], update: Update) {
    return (
        <FieldBlock icon={Clock} label="Times">
            <RoutineTimes
                times={times}
                cadence={habit.recurrenceRule === "FREQ=DAILY" ? "Every day" : "Repeats"}
                onChange={(next) =>
                    update(next.length > 1 ? { times: next } : { times: null, targetTime: next[0] ?? habit.targetTime })
                }
            />
        </FieldBlock>
    );
}

function usualTimeFields({
    habit,
    update,
    dayTimesOpen,
    setDayTimesOpen,
}: {
    habit: Habit;
    update: Update;
    dayTimesOpen: boolean;
    setDayTimesOpen: (open: boolean) => void;
}) {
    return (
        <>
            <FieldRow icon={Clock} label="Usual time">
                <TimePicker
                    label="Routine usual time"
                    value={habit.targetTime ?? ""}
                    placeholder="Any time"
                    clearable
                    onChange={(value) => update({ targetTime: value || null })}
                    className={VALUE_TIME}
                />
            </FieldRow>
            <FieldRow icon={CalendarRange} label="Times by day" hint="Different on some days">
                <Switch
                    checked={dayTimesOpen}
                    aria-label="Different times on some days"
                    onCheckedChange={(on) => {
                        setDayTimesOpen(on);
                        if (!on && habit.targetTimes) update({ targetTimes: null });
                    }}
                />
            </FieldRow>
            {dayTimesOpen ? (
                <div className="pb-2 pl-6">
                    <DayTimes
                        value={habit.targetTimes}
                        usualTime={habit.targetTime}
                        onChange={(targetTimes) => update({ targetTimes })}
                    />
                </div>
            ) : null}
        </>
    );
}

function severalTimesField(habit: Habit, times: string[] | null, update: Update) {
    return (
        <FieldRow
            icon={Repeat2}
            label="Several times a day"
            hint={habit.steps?.length && !times ? "Not with steps" : "Check off each time"}
        >
            <Switch
                checked={Boolean(times)}
                disabled={Boolean(habit.steps?.length) && !times}
                aria-label="Several times a day"
                onCheckedChange={(on) => {
                    const first = habit.targetTime ?? "09:00";
                    update(
                        on
                            ? { times: [first, nextTime([first])] }
                            : { times: null, targetTime: habit.targetTime ?? times?.[0] ?? null },
                    );
                }}
            />
        </FieldRow>
    );
}

function lookGroup(habit: Habit, update: Update) {
    return (
        <DetailGroup title="Look">
            <FieldBlock icon={Palette} label="Colour">
                <Swatches
                    options={ROUTINE_SWATCHES}
                    value={
                        ROUTINE_SWATCHES.some((o) => o.value === habit.colorAccent)
                            ? habit.colorAccent
                            : ROUTINE_DEFAULT_ACCENT
                    }
                    onChange={(colorAccent) => update({ colorAccent })}
                />
            </FieldBlock>
        </DetailGroup>
    );
}

function ownerGroups({
    habit,
    times,
    update,
    projects,
    convertRepeat,
    onClose,
}: {
    habit: Habit;
    times: string[] | null;
    update: Update;
    projects: { id: string; name: string }[];
    convertRepeat: ReturnType<typeof useConvertRepeat>;
    onClose: () => void;
}) {
    const tagIds = habit.tagIds ?? [];
    return (
        <>
            <DetailGroup title="Organize">
                <FieldRow icon={FolderOpen} label="List">
                    <ValueSelect
                        label="List"
                        value={habit.projectId ?? ""}
                        onChange={(id) => update({ projectId: id || null })}
                        options={[
                            { value: "", label: "None" },
                            ...projects.map((p) => ({ value: p.id, label: p.name })),
                        ]}
                    />
                </FieldRow>
                <FieldBlock icon={Tag} label="Tags">
                    <TagField
                        tagIds={tagIds}
                        onAdd={(id) => update({ tagIds: [...tagIds, id] })}
                        onRemove={(id) => update({ tagIds: tagIds.filter((tagId) => tagId !== id) })}
                    />
                </FieldBlock>
            </DetailGroup>

            <DetailGroup title="Kind">
                <RepeatKindPicker
                    value="routine"
                    disabled={convertRepeat.isPending || Boolean(times)}
                    fixedUnavailableReason={habit.targetTime ? null : "Set a usual time to make it fixed."}
                    onChange={(kind) => {
                        if (kind === "routine") return;
                        void convertRepeat.routineToTask(habit, kind).then(onClose);
                    }}
                />
            </DetailGroup>
        </>
    );
}

function detailsSection({
    habit,
    section,
    setSection,
    update,
    times,
    status,
    today,
    dayTimesOpen,
    setDayTimesOpen,
    isOwner,
    projects,
    convertRepeat,
    onClose,
}: SectionProps & {
    times: string[] | null;
    status: string;
    today: LocalDate;
    dayTimesOpen: boolean;
    setDayTimesOpen: (open: boolean) => void;
    isOwner: boolean;
    projects: { id: string; name: string }[];
    convertRepeat: ReturnType<typeof useConvertRepeat>;
    onClose: () => void;
}) {
    return (
        <>
            {section !== "details" ? (
                <PanelTrigger
                    icon={SlidersHorizontal}
                    title="Details"
                    summary={[
                        status,
                        times
                            ? listTimes(times)
                            : habit.targetTime
                              ? formatTime(fromTimeValue(today, habit.targetTime))
                              : null,
                        habit.reminderEnabled ? "Reminder on" : null,
                    ]
                        .filter(Boolean)
                        .join(" · ")}
                    onOpen={() => setSection("details")}
                />
            ) : null}
            <Reveal open={section === "details"}>
                <section className={`${CARD} flex flex-col`}>
                    <div className="px-4 pb-1 pt-3">
                        <PanelHeader title="Details" summary={status} onDone={() => setSection(null)} />
                    </div>

                    <DetailGroup title="Rhythm">
                        <CadencePicker
                            select
                            value={habit.recurrenceRule}
                            onChange={(recurrenceRule) => update({ recurrenceRule })}
                        />
                        {times
                            ? setTimesField(habit, times, update)
                            : usualTimeFields({ habit, update, dayTimesOpen, setDayTimesOpen })}
                        {severalTimesField(habit, times, update)}
                        <FieldRow icon={Bell} label="Reminder">
                            <Switch
                                checked={habit.reminderEnabled}
                                aria-label="Routine reminder"
                                onCheckedChange={(reminderEnabled) => update({ reminderEnabled })}
                            />
                        </FieldRow>
                    </DetailGroup>

                    {lookGroup(habit, update)}

                    {isOwner ? ownerGroups({ habit, times, update, projects, convertRepeat, onClose }) : null}
                </section>
            </Reveal>
        </>
    );
}

function historySection({
    habit,
    section,
    setSection,
    showStreaks,
    month,
    setMonth,
    historyMonth,
    weekStartsOn,
    today,
    bloom,
}: Omit<SectionProps, "update"> & {
    showStreaks: boolean;
    month: LocalDate;
    setMonth: Dispatch<SetStateAction<LocalDate>>;
    historyMonth: Habit | undefined;
    weekStartsOn: (typeof WEEK_START_INDEX)[keyof typeof WEEK_START_INDEX];
    today: LocalDate;
    bloom: boolean;
}) {
    return (
        <>
            {section !== "history" ? (
                <PanelTrigger
                    icon={CalendarDays}
                    title="History"
                    summary={
                        showStreaks && habit.currentStreak > 0
                            ? `${habit.totalCompletions} check-ins · ${habit.currentStreak} in a row`
                            : `${habit.totalCompletions} check-ins`
                    }
                    onOpen={() => setSection("history")}
                />
            ) : null}
            <Reveal open={section === "history"}>
                <section className={`${CARD} space-y-4 px-4 py-3`}>
                    <PanelHeader title="History" onDone={() => setSection(null)} />
                    <div className="flex items-center justify-between">
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setMonth((d) => shiftMonth(d, -1))}
                            aria-label="Previous month"
                        >
                            <ChevronLeft size={15} aria-hidden="true" />
                        </Button>
                        <span className="text-[13px] font-semibold tabular-nums text-twilight-text">
                            {formatMonthYear(month)}
                        </span>
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setMonth((d) => shiftMonth(d, 1))}
                            aria-label="Next month"
                        >
                            <ChevronRight size={15} aria-hidden="true" />
                        </Button>
                    </div>
                    {historyMonth ? (
                        <RoutineMonthGrid
                            habit={historyMonth}
                            year={Number(month.slice(0, 4))}
                            month={Number(month.slice(5, 7)) - 1}
                            weekStartsOn={weekStartsOn}
                            today={today}
                            bloom={bloom}
                        />
                    ) : (
                        <div className="h-48 animate-pulse rounded-2xl bg-wash/[0.03]" />
                    )}
                    <dl className="space-y-2 text-sm">
                        {[
                            ["Total check-ins", habit.totalCompletions],
                            ...(showStreaks
                                ? [
                                      ["Current run", habit.currentStreak],
                                      ["Longest run", habit.longestStreak],
                                  ]
                                : []),
                        ].map(([label, value]) => (
                            <div key={label} className="flex justify-between gap-2">
                                <dt className="text-twilight-text-muted">{label}</dt>
                                <dd className="text-twilight-text">{value}</dd>
                            </div>
                        ))}
                    </dl>
                    <p className="text-xs text-twilight-text-muted">Created {formatShortDate(habit.createdAt)}</p>
                </section>
            </Reveal>
        </>
    );
}

function lifecycleActions(habit: Habit, actions: Actions, isOwner: boolean) {
    if (habit.archived) {
        if (!isOwner) return null;
        return (
            <PanelActionRow
                icon={ArchiveRestore}
                title="Restore routine"
                hint="Bring it back to your routines."
                onClick={actions.toggleArchive}
            />
        );
    }
    return (
        <>
            {actions.isPaused ? (
                <PanelActionRow
                    icon={Play}
                    title="Resume today"
                    hint="Pick this routine back up."
                    onClick={actions.resume}
                />
            ) : (
                <PauseMenu onPause={actions.pause} />
            )}
            {isOwner ? (
                <PanelActionRow
                    icon={Archive}
                    title="Archive"
                    hint="Hide it. Your history stays."
                    onClick={actions.toggleArchive}
                />
            ) : null}
        </>
    );
}

function removalActions({
    habit,
    isOwner,
    actions,
    confirmDelete,
    setConfirmDelete,
    onClose,
}: {
    habit: Habit;
    isOwner: boolean;
    actions: Actions;
    confirmDelete: boolean;
    setConfirmDelete: (open: boolean) => void;
    onClose: () => void;
}) {
    if (!isOwner) return <LeaveRoutineButton habit={habit} onClose={onClose} />;
    return (
        <>
            <DangerActionRow
                icon={Trash2}
                title="Delete routine"
                hint="Permanently remove this routine and its history."
                ariaLabel="Delete routine"
                onClick={() => ((habit.members?.length ?? 0) > 0 ? setConfirmDelete(true) : actions.requestDelete())}
            />
            <DeleteSharedRoutineConfirm
                open={confirmDelete}
                onOpenChange={setConfirmDelete}
                onDelete={actions.requestDelete}
            />
        </>
    );
}

export function HabitEditor({
    habit,
    day,
    onOpenInRoutines,
    onClose,
    detailMode = "peek",
    onDetailModeChange,
}: {
    habit: Habit;
    day?: LocalDate;
    onOpenInRoutines?: () => void;
    onClose: () => void;
    detailMode?: "peek" | "focus";
    onDetailModeChange?: (mode: "peek" | "focus") => void;
}) {
    const [section, setSection] = useState<Section>(initialSection(habit));
    const [notes, setNotes] = useState(habit.notes ?? "");
    const [purpose, setPurpose] = useState(habit.description ?? "");
    const [month, setMonth] = useState<LocalDate>(() =>
        isoMonthStart(Number(todayDay().slice(0, 4)), Number(todayDay().slice(5, 7)) - 1),
    );
    const [dayTimesOpen, setDayTimesOpen] = useState(Boolean(habit.targetTimes));
    const [confirmDelete, setConfirmDelete] = useState(false);
    const isOwner = (habit.access ?? "owner") === "owner";
    const convertRepeat = useConvertRepeat();
    const { showStreaks, bloom, weekStartsOn, full } = useRoutinePrefs();
    useEffect(() => setNotes(habit.notes ?? ""), [habit.notes]);
    useEffect(() => setPurpose(habit.description ?? ""), [habit.description]);
    const updateHabit = useUpdateHabit();
    const update = (patch: Omit<Parameters<typeof updateHabit.mutate>[0], "id">) =>
        updateHabit.mutate({ id: habit.id, ...patch });
    const actions = useRoutineActions(habit, { onGone: onClose });
    const { data: projects = [] } = useOwnProjects();

    const today = useToday();
    const checkDay = day ?? today;
    const week = useMemo(() => getWeekDays(checkDay, weekStartsOn), [checkDay, weekStartsOn]);
    const dayLabel = checkDay === today ? "Today's" : `${weekdayName(checkDay)}'s`;
    const thisWeek = useRoutineInRange(habit, { start: week[0], end: week[6] });
    const weekLogs = logsByDay(thisWeek ?? habit);
    const historyMonth = useRoutineInRange(
        habit,
        getMonthDateRange(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1),
        section === "history",
    );

    const status = statusOf(habit, actions.isPaused);
    const times = setTimesOf(habit);
    const typical = useTypicalDuration(habit, full);
    return (
        <div
            className="h-full min-w-0 overflow-hidden"
            role="complementary"
            aria-label="Routine details"
            style={{ "--routine-tone": routineTone(habit.colorAccent) } as CSSProperties}
        >
            <DetailPanelLayout
                title="Routine"
                mode={detailMode}
                onModeChange={onDetailModeChange}
                onClose={onClose}
                closeLabel="Close routine details"
                leading={<RoutineMark size={20} className="text-[var(--routine-tone)]" />}
                trailing={openInRoutinesButton(onOpenInRoutines)}
            >
                <DetailTitle
                    value={habit.title}
                    label="Routine title"
                    maxLength={255}
                    onSave={(title) => update({ title })}
                />
                {summaryCard({
                    habit,
                    update,
                    summary: summaryOf(habit, times, today),
                    statusLine: statusLineOf(habit, actions.isPaused, showStreaks),
                    typical,
                    times,
                    full,
                    checkDay,
                    dayLabel,
                    week,
                    weekLogs,
                    today,
                    bloom,
                })}

                <AppPane
                    value={habit.linkedAppId}
                    url={habit.linkedUrl}
                    title={habit.title}
                    kind="routine"
                    open={section === "app"}
                    onOpenChange={(open) => setSection(open ? "app" : null)}
                    onChange={(patch) => update(patch)}
                />

                {notesSection({ habit, section, setSection, update, notes, setNotes, purpose, setPurpose })}

                {stepsSection({ habit, section, setSection, update, times })}

                {detailsSection({
                    habit,
                    section,
                    setSection,
                    update,
                    times,
                    status,
                    today,
                    dayTimesOpen,
                    setDayTimesOpen,
                    isOwner,
                    projects,
                    convertRepeat,
                    onClose,
                })}

                {historySection({
                    habit,
                    section,
                    setSection,
                    showStreaks,
                    month,
                    setMonth,
                    historyMonth,
                    weekStartsOn,
                    today,
                    bloom,
                })}

                {lifecycleActions(habit, actions, isOwner)}
                {removalActions({ habit, isOwner, actions, confirmDelete, setConfirmDelete, onClose })}
            </DetailPanelLayout>
        </div>
    );
}
