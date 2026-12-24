import { useEffect, useState } from "react";
import {
    Sun,
    X,
    Clock,
    Calendar as CalendarIcon,
    CalendarRange,
    ArrowRight,
    Sunrise,
    type LucideIcon,
} from "lucide-react";
import { Tip, TimePicker } from "../primitives";
import { MonthCalendar } from "../shared/DatePicker";
import { RecurrencePicker } from "./RecurrencePicker";
import { addDays, weekdayOf, type Instant, type LocalDate, type WallTime } from "@cadence/domain/time";
import { blockEnd, dayOfInstant, fromTimeValue, toTimeValue } from "../../lib/utils/date-format";
import { daysIn } from "../../lib/utils/calendar/calendar-math";
import { today } from "../../lib/utils/user-zone";

export interface ScheduleUpdates {
    dueDate: LocalDate | null;
    endDate: LocalDate | null;
    scheduledStart: Instant | null;
    scheduledEnd: Instant | null;
    recurrenceRule: string | null;
}

interface QuickScheduleSurfaceProps {
    dueDate: LocalDate | null;
    endDate?: LocalDate | null;
    scheduledStart: Instant | null;
    scheduledEnd?: Instant | null;
    recurrenceRule: string | null;
    isOpen?: boolean;
    onChange: (updates: ScheduleUpdates) => void;
    onRequestClose?: () => void;
    variant?: "schedule" | "moment";
}

type PickerMode = "deadline" | "duration";

function getNextMonday(day: LocalDate): LocalDate {
    const weekday = weekdayOf(day);
    return addDays(day, weekday === 0 ? 1 : 8 - weekday);
}

const QUICK_ACTIONS = [
    { id: "today", icon: Sun, label: "Today" },
    { id: "tomorrow", icon: Sunrise, label: "Tomorrow" },
    { id: "next_week", icon: ArrowRight, label: "Next Monday" },
] as const;

const DEFAULT_TIME: WallTime = "09:00";

function plusOneHour(time: string): string {
    const [h, m] = time.split(":").map(Number);
    return `${String((h + 1) % 24).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

const initialDay = (dueDate: LocalDate | null, scheduledStart: Instant | null): LocalDate =>
    scheduledStart ? dayOfInstant(scheduledStart) : (dueDate ?? today());

function draftOf({
    dueDate,
    endDate,
    scheduledStart,
    scheduledEnd,
    moment,
}: Pick<QuickScheduleSurfaceProps, "dueDate" | "scheduledStart" | "scheduledEnd"> & {
    endDate: LocalDate | null;
    moment: boolean;
}) {
    return {
        day: initialDay(dueDate, scheduledStart),
        showTime: moment || Boolean(scheduledStart),
        endTime: scheduledStart && scheduledEnd ? toTimeValue(scheduledEnd) : null,
        mode: (endDate ? "duration" : "deadline") as PickerMode,
    };
}

function markedDays(mode: PickerMode, selected: LocalDate, rangeEnd: LocalDate | null, viewDay: LocalDate) {
    const marked = new Set<number>();
    if (mode === "duration" && selected && rangeEnd) {
        const viewMonth = viewDay.slice(0, 7);
        for (const day of daysIn(selected, rangeEnd))
            if (day.startsWith(viewMonth)) marked.add(Number(day.slice(8, 10)));
    }
    return marked;
}

function rangeHint(mode: PickerMode, step: "start" | "end") {
    if (mode !== "duration") return null;
    return (
        <p className="-mt-1.5 px-3 pb-2 text-center text-[10px] text-twilight-text-muted/90">
            {step === "start" ? "Pick a start date" : "Pick an end date"}
        </p>
    );
}

export function QuickScheduleSurface({
    dueDate,
    endDate = null,
    scheduledStart,
    scheduledEnd,
    recurrenceRule,
    isOpen = true,
    onChange,
    onRequestClose,
    variant = "schedule",
}: QuickScheduleSurfaceProps) {
    const moment = variant === "moment";
    const draft = draftOf({ dueDate, endDate, scheduledStart, scheduledEnd, moment });
    const [viewDay, setViewDay] = useState<LocalDate>(draft.day);
    const [selectedDate, setSelectedDate] = useState<LocalDate>(draft.day);
    const [rangeEndDate, setRangeEndDate] = useState<LocalDate | null>(endDate);
    const [showTime, setShowTime] = useState(draft.showTime);
    const [endTimeValue, setEndTimeValue] = useState<WallTime | null>(draft.endTime);
    const [mode, setMode] = useState<PickerMode>(draft.mode);
    const [rangeClickStep, setRangeClickStep] = useState<"start" | "end">("start");

    useEffect(() => {
        if (!isOpen) return;

        const next = draftOf({ dueDate, endDate, scheduledStart, scheduledEnd, moment });
        setViewDay(next.day);
        setSelectedDate(next.day);
        setRangeEndDate(endDate);
        setShowTime(next.showTime);
        setEndTimeValue(next.endTime);
        setMode(next.mode);
        setRangeClickStep("start");
    }, [dueDate, endDate, isOpen, moment, scheduledEnd, scheduledStart]);

    const startTimeValue = scheduledStart ? toTimeValue(scheduledStart) : DEFAULT_TIME;

    const dayUpdates = (
        day: LocalDate,
        timed: boolean,
        start: WallTime,
        end: WallTime | null,
        rule = recurrenceRule,
    ): ScheduleUpdates => {
        if (!timed)
            return { dueDate: day, endDate: null, scheduledStart: null, scheduledEnd: null, recurrenceRule: rule };
        const startIso = fromTimeValue(day, start);
        return {
            dueDate: null,
            endDate: null,
            scheduledStart: startIso,
            scheduledEnd: end ? blockEnd(day, startIso, end) : null,
            recurrenceRule: rule,
        };
    };
    const spanUpdates = (start: LocalDate, end: LocalDate | null, rule = recurrenceRule): ScheduleUpdates => ({
        dueDate: start,
        endDate: end,
        scheduledStart: null,
        scheduledEnd: null,
        recurrenceRule: rule,
    });

    const handleSelectDate = (day: LocalDate) => {
        if (mode === "duration") {
            if (rangeClickStep === "start") {
                setSelectedDate(day);
                setRangeEndDate(null);
                setRangeClickStep("end");
                onChange(spanUpdates(day, null));
                return;
            }

            const [first, last] = day < selectedDate ? [day, selectedDate] : [selectedDate, day];
            setSelectedDate(first);
            setRangeEndDate(last);
            onChange(spanUpdates(first, last));
            setRangeClickStep("start");
            return;
        }

        setSelectedDate(day);
        onChange(dayUpdates(day, showTime, startTimeValue, endTimeValue));
    };

    const handleQuickAction = (preset: "today" | "tomorrow" | "next_week") => {
        const now = today();
        const day = preset === "tomorrow" ? addDays(now, 1) : preset === "next_week" ? getNextMonday(now) : now;
        setSelectedDate(day);
        setViewDay(day);
        setRangeEndDate(null);
        setRangeClickStep("start");
        onChange(dayUpdates(day, showTime && mode === "deadline", startTimeValue, endTimeValue));
    };

    const getActivePreset = (): string => {
        const now = today();
        if (selectedDate === now) return "today";
        if (selectedDate === addDays(now, 1)) return "tomorrow";
        if (selectedDate === getNextMonday(now)) return "next_week";
        return "";
    };

    const handleStartTimeChange = (time: WallTime) => {
        const startIso = fromTimeValue(selectedDate, time);
        let endIso: Instant | null = null;
        if (endTimeValue) {
            const sameDayEnd = fromTimeValue(selectedDate, endTimeValue);
            endIso =
                Date.parse(sameDayEnd) > Date.parse(startIso)
                    ? sameDayEnd
                    : new Date(Date.parse(startIso) + 60 * 60000).toISOString();
            setEndTimeValue(toTimeValue(endIso));
        }
        onChange({ dueDate: null, endDate: null, scheduledStart: startIso, scheduledEnd: endIso, recurrenceRule });
    };

    const handleEndTimeChange = (picked: WallTime) => {
        const time = picked === startTimeValue ? plusOneHour(picked) : picked;
        setEndTimeValue(time);
        onChange(dayUpdates(selectedDate, true, startTimeValue, time));
    };

    const handleAddEnd = () => {
        const end = plusOneHour(startTimeValue);
        setEndTimeValue(end);
        onChange(dayUpdates(selectedDate, true, startTimeValue, end));
    };

    const handleRemoveEnd = () => {
        setEndTimeValue(null);
        onChange(dayUpdates(selectedDate, true, startTimeValue, null));
    };

    const clearDeadline = () => {
        const now = today();
        onChange({ dueDate: null, endDate: null, scheduledStart: null, scheduledEnd: null, recurrenceRule: null });
        setSelectedDate(now);
        setViewDay(now);
        setRangeEndDate(null);
        setShowTime(false);
        setEndTimeValue(null);
        setRangeClickStep("start");
        onRequestClose?.();
    };

    const activePreset = getActivePreset();
    const datesWithRange = markedDays(mode, selectedDate, rangeEndDate, viewDay);

    const pickDeadlineMode = () => {
        setMode("deadline");
        setRangeEndDate(null);
        setRangeClickStep("start");
    };

    const pickDurationMode = () => {
        setMode("duration");
        setRangeClickStep("start");
        if (showTime || scheduledStart) {
            setShowTime(false);
            setEndTimeValue(null);
            onChange(spanUpdates(selectedDate, rangeEndDate));
        }
    };

    const toggleTime = () => {
        const next = !showTime;
        setShowTime(next);
        if (!next) {
            setEndTimeValue(null);
            onChange(dayUpdates(selectedDate, false, startTimeValue, null));
        }
    };

    return (
        <div className="overflow-hidden">
            {!moment && <ModeTabs mode={mode} onDeadline={pickDeadlineMode} onDuration={pickDurationMode} />}

            <div
                className="flex items-center justify-center gap-1 px-3 pb-1 pt-3"
                role="group"
                aria-label="Quick date presets"
            >
                {QUICK_ACTIONS.map(({ id, icon: Icon, label }) => {
                    const isActive = activePreset === id;

                    return (
                        <Tip key={id} label={label} side="bottom">
                            <button
                                type="button"
                                onClick={() => handleQuickAction(id)}
                                aria-label={label}
                                aria-pressed={isActive}
                                className={`touch-target flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
                                    isActive
                                        ? "bg-accent-primary/12 text-accent-primary"
                                        : "text-twilight-text-muted hover:bg-wash/[0.06] hover:text-twilight-text-soft"
                                }`}
                            >
                                <Icon size={16} aria-hidden="true" />
                            </button>
                        </Tip>
                    );
                })}
            </div>

            <MonthCalendar
                viewDay={viewDay}
                onViewDayChange={setViewDay}
                selectedDate={selectedDate}
                onSelectDate={handleSelectDate}
                marked={datesWithRange}
            />
            {rangeHint(mode, rangeClickStep)}

            <div className="space-y-2 border-t border-twilight-border/40 px-3 pb-3 pt-2">
                {moment ? (
                    <TimePicker value={startTimeValue} onChange={handleStartTimeChange} label="Reminder time" />
                ) : mode === "deadline" ? (
                    <DeadlineTime
                        showTime={showTime}
                        startTime={startTimeValue}
                        endTime={endTimeValue}
                        onToggle={toggleTime}
                        onStartChange={handleStartTimeChange}
                        onEndChange={handleEndTimeChange}
                        onAddEnd={handleAddEnd}
                        onRemoveEnd={handleRemoveEnd}
                    />
                ) : null}

                {!moment && (
                    <RecurrencePicker
                        value={recurrenceRule}
                        onChange={(value) =>
                            onChange(
                                mode === "duration"
                                    ? spanUpdates(selectedDate, rangeEndDate, value)
                                    : dayUpdates(selectedDate, showTime, startTimeValue, endTimeValue, value),
                            )
                        }
                    />
                )}

                <button
                    type="button"
                    onClick={clearDeadline}
                    aria-label={moment ? "Clear" : "Clear deadline"}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-twilight-border py-1.5 text-xs font-medium text-twilight-text-muted transition-colors hover:border-feedback-error/20 hover:bg-feedback-error/10 hover:text-feedback-error"
                >
                    <X size={13} aria-hidden="true" />
                    Clear
                </button>
            </div>
        </div>
    );
}

function ModeTabs({
    mode,
    onDeadline,
    onDuration,
}: {
    mode: PickerMode;
    onDeadline: () => void;
    onDuration: () => void;
}) {
    return (
        <div
            className="flex flex-wrap items-center gap-1 border-b border-twilight-border/40 px-3 py-2"
            role="tablist"
            aria-label="Picker mode"
        >
            {modeTab(mode === "deadline", onDeadline, CalendarIcon, "Deadline")}
            {modeTab(mode === "duration", onDuration, CalendarRange, "Duration")}
        </div>
    );
}

function modeTab(selected: boolean, onClick: () => void, Icon: LucideIcon, label: string) {
    return (
        <button
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={onClick}
            className={`flex-1 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                selected
                    ? "bg-accent-primary/12 text-accent-primary"
                    : "text-twilight-text-muted hover:bg-wash/[0.04] hover:text-twilight-text-soft"
            }`}
        >
            <span className="inline-flex items-center gap-1.5">
                <Icon size={13} aria-hidden="true" />
                {label}
            </span>
        </button>
    );
}

function DeadlineTime({
    showTime,
    startTime,
    endTime,
    onToggle,
    onStartChange,
    onEndChange,
    onAddEnd,
    onRemoveEnd,
}: {
    showTime: boolean;
    startTime: WallTime;
    endTime: WallTime | null;
    onToggle: () => void;
    onStartChange: (time: WallTime) => void;
    onEndChange: (time: WallTime) => void;
    onAddEnd: () => void;
    onRemoveEnd: () => void;
}) {
    return (
        <div className="space-y-2">
            <button
                type="button"
                onClick={onToggle}
                aria-label={showTime ? "Remove time" : "Add time"}
                aria-pressed={showTime}
                className={`inline-flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider ${
                    showTime ? "text-accent-primary" : "text-twilight-text-muted/90 hover:text-twilight-text-muted"
                }`}
            >
                <Clock size={11} aria-hidden="true" />
                {showTime ? "Time set" : "Add time"}
            </button>

            {showTime ? (
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                        <TimePicker value={startTime} onChange={onStartChange} label="Start time" />
                        <span className="shrink-0 text-xs text-twilight-text-muted">→</span>
                        {endTime ? (
                            <TimePicker value={endTime} onChange={onEndChange} label="End time" />
                        ) : (
                            <button
                                type="button"
                                onClick={onAddEnd}
                                className="inline-flex min-h-9 cursor-pointer items-center rounded-xl border border-dashed border-twilight-border px-2.5 text-xs text-twilight-text-muted transition-colors hover:bg-wash/[0.04] hover:text-twilight-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50"
                            >
                                Add end
                            </button>
                        )}
                    </div>
                    {endTime ? (
                        <Tip label="Remove end time" side="top">
                            <button
                                type="button"
                                onClick={onRemoveEnd}
                                aria-label="Remove end time"
                                className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-twilight-text-muted transition-colors hover:bg-feedback-error/10 hover:text-feedback-error focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50"
                            >
                                <X size={13} aria-hidden="true" />
                            </button>
                        </Tip>
                    ) : null}
                </div>
            ) : null}
        </div>
    );
}
