import { useEffect, useEffectEvent, useMemo, useState, type KeyboardEvent } from "react";
import { toast } from "sonner";
import type { TimeOfDay } from "@cadence/contracts/planning";
import { dayHoursOf, type DayHours, type Proposal } from "@cadence/domain/find-time";
import { addDays, atLocal, formatInZone, wallTimeOf, type LocalDate } from "@cadence/domain/time";
import type { Task } from "@cadence/contracts/task";
import { Button } from "../primitives/Button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "../primitives/Dialog";
import { DurationChoices } from "../assistant/DurationChips";
import { statusOf, useFindTime } from "../../hooks/tasks/use-find-time";
import { toastError } from "../../lib/utils/error-toast";
import { useSettings } from "../../hooks/core/use-settings";
import { useTask } from "../../hooks/tasks/use-tasks";
import { useUpdateTask } from "../../hooks/tasks/use-update-task";
import type { DayPlan } from "../../lib/planning/day-plan";
import { proposalLabel } from "../../lib/planning/day-plan";
import { formatMinutes } from "@cadence/domain/duration-chips";
import { temporalOf } from "../../lib/utils/calendar/schedule-model";
import { toastName, toastUndo } from "../../lib/utils/undo-toast";
import { getUserZone, today, useUserZone } from "../../lib/utils/user-zone";
import { useFindTimeStore } from "../../stores/find-time-store";
import { cn } from "../../lib/utils";

const DAYS_SHOWN = 14;

function MiniDay({
    day,
    hours,
    busy,
    proposal,
}: {
    day: LocalDate;
    hours: Required<DayHours>;
    busy: readonly { start: string; end: string }[];
    proposal: Proposal | null;
}) {
    const zone = useUserZone();
    const from = Math.max(hours.timelineStartHour, 6) * 60;
    const to = Math.max(from, hours.dayEndHour * 60);
    const span = to - from;
    const at = (instant: string) => {
        const [h, m] = wallTimeOf(instant, zone).split(":").map(Number);
        return Math.min(Math.max(((h * 60 + m - from) / span) * 100, 0), 100);
    };
    const bar = (start: string, end: string) => {
        const left = at(start);
        const right =
            formatInZone(end, zone, { day: "numeric" }) === formatInZone(start, zone, { day: "numeric" })
                ? at(end)
                : 100;
        return { left: `${left}%`, width: `${Math.max(right - left, 0.8)}%` };
    };
    return (
        <div className="flex flex-col gap-1" aria-hidden="true">
            <div className="relative h-6 overflow-hidden rounded-full bg-twilight-surface/50">
                {busy.map((b) => (
                    <span
                        key={`${b.start}-${b.end}`}
                        className="absolute inset-y-1 rounded-full bg-moonlit/40"
                        style={bar(b.start, b.end)}
                    />
                ))}
                {proposal ? (
                    <span
                        className="absolute inset-y-0.5 rounded-full border border-dashed border-accent-primary bg-accent-primary/25"
                        style={bar(proposal.start, proposal.end)}
                    />
                ) : null}
            </div>
            <div className="flex justify-between px-1 text-[10px] tabular-nums text-twilight-text-muted">
                {[from, ...[9, 12, 15, 18, 21].map((h) => h * 60).filter((m) => m > from), to].map((m) => (
                    <span key={m}>{Math.floor(m / 60)}</span>
                ))}
            </div>
            <span className="sr-only">{day}</span>
        </div>
    );
}

export function FindTimeSheet() {
    const request = useFindTimeStore((s) => s.request);
    const close = useFindTimeStore((s) => s.close);
    const task = useTask(request?.taskId);
    return (
        <Dialog
            open={!!request}
            onOpenChange={(open) => {
                if (!open) close();
            }}
        >
            {request && task ? (
                <SheetBody
                    key={request.taskId}
                    task={task}
                    start={request.day}
                    anchorDay={request.anchorDay}
                    reason={request.reason}
                    onClose={close}
                />
            ) : null}
        </Dialog>
    );
}

function choiceOf(plan: DayPlan | null, index: number) {
    const count = plan?.proposals.length;
    const noGap = count === 0;
    const exhausted = !!count && index >= count - 1;
    return {
        proposal: plan?.proposals[index] ?? null,
        noGap,
        lastOfSeveral: exhausted && count > 1,
        noOther: !plan || exhausted || noGap,
    };
}

function ProposalView({
    proposal,
    zone,
    day,
    anchorDay,
    hours,
    busy,
    everyGapOn,
}: {
    proposal: Proposal;
    zone: string;
    day: LocalDate;
    anchorDay: LocalDate | null;
    hours: Required<DayHours>;
    busy: DayPlan["busy"] | undefined;
    everyGapOn: string | null;
}) {
    return (
        <>
            <p className="text-base font-medium text-twilight-text">{proposalLabel(proposal, zone)}</p>
            {anchorDay && day > anchorDay ? <p className="text-xs text-twilight-text-muted">After its day</p> : null}
            <MiniDay day={day} hours={hours} busy={busy ?? []} proposal={proposal} />
            {everyGapOn ? <p className="text-xs text-twilight-text-muted">That’s every gap on {everyGapOn}</p> : null}
        </>
    );
}

function NoGap({ minutes, dayName, reason }: { minutes: number; dayName: string; reason?: "no-gap" }) {
    return (
        <>
            <p className="text-base text-twilight-text">
                No {formatMinutes(minutes)} gap on {dayName}.
            </p>
            {reason === "no-gap" ? (
                <p className="text-xs text-twilight-text-muted">
                    Nothing was moved. Pick another day, or change how long it takes.
                </p>
            ) : null}
        </>
    );
}

function LengthChoice({
    plan,
    editing,
    onEditing,
    onPick,
}: {
    plan: DayPlan | null;
    editing: boolean;
    onEditing: (editing: boolean) => void;
    onPick: (minutes: number) => void;
}) {
    return (
        <div className="flex flex-col gap-1.5">
            <p className="text-xs text-twilight-text-muted">Takes {plan ? formatMinutes(plan.minutes) : ""}</p>
            {editing ? (
                <DurationChoices
                    reference={null}
                    pointsOnly
                    skipLabel="Cancel"
                    onSkip={() => onEditing(false)}
                    onPick={(value) => value.kind === "point" && onPick(value.minutes)}
                />
            ) : (
                <button
                    type="button"
                    onClick={() => onEditing(true)}
                    className="min-h-11 w-fit cursor-pointer rounded-full px-3 text-sm text-accent-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50"
                >
                    Change how long it takes
                </button>
            )}
        </div>
    );
}

function SheetBody({
    task,
    start,
    anchorDay,
    reason,
    onClose,
}: {
    task: Task;
    start: LocalDate;
    anchorDay: LocalDate | null;
    reason?: "no-gap";
    onClose: () => void;
}) {
    const zone = getUserZone();
    const find = useFindTime();
    const updateTask = useUpdateTask();
    const { data: settings } = useSettings();
    const hours = dayHoursOf(settings);
    const [day, setDay] = useState<LocalDate>(start);
    const [plan, setPlan] = useState<DayPlan | null>(null);
    const [index, setIndex] = useState(0);
    const [seen, setSeen] = useState<TimeOfDay[]>([]);
    const [placing, setPlacing] = useState(false);
    const [editingLength, setEditingLength] = useState(false);
    const [before] = useState(() => temporalOf(task));

    const requestPlan = useEffectEvent(
        (targetDay: LocalDate, taskId: string, durationEstimate: Task["durationEstimate"]) =>
            find.planFor({ ...task, id: taskId, durationEstimate }, targetDay),
    );

    useEffect(() => {
        let current = true;
        setPlan(null);
        void requestPlan(day, task.id, task.durationEstimate).then((next) => {
            if (current) {
                setPlan(next);
                setIndex(0);
                setSeen(next.proposals[0] ? [next.proposals[0].bucket] : []);
            }
        });
        return () => {
            current = false;
        };
    }, [day, task.durationEstimate, task.id]);

    const days = useMemo(() => Array.from({ length: DAYS_SHOWN }, (_, i) => addDays(today(), i)), []);
    const { proposal, noGap, lastOfSeveral, noOther } = choiceOf(plan, index);
    const dayName = formatInZone(atLocal(day, "12:00", zone), zone, { weekday: "short" });

    const onStripKey = (event: KeyboardEvent, i: number) => {
        const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
        if (!step) return;
        event.preventDefault();
        for (let j = i + step; j >= 0 && j < days.length; j += step) {
            if (!task.notBefore || days[j] >= task.notBefore) {
                setDay(days[j]);
                (event.currentTarget.parentElement?.children[j] as HTMLElement | undefined)?.focus();
                return;
            }
        }
    };

    const another = () => {
        if (!plan) return;
        const next = index + 1;
        setIndex(next);
        setSeen((current) => [...new Set([...current, plan.proposals[next].bucket])]);
    };

    const place = async () => {
        if (!proposal || placing) return;
        setPlacing(true);
        try {
            await find.write(task, proposal, seen);
            toastUndo(
                toastName(task.title, 40),
                () => void updateTask.mutateAsync({ id: task.id, ...before, findTime: { undo: true } }),
                {
                    description: proposalLabel(proposal, zone),
                },
            );
            onClose();
        } catch (error) {
            setPlacing(false);
            if (statusOf(error) === 409) {
                toastError(error, "Couldn't place it");
                setPlan(await find.planFor(task, day));
                setIndex(0);
            }
        }
    };

    const setLength = (minutes: number) => {
        updateTask.mutate({ id: task.id, durationEstimate: minutes });
        setEditingLength(false);
        toast.dismiss();
    };

    return (
        <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
            <DialogHeader>
                <DialogTitle>Find a time</DialogTitle>
                <p className="truncate text-sm text-twilight-text-soft">{task.title}</p>
            </DialogHeader>

            <div role="radiogroup" aria-label="Day" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
                {days.map((d, i) => {
                    const disabled = !!task.notBefore && d < task.notBefore;
                    const selected = d === day;
                    return (
                        <button
                            key={d}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            aria-label={formatInZone(atLocal(d, "12:00", zone), zone, {
                                weekday: "long",
                                month: "long",
                                day: "numeric",
                            })}
                            disabled={disabled}
                            tabIndex={selected ? 0 : -1}
                            onKeyDown={(event) => onStripKey(event, i)}
                            onClick={() => setDay(d)}
                            className={cn(
                                "flex min-h-11 min-w-11 shrink-0 cursor-pointer flex-col items-center justify-center rounded-2xl px-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50 disabled:cursor-default disabled:opacity-40",
                                selected
                                    ? "bg-accent-primary/20 text-twilight-text ring-1 ring-accent-primary/40"
                                    : "bg-twilight-surface/40 text-twilight-text-soft hover:bg-twilight-surface-hover/60",
                            )}
                        >
                            <span>{formatInZone(atLocal(d, "12:00", zone), zone, { weekday: "short" })}</span>
                            <span className="text-sm font-medium tabular-nums">{d.slice(8)}</span>
                        </button>
                    );
                })}
            </div>

            <div role="status" aria-live="polite" className="flex min-h-[5.5rem] flex-col gap-2">
                {!plan ? <p className="text-sm text-twilight-text-muted">Looking…</p> : null}
                {proposal ? (
                    <ProposalView
                        proposal={proposal}
                        zone={zone}
                        day={day}
                        anchorDay={anchorDay}
                        hours={hours}
                        busy={plan?.busy}
                        everyGapOn={lastOfSeveral ? dayName : null}
                    />
                ) : null}
                {noGap ? <NoGap minutes={plan!.minutes} dayName={dayName} reason={reason} /> : null}
            </div>

            {noGap || editingLength ? (
                <LengthChoice plan={plan} editing={editingLength} onEditing={setEditingLength} onPick={setLength} />
            ) : null}

            <DialogFooter>
                <Button variant="ghost" size="md" onClick={onClose}>
                    Cancel
                </Button>
                <Button variant="secondary" size="md" onClick={another} disabled={noOther}>
                    Another time
                </Button>
                <Button variant="cardPrimary" size="md" onClick={() => void place()} disabled={!proposal || placing}>
                    Place here
                </Button>
            </DialogFooter>
        </DialogContent>
    );
}
