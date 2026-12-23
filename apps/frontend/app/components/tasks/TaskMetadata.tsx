import type { Task } from "@cadence/contracts/task";
import { CreatedBy } from "../sharing/CreatedBy";

export function TaskMetadata({ task, format }: { task: Task; format: (instant: Task["createdAt"]) => string }) {
    return (
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 px-1">
            <CreatedBy task={task} />
            <CreatedBy task={task} verb="Edited" />
            <p className="text-xs leading-relaxed text-twilight-text-muted" aria-label="Task metadata">
                Created {format(task.createdAt)}
                {task.updatedAt !== task.createdAt && <> · Updated {format(task.updatedAt)}</>}
            </p>
        </div>
    );
}
