import { useMemo } from "react";
import { useAuthState } from "../auth/use-auth-state";
import { useHabitsRange } from "./use-habits";
import type { Task } from "@cadence/contracts/task";
import type { Habit } from "@cadence/contracts/habit";
import { parseVirtualHabitId, routineTimeOn, timeMarksOn } from "@cadence/domain/repeats";
import { isRoutineActiveForCallerOn } from "@cadence/domain/routine-turns";
import type { LocalDate } from "@cadence/domain/time";
import { fromTimeValue } from "../../lib/utils/date-format";
import { getUserZone, today } from "../../lib/utils/user-zone";

export { parseVirtualHabitId };
export type VirtualHabitTask = Task & { habitEmoji?: string | null; habitColor?: string | null };

function turnHolderOn(habit: Habit, day: LocalDate) {
    return habit.days?.[day]?.turn ?? habit.today?.turn ?? null;
}

export function useVirtualHabitTasks(options: { start: LocalDate; end: LocalDate; enabled: boolean }): Task[] {
    const { data: rawHabits = [] } = useHabitsRange(options);
    const { session } = useAuthState();
    const me = session?.user.id;

    return useMemo<Task[]>(() => {
        return rawHabits
            .filter((h) => h.access !== "view")
            .flatMap(
                (h) =>
                    h.logs?.flatMap((l) => {
                        if (
                            !isRoutineActiveForCallerOn(
                                { ...h, turnHolder: turnHolderOn(h, l.targetDate) },
                                l.targetDate,
                                today(),
                                me,
                                getUserZone(),
                            )
                        )
                            return [];
                        const marks = h.times?.length ? timeMarksOn(h.times, l) : null;
                        const slots = marks
                            ? h
                                  .times!.filter((t) => marks[t]?.status !== "SKIPPED")
                                  .map((t) => ({
                                      time: t,
                                      complete: marks[t]?.status === "COMPLETED",
                                      suffix: `--${t}`,
                                  }))
                            : l.status === "SKIPPED"
                              ? []
                              : [
                                    {
                                        time: routineTimeOn(h, l.targetDate),
                                        complete: l.status === "COMPLETED",
                                        suffix: "",
                                    },
                                ];
                        return slots.map(
                            ({ time, complete, suffix }) =>
                                ({
                                    id: `habit-${h.id}--${l.targetDate}${suffix}`,
                                    userId: h.userId,
                                    projectId: h.projectId ?? null,
                                    title: h.title,
                                    state: complete ? "COMPLETE" : "ACTIVE",
                                    orderIndex: 0,
                                    dueDate: time ? null : l.targetDate,
                                    endDate: null,
                                    scheduledStart: time ? fromTimeValue(l.targetDate, time) : null,
                                    scheduledEnd: null,
                                    zone: time ? getUserZone() : null,
                                    durationEstimate: 30,
                                    interactionMode: "task",
                                    completedAt: null,
                                    effort: null,
                                    tagIds: [],
                                    createdAt: h.createdAt,
                                    updatedAt: h.updatedAt,
                                    priority: 0,
                                    isPinned: false,
                                    reminderAt: null,
                                    reminderSilenced: !h.reminderEnabled,
                                    recurrenceRule: h.recurrenceRule,
                                    isHabit: true,
                                    habitEmoji: h.emoji,
                                    habitColor: h.colorAccent,
                                }) as VirtualHabitTask,
                        );
                    }) || [],
            );
    }, [rawHabits, me]);
}
