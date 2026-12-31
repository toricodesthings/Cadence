import { useOnChange } from "../../hooks/core/use-on-change";
import { useQueryClient } from "@tanstack/react-query";
import { cachedNextOrderIndex } from "../../lib/utils/order-index";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    Calendar,
    CalendarHeart,
    CalendarRange,
    CalendarX,
    CheckSquare,
    Clock,
    Repeat,
    StickyNote,
} from "lucide-react";
import { SegmentedControl } from "../primitives/SegmentedControl";
import { TimePicker } from "../primitives/TimePicker";
import { useCreateTask } from "../../hooks/tasks/use-create-task";
import { FIELD_LABEL } from "../tasks/task-choice-options";
import { ComposerEffortRow, EffortField, PriorityField } from "../tasks/TaskWeightFields";
import { useComposerEffort } from "../../hooks/tasks/use-composer-effort";
import { DraftRow, useDraftChoices } from "../tasks/DraftRow";
import { addDays, atLocal, untilClause, weekdayOf, type LocalDate, addMinutesToTime } from "@cadence/domain/time";
import { formatShortDateLabel, formatWallTime } from "../../lib/utils/date-format";
import { getUserZone } from "../../lib/utils/user-zone";
import { minutesToWallTime } from "../../lib/utils/calendar/calendar-dnd";
import { useSettings } from "../../hooks/core/use-settings";
import { useNlpParse } from "../../hooks/use-nlp-parse";
import type { DraftField } from "@cadence/domain/nlp-draft";
import { useTypedWhen } from "../../hooks/use-typed-when";
import { getTaskRecurrenceSummary } from "../../lib/utils/task/task-scheduling";
import { DatePicker } from "../shared/DatePicker";
import {
    Composer,
    ComposerMore,
    ComposerRow,
    ComposerRows,
    ComposerTabs,
    ComposerTitle,
    ComposerToggle,
    COMPOSER_FIELD,
    ROW_PILL,
    WeekdayPicker,
    WEEKDAY_ORDER,
    type WeekdayCode,
} from "../shared/Composer";
import { usePersonalEventComposer } from "../events/PersonalEventEditorDialog";
import { useAddPersonalEvent } from "./AddPersonalEventDialog";
import type { TaskInteractionMode, TaskPriority } from "@cadence/contracts/task";

export interface CalendarEventInfo {
    tab?: "task" | "event";
    date: LocalDate;
    startHour: number;
    startMinute: number;
    isAllDay?: boolean;
    durationMinutes?: number;
}

interface CalendarEventPopoverProps {
    info: CalendarEventInfo;
    initialTab?: "task" | "event";
    onClose: () => void;
}

type ComposerMode = "once" | "weekly";
type ScheduleCreateTab = "task" | "event";

function toWeekdayCode(date: LocalDate): WeekdayCode {
    return (["SU", "MO", "TU", "WE", "TH", "FR", "SA"][weekdayOf(date)] ?? "MO") as WeekdayCode;
}

function formatTimeRange(startTime: string, endTime: string) {
    return `${formatWallTime(startTime)} – ${formatWallTime(endTime)}`;
}

function blockInstants(day: LocalDate, startTime: string, endTime: string) {
    const zone = getUserZone();
    const start = atLocal(day, startTime, zone);
    const end = atLocal(endTime <= startTime ? addDays(day, 1) : day, endTime, zone);
    return { start, end };
}

function buildWeeklyRule(days: WeekdayCode[], endDate: LocalDate | null) {
    const orderedDays = WEEKDAY_ORDER.filter((day) => days.includes(day));
    const base = `FREQ=WEEKLY;BYDAY=${orderedDays.join(",")}`;
    return endDate ? `${base};${untilClause(endDate)}` : base;
}

const TASK_BLOCK_FIELDS: ReadonlySet<DraftField> = new Set<DraftField>([
    "dueDate",
    "scheduledStart",
    "scheduledEnd",
    "durationMinutes",
    "priority",
    "recurrenceRule",
]);

const weeklyDaysOf = (rule: string | null) =>
    (/^FREQ=WEEKLY;BYDAY=([A-Z,]+)$/.exec(rule ?? "")?.[1].split(",") as WeekdayCode[] | undefined) ?? null;

type WhenRowsProps = {
    mode: ComposerMode;
    onMode: (next: ComposerMode) => void;
    date: LocalDate;
    start: string;
    end: string;
    onEdit: ReturnType<ReturnType<typeof useTypedWhen>["bind"]>["edit"];
    weekdays: WeekdayCode[];
    onWeekdays: (days: WeekdayCode[]) => void;
    endDate: LocalDate | "";
    setEndDate: (date: LocalDate | "") => void;
    hasEndDate: boolean;
    setHasEndDate: (update: (value: boolean) => boolean) => void;
    interactionMode: TaskInteractionMode;
    onInteractionMode: (mode: TaskInteractionMode) => void;
};

const REPEAT_OPTIONS = [
    { value: "once", label: "Once" },
    { value: "weekly", label: "Weekly" },
] as const;

function WhenRows({
    mode,
    onMode,
    date,
    start,
    end,
    onEdit,
    weekdays,
    onWeekdays,
    endDate,
    setEndDate,
    hasEndDate,
    setHasEndDate,
    interactionMode,
    onInteractionMode,
}: WhenRowsProps) {
    const weekly = mode === "weekly";
    const fixed = interactionMode === "timetable";
    const time = <T extends "start" | "end">(key: T, value: string, label: string) => (
        <TimePicker label={label} value={value} onChange={(next) => onEdit({ [key]: next })} className={ROW_PILL} />
    );
    return (
        <>
            <ComposerRows>
                <ComposerRow icon={Calendar} label={weekly ? "From" : "Starts"}>
                    <DatePicker
                        label={weekly ? "From" : "Date"}
                        value={date}
                        className={ROW_PILL}
                        onChange={(next) => {
                            if (!next) return;
                            onEdit({ date: next });
                            if (weekly) onWeekdays([toWeekdayCode(next)]);
                        }}
                    />
                    {time("start", start, "Start time")}
                </ComposerRow>
                <ComposerRow icon={Clock} label="Ends">
                    {time("end", end, "End time")}
                </ComposerRow>
                <ComposerRow
                    icon={Repeat}
                    label="Repeat"
                    detail={weekly ? <WeekdayPicker value={weekdays} onChange={onWeekdays} /> : null}
                >
                    <SegmentedControl
                        size="sm"
                        ariaLabel="Repeat"
                        value={mode}
                        onChange={onMode}
                        options={REPEAT_OPTIONS}
                    />
                </ComposerRow>
                {weekly ? (
                    <ComposerRow icon={CalendarX} label="Until">
                        {hasEndDate ? (
                            <DatePicker
                                label="Until"
                                value={endDate}
                                className={ROW_PILL}
                                onChange={(next) => next && setEndDate(next)}
                            />
                        ) : null}
                        <button
                            type="button"
                            onClick={() => {
                                setHasEndDate((value) => !value);
                                setEndDate(hasEndDate ? "" : date);
                            }}
                            className="flex min-h-10 cursor-pointer items-center rounded-full px-3 text-sm text-twilight-text-soft transition-colors hover:text-twilight-text"
                        >
                            {hasEndDate ? "Remove" : "Never"}
                        </button>
                    </ComposerRow>
                ) : null}
            </ComposerRows>
            {weekly ? (
                <ComposerToggle
                    label="Fixed"
                    description={
                        fixed
                            ? "It just passes if missed. No check-off."
                            : "Still owed if missed. Carries over until checked off."
                    }
                    checked={fixed}
                    onCheckedChange={(checked) => onInteractionMode(checked ? "timetable" : "task")}
                    ariaLabel="Make this a fixed block"
                />
            ) : null}
        </>
    );
}

function NotesField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
    return (
        <label className="block">
            <span className={`mb-2 flex items-center gap-1.5 ${FIELD_LABEL}`}>
                <StickyNote size={12} aria-hidden="true" />
                Notes
            </span>
            <textarea
                value={value}
                onChange={(event) => onChange(event.target.value)}
                rows={2}
                className={`${COMPOSER_FIELD} resize-y`}
                placeholder="Room, context, why this block matters…"
            />
        </label>
    );
}

function useBlockWords(info: CalendarEventInfo, title: string, priority: TaskPriority, active: boolean) {
    const choices = useDraftChoices();
    const { dismissed, accepted, literal } = choices;
    const { data: userSettings } = useSettings();
    const intelligence = userSettings?.tasks?.intelligence;
    const startTime = minutesToWallTime(info.startHour * 60 + info.startMinute);
    const nlpOn = active && intelligence?.nlpEnabled !== false;
    const typedWhen = useTypedWhen(
        {
            date: info.date,
            allDay: false,
            start: startTime,
            end: addMinutesToTime(startTime, info.durationMinutes ?? 60),
        },
        nlpOn,
    );
    const nlp = useNlpParse({
        input: title,
        projects: [],
        tags: [],
        dismissedEntityIds: dismissed,
        acceptedEntityIds: accepted,
        literal,
        manual: { ...typedWhen.manual, ...(priority > 0 && { priority }) },
        capabilities: TASK_BLOCK_FIELDS,
        enabled: nlpOn,
        sourceSurface: "quick_add",
        dateStyle: userSettings?.dateTime?.dateStyle ?? "mdy",
    });
    return { nlp, nlpOn, typed: typedWhen.bind(nlp), choices };
}

function useBlockRepeat(day: LocalDate, typedRule: string | null) {
    const [modeChoice, setMode] = useState<ComposerMode | null>(null);
    const [weekdayChoice, setWeekdays] = useState<WeekdayCode[] | null>(null);
    const [endDate, setEndDate] = useState<LocalDate | "">("");
    const [hasEndDate, setHasEndDate] = useState(false);
    const typedDays = weeklyDaysOf(typedRule);
    const mode: ComposerMode = modeChoice ?? (typedDays ? "weekly" : "once");
    const weekdays = weekdayChoice ?? typedDays ?? [toWeekdayCode(day)];
    const until = hasEndDate && endDate ? endDate : null;
    const recurrenceRule = mode === "weekly" ? buildWeeklyRule(weekdays, until) : typedRule;
    return { mode, setMode, weekdays, setWeekdays, endDate, setEndDate, hasEndDate, setHasEndDate, recurrenceRule };
}

function isBlockDirty({
    title,
    notes,
    mode,
    hasEndDate,
    priority,
    effort,
}: {
    title: string;
    notes: string;
    mode: ComposerMode;
    hasEndDate: boolean;
    priority: TaskPriority;
    effort: unknown;
}): boolean {
    return Boolean(title.trim() || notes.trim() || mode === "weekly" || hasEndDate || priority > 0 || effort !== null);
}

function useTaskBlockComposer(info: CalendarEventInfo, active: boolean, onClose: () => void) {
    const titleRef = useRef<HTMLInputElement>(null);
    const { mutate: createTask, isPending } = useCreateTask();
    const queryClient = useQueryClient();
    const [title, setTitle] = useState("");
    const [notes, setNotes] = useState("");
    const [priority, setPriority] = useState<TaskPriority>(0);
    const [interactionMode, setInteractionMode] = useState<TaskInteractionMode>("timetable");

    const { nlp, nlpOn, typed, choices } = useBlockWords(info, title, priority, active);
    const { literal } = choices;
    const repeat = useBlockRepeat(info.date, nlp.fields.recurrenceRule);
    const { mode, recurrenceRule } = repeat;
    const { date: whenStartDate, start: whenStartTime, end: whenEndTime } = typed.when;
    const submitTitle = nlp.cleanedTitle.trim() || title.trim();
    const effortChoice = useComposerEffort({ title: submitTitle, projectId: null, literal, open: active });
    const { effort } = effortChoice;

    const isDirty = isBlockDirty({ title, notes, mode, hasEndDate: repeat.hasEndDate, priority, effort });

    const summary = useMemo(() => {
        if (!recurrenceRule) return null;
        const { start, end } = blockInstants(whenStartDate, whenStartTime, whenEndTime);
        return getTaskRecurrenceSummary({ recurrenceRule, scheduledStart: start, scheduledEnd: end });
    }, [recurrenceRule, whenStartDate, whenStartTime, whenEndTime]);

    const handleTaskSubmit = useCallback(() => {
        if (!submitTitle) return;

        const { start, end } = blockInstants(whenStartDate, whenStartTime, whenEndTime);

        createTask(
            {
                title: submitTitle,
                note: notes.trim() || null,
                orderIndex: cachedNextOrderIndex(queryClient),
                scheduledStart: start,
                scheduledEnd: end,
                recurrenceRule: recurrenceRule ?? undefined,
                interactionMode: recurrenceRule ? interactionMode : "task",
                priority: (priority || nlp.fields.priority) as TaskPriority,
                ...effortChoice.saved,
            },
            { onSuccess: onClose },
        );
    }, [
        createTask,
        queryClient,
        effortChoice.saved,
        interactionMode,
        nlp.fields.priority,
        notes,
        onClose,
        priority,
        recurrenceRule,
        submitTitle,
        whenEndTime,
        whenStartDate,
        whenStartTime,
    ]);

    const timeRange = formatTimeRange(whenStartTime, whenEndTime);
    return {
        titleRef,
        isDirty,
        title: `Create on ${formatShortDateLabel(whenStartDate)}`,
        subtitle: recurrenceRule ? (summary?.label ?? "Repeats every week") : timeRange,
        submit: {
            onSubmit: handleTaskSubmit,
            submitLabel: submitLabelFor(isPending, mode),
            icon: CheckSquare,
            disabled: !submitTitle || isPending,
        },
        children: (
            <>
                <ComposerTitle
                    inputRef={titleRef}
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder="What, and when? e.g. Lunch with Sam Fri 1pm"
                    aria-label="Block title"
                />

                {nlpOn ? (
                    <DraftRow
                        applied={nlp.applied}
                        suggestions={nlp.suggestions}
                        shownElsewhere={["due_date", "scheduled_start"]}
                        {...choices.row}
                    />
                ) : null}
                <ComposerEffortRow choice={effortChoice} />

                <WhenRows
                    mode={mode}
                    onMode={(next) => {
                        repeat.setMode(next);
                        const typedRepeat = nlp.applied.find((e) => e.type === "recurrence");
                        if (next === "once" && typedRepeat) choices.dismiss(typedRepeat.id);
                    }}
                    date={whenStartDate}
                    start={whenStartTime}
                    end={whenEndTime}
                    onEdit={typed.edit}
                    weekdays={repeat.weekdays}
                    onWeekdays={repeat.setWeekdays}
                    endDate={repeat.endDate}
                    setEndDate={repeat.setEndDate}
                    hasEndDate={repeat.hasEndDate}
                    setHasEndDate={repeat.setHasEndDate}
                    interactionMode={interactionMode}
                    onInteractionMode={setInteractionMode}
                />

                <ComposerMore>
                    <NotesField value={notes} onChange={setNotes} />

                    <PriorityField value={priority} onChange={setPriority} />
                    <EffortField value={effort} onChange={effortChoice.set} />
                </ComposerMore>
            </>
        ),
    };
}

function submitLabelFor(isPending: boolean, mode: ComposerMode) {
    if (isPending) return "Saving…";
    return mode === "weekly" ? "Create series" : "Add to schedule";
}

export function CalendarEventPopover({ info, initialTab = "task", onClose }: CalendarEventPopoverProps) {
    const addPersonalEvent = useAddPersonalEvent();
    const [tab, setTab] = useState<ScheduleCreateTab>(initialTab);
    const task = useTaskBlockComposer(info, tab === "task", onClose);

    const event = usePersonalEventComposer({
        open: true,
        initialDate: info.date,
        autoFocus: false,
        onSubmit: (value) => {
            addPersonalEvent(value);
            onClose();
        },
    });

    useOnChange(initialTab, () => setTab(initialTab));

    useEffect(() => {
        const id = requestAnimationFrame(() => (tab === "task" ? task.titleRef : event.titleRef).current?.focus());
        return () => cancelAnimationFrame(id);
    }, [tab, task.titleRef, event.titleRef]);

    const typeTabs = (
        <ComposerTabs
            role="tablist"
            ariaLabel="Create type"
            value={tab}
            onChange={setTab}
            options={[
                { id: "task", label: "Task", icon: CheckSquare },
                {
                    id: "event",
                    label: "Event",
                    icon: CalendarHeart,
                    activeClassName: "bg-accent-nav-schedule/15 text-accent-nav-schedule",
                },
            ]}
        />
    );
    const shown =
        tab === "task"
            ? {
                  title: task.title,
                  icon: CalendarRange,
                  tone: "primary" as const,
                  subtitle: task.subtitle,
                  submit: task.submit,
                  children: task.children,
              }
            : {
                  title: "Add event",
                  icon: event.icon,
                  tone: event.tone,
                  subtitle: "Yearly personal event",
                  submit: event.submit,
                  children: event.children,
              };

    return (
        <Composer
            open
            title={shown.title}
            icon={shown.icon}
            tone={shown.tone}
            subtitle={shown.subtitle}
            switcher={typeTabs}
            isDirty={task.isDirty || event.isDirty}
            discardTitle="Discard this schedule draft?"
            discardDescription="This will close the composer and lose any unsaved task or event details."
            onClose={onClose}
            submit={shown.submit}
        >
            {shown.children}
        </Composer>
    );
}
