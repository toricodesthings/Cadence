import { unwrapResponse } from "../../lib/api/helpers";
import { cachedNextOrderIndex } from "../../lib/utils/order-index";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { Habit } from "@cadence/contracts/habit";
import type { TaskNote } from "@cadence/contracts/note";
import type { Task } from "@cadence/contracts/task";
import { queryKeys } from "../../lib/api/query-keys";
import { useApiClient } from "../auth/use-api-client";
import { useCreateTask } from "../tasks/use-create-task";
import { useCreateHabit } from "./use-create-habit";
import { taskCache } from "../tasks/optimistic-helpers";
import { habitCache } from "./optimistic-helpers";
import { scheduleKind, type ScheduleKind } from "@cadence/domain/task-temporal";
import { getTaskSeriesId } from "../../lib/utils/task/task-scheduling";
import { fromTimeValue, toTimeValue } from "../../lib/utils/date-format";
import { today as getToday } from "../../lib/utils/user-zone";
import type { LinkedAppId } from "@cadence/contracts/app-link";
import { APP_LINK_IDS } from "@cadence/contracts/constants";
import { parseWebsite } from "@cadence/contracts/website";
import { toastError } from "../../lib/utils/error-toast";

function appToCarry(
    stored: string | null | undefined,
    url: string | null | undefined,
): { ok: true; id: LinkedAppId | null; url: string | null } | { ok: false } {
    const website = url ? parseWebsite(url) : null;
    if (!stored) return { ok: true, id: null, url: website };
    const id = APP_LINK_IDS.find((known) => known === stored);
    if (id) return { ok: true, id, url: null };
    toastError(new Error("unknown app"), "Couldn't convert: this item's app needs a newer Cadence");
    return { ok: false };
}

export type RepeatKind = ScheduleKind;

export function getTaskRepeatKind(task: Pick<Task, "interactionMode">): RepeatKind {
    return scheduleKind(task);
}

const DEFAULT_BLOCK_MINUTES = 60;

export function useConvertRepeat() {
    const client = useApiClient();
    const queryClient = useQueryClient();
    const createTask = useCreateTask();
    const createHabit = useCreateHabit();

    const setTaskState = async (id: string, state: "ACTIVE" | "ARCHIVED") => {
        await unwrapResponse(await client.api.tasks[":id"].$patch({ param: { id }, json: { state } }));
    };
    const setHabitArchived = async (id: string, archived: boolean) => {
        await unwrapResponse(await client.api.habits[":id"].$patch({ param: { id }, json: { archived } }));
    };
    const settle = () => {
        void taskCache.invalidate(queryClient);
        void habitCache.invalidate(queryClient);
    };

    const undo = (restore: () => Promise<void>) =>
        void restore()
            .catch((error: unknown) => toastError(error, "Couldn’t undo that"))
            .finally(settle);

    const taskToRoutine = async (task: Task) => {
        if (!task.recurrenceRule) return;
        const app = appToCarry(task.linkedAppId, task.linkedUrl);
        if (!app.ok) return;
        const taskId = getTaskSeriesId(task);
        const noteBody = queryClient.getQueryData<TaskNote>(queryKeys.notes.detail(taskId))?.body ?? null;
        const habit = await createHabit.mutateAsync({
            title: task.title,
            recurrenceRule: task.recurrenceRule,
            targetTime: task.scheduledStart ? toTimeValue(task.scheduledStart) : null,
            notes: noteBody,
            projectId: task.projectId,
            tagIds: task.tagIds ?? [],
            linkedAppId: app.id,
            linkedUrl: app.url,
        });
        await setTaskState(taskId, "ARCHIVED").finally(settle);
        toast.success("Now a routine", {
            description: "Missed days let go instead of carrying over.",
            action: {
                label: "Undo",
                onClick: () =>
                    undo(async () => {
                        await setTaskState(taskId, "ACTIVE");
                        if (habit?.id)
                            await unwrapResponse(await client.api.habits[":id"].$delete({ param: { id: habit.id } }));
                    }),
            },
        });
    };

    const routineToTask = async (habit: Habit, kind: "fixed" | "task") => {
        const app = appToCarry(habit.linkedAppId, habit.linkedUrl);
        if (!app.ok) return;
        const today = getToday();
        const timing = habit.targetTime
            ? (() => {
                  const start = fromTimeValue(today, habit.targetTime);
                  return {
                      scheduledStart: start,
                      scheduledEnd: new Date(Date.parse(start) + DEFAULT_BLOCK_MINUTES * 60_000).toISOString(),
                  };
              })()
            : { dueDate: today };
        const task = await createTask.mutateAsync({
            title: habit.title,
            orderIndex: cachedNextOrderIndex(queryClient),
            recurrenceRule: habit.recurrenceRule,
            interactionMode: kind === "fixed" ? "timetable" : "task",
            note: habit.notes ?? null,
            projectId: habit.projectId,
            tagIds: habit.tagIds ?? [],
            linkedAppId: app.id,
            linkedUrl: app.url,
            ...timing,
        });
        await setHabitArchived(habit.id, true).finally(settle);
        toast.success(kind === "fixed" ? "Now fixed" : "Now a task", {
            description: kind === "fixed" ? "It holds its time, no check-off." : "Missed days carry over until done.",
            action: {
                label: "Undo",
                onClick: () =>
                    undo(async () => {
                        await setHabitArchived(habit.id, false);
                        if (task?.id) await setTaskState(task.id, "ARCHIVED");
                    }),
            },
        });
    };

    return {
        taskToRoutine,
        routineToTask,
        isPending: createTask.isPending || createHabit.isPending,
    };
}
