import type { MutationOp } from "./offline-wal";
import { formatShortDate, formatWallTime } from "../utils/date-format";
import { appEntry } from "../app-links/catalog";
import { resolveWebsite } from "../../platform/app-links";

const quote = (text: string | undefined | null) =>
    text ? `“${text.length > 60 ? `${text.slice(0, 57)}…` : text}”` : "";
const LINK_KEYS = new Set(["linkedAppId", "linkedUrl", "expectedUpdatedAt"]);
const appChange = (payload: Record<string, unknown>): string | null => {
    if (
        !("linkedAppId" in payload || "linkedUrl" in payload) ||
        Object.keys(payload).some((key) => !LINK_KEYS.has(key))
    )
        return null;
    if (typeof payload.linkedAppId === "string") return `App: ${appEntry(payload.linkedAppId)?.label ?? "an app"}`;
    if (typeof payload.linkedUrl === "string")
        return `Website: ${resolveWebsite(payload.linkedUrl)?.label ?? "a website"}`;
    return "App removed";
};
const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

type TitleOf = (id: string) => string | undefined;
type Describers = { [K in MutationOp["type"]]: (op: Extract<MutationOp, { type: K }>, titleOf: TitleOf) => string };

const task = (titleOf: TitleOf, id: string) => quote(titleOf(id)) || "a task";

const DESCRIBERS: Describers = {
    create_task: (op) => `Add ${quote(op.payload.title)}`,
    update_task: (op, titleOf) => {
        const { state, scheduledStart, dueDate } = op.payload;
        const app = appChange(op.payload);
        if (app) return `${app} on ${task(titleOf, op.id)}`;
        if (state === "COMPLETE") return `Complete ${task(titleOf, op.id)}`;
        if (state === "ARCHIVED") return `Move ${task(titleOf, op.id)} to Trash`;
        if (state === "ACTIVE") return `Restore ${task(titleOf, op.id)}`;
        if (scheduledStart !== undefined || dueDate !== undefined) return `Reschedule ${task(titleOf, op.id)}`;
        return `Edit ${task(titleOf, op.id)}`;
    },
    delete_task: (op, titleOf) => `Delete ${task(titleOf, op.id)}`,
    reorder_task: (op, titleOf) => `Move ${task(titleOf, op.id)}`,
    duplicate_task: (op, titleOf) => `Copy ${task(titleOf, op.id)}`,
    batch_state: (op) => `Update ${plural(op.payload.taskIds.length, "task")}`,
    batch_reschedule: (op) => `Reschedule ${plural(op.payload.taskIds.length, "task")}`,
    batch_delete: (op) => `Delete ${plural(op.payload.taskIds.length, "task")}`,
    create_inbox: (op) => `Capture ${quote(op.payload.rawText)}`,
    update_inbox: () => "Edit a capture",
    delete_inbox: () => "Delete a capture",
    process_inbox_to_task: (op) => `Make ${quote(op.payload.title || op.payload.rawText)} a task`,
    unprocess_inbox: () => "Move a task back to Capture",
    create_inbox_section: (op) => `Add section ${quote(op.payload.name)}`,
    update_inbox_section: () => "Edit a Capture section",
    delete_inbox_section: () => "Delete a Capture section",
    create_habit: (op) => `Add routine ${quote(String(op.payload.title ?? ""))}`,
    update_habit: (op, titleOf) =>
        appChange(op.payload)
            ? `${appChange(op.payload)} on ${quote(titleOf(op.id)) || "a routine"}`
            : `Edit ${quote(titleOf(op.id)) || "a routine"}`,
    delete_habit: (op, titleOf) => `Delete ${quote(titleOf(op.id)) || "a routine"}`,
    resolve_habit: (op, titleOf) =>
        `Log ${quote(titleOf(op.id)) || "a routine"} for ${formatShortDate(op.payload.targetDate)}${op.payload.time ? ` at ${formatWallTime(op.payload.time)}` : ""}`,
    upsert_note: (op, titleOf) => `Edit the note on ${task(titleOf, op.taskId)}`,
    add_task_tag: (op, titleOf) => `Tag ${task(titleOf, op.id)}`,
    remove_task_tag: (op, titleOf) => `Untag ${task(titleOf, op.id)}`,
    create_subtask: (op) => `Add step ${quote(op.payload.title)}`,
    update_subtask: (op) => (op.payload.isComplete === undefined ? "Rename a step" : "Tick a step"),
    delete_subtask: () => "Delete a step",
    reorder_subtask: () => "Reorder steps",
    create_project: (op) => `Add list ${quote(op.payload.name)}`,
    update_project: () => "Edit a list",
    create_tag: (op) => `Add tag ${quote(op.payload.name)}`,
    update_tag: () => "Edit a tag",
    create_section: (op) => `Add section ${quote(op.payload.name)}`,
    update_section: () => "Edit a section",
};

export function describeChange(op: MutationOp, titleOf: TitleOf): string {
    const describe = DESCRIBERS[op.type] as ((op: MutationOp, titleOf: TitleOf) => string) | undefined;
    return describe ? describe(op, titleOf) : String(op.type);
}
