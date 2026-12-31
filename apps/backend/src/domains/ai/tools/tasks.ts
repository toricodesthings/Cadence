import { showShared } from "./shared-guard";
import { createSearchIndex } from "@cadence/search";
import { didYouMean } from "../../decisions/did-you-mean";
import { tool } from "ai";
import { z } from "zod";
import { and, asc, desc, eq, exists, gte, inArray, isNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { savedFocusViews, tasks, subtasks, taskNotes, taskTags, tags } from "../../../db/schema";
import { memberView } from "../../../db/schema/columns";
import type { Env } from "../../../types/env";
import { clampLimit, fenceUntrusted, readUserSettings, toolRunner, type AgentContext } from "./runtime";
import { toMinimalTask, toMinimalSubtask, toMinimalTag, resolveDueWindow } from "./projections";
import {
    NOTE_READ_LIMIT,
    offsetSchema,
    subtaskEditSchema,
    taskDraftSchema,
    taskPatchSchema,
    searchWords,
} from "./drafts";
import { taskDay } from "@cadence/domain/task-recurrence";
import { hasPassed, hasTaskTemporalMutation } from "@cadence/domain/task-temporal";
import { addDays, type LocalDate } from "@cadence/domain/time";
import { AppError, throwIfNotFound } from "../../../platform/errors";
import { approvalFor } from "../safety/approval";
import type { Tx } from "../../../types/db";
import {
    assertStaysInList,
    createTasks,
    deleteTasks,
    dropTaskLearningRows,
    duplicateTask,
    moveTaskToSharedList,
    reorderTasks,
    rescheduleTasks,
    setTaskState,
    updateTasks,
    upsertPersonalReminder,
    withTagIds,
} from "../../tasks/tasks.service";
import { buildTaskWhereClause, hasNoDay, inDayWindow, onOrBefore } from "../../tasks/tasks.service";
import { toTask, overlayPersonalReminders } from "../../tasks/tasks.service";
import { findOrCreateTags } from "../../tags/tags.service";
import { processCapture } from "../../inbox/inbox.service";
import { editSubtasks } from "../../subtasks/subtasks.service";
import { writeNote } from "../../notes/notes.service";
import { hydrateFocusView } from "../../settings/focus-presets";
import {
    assertListRoom,
    listAccess,
    requireEdit,
    taskAccess,
    tasksByOwner,
    type ListAccess,
} from "../../../platform/list-access";
import type { LiveChange } from "@cadence/contracts/live";
import { batchTaskIdsSchema, OPEN_TASK_STATES, taskStateSchema, waitingOnSchema } from "@cadence/contracts/task";
import { readFocusView } from "./focus-views";
import { taskSearch, taskSearchColumns, taskPlaceColumns } from "../../tasks/task-search.service";
import { effortGuesses, taskHints } from "../memory/task-hints";
import { suggestEffortGuess } from "../../decisions/effort-guess";
import { checkSaid } from "./said";
import {
    assertTasksNotStale,
    recordSeenSharedTasks,
    scopeLiveBroadcasts,
    sharedCreateDuplicates,
    sharedListPeople,
    sharedTaskMeta,
} from "./shared-guard";

function rankBySearch<
    T extends {
        id: string;
        title: string;
        listName: string | null;
        sectionName: string | null;
        notes?: string | null;
        subtasks?: string | null;
        tags?: string | null;
    },
>(candidates: T[], query: string, keepOrder: boolean): T[] {
    const hits = createSearchIndex(
        candidates.map((row) => ({
            id: row.id,
            title: row.title,
            list: row.listName ?? "",
            section: row.sectionName ?? "",
            notes: row.notes ?? "",
            subtasks: row.subtasks ?? "",
            tags: row.tags ?? "",
        })),
    ).search(query);
    const scores = new Map(hits.map((hit) => [hit.id, hit.score]));
    const rows = candidates.filter((row) => scores.has(row.id));
    if (!keepOrder) rows.sort((a, b) => scores.get(b.id)! - scores.get(a.id)!);
    return rows;
}

export const taskCoreColumns = {
    ...taskPlaceColumns,
    id: tasks.id,
    userId: tasks.userId,
    title: tasks.title,
    state: tasks.state,
    dueDate: tasks.dueDate,
    endDate: tasks.endDate,
    scheduledStart: tasks.scheduledStart,
    scheduledEnd: tasks.scheduledEnd,
    durationEstimate: tasks.durationEstimate,
    priority: tasks.priority,
    effort: tasks.effort,
    effortGuess: tasks.effortGuess,
    effortGuessSource: tasks.effortGuessSource,
    projectId: tasks.projectId,
    sectionId: tasks.sectionId,
    waitingOn: tasks.waitingOn,
    interactionMode: tasks.interactionMode,
    recurrenceRule: tasks.recurrenceRule,
    isPinned: tasks.isPinned,
    reminderAt: tasks.reminderAt,
    reminderSilenced: tasks.reminderSilenced,
    createdBy: tasks.createdBy,
    takenBy: tasks.takenBy,
    updatedAt: tasks.updatedAt,
} as const;

const minimalTaskColumns = {
    ...taskCoreColumns,
    waitingReminder: tasks.waitingReminder,
    notBefore: tasks.notBefore,
} as const;

const daySql = (zone: string) =>
    sql`(CASE WHEN ${tasks.scheduledStart} IS NOT NULL THEN (${tasks.scheduledStart} AT TIME ZONE ${zone})::date ELSE ${tasks.dueDate} END)`;

const applyPersonalReminders = async (tx: Tx, userId: string, ids: string[], reminderAt: string | null) => {
    for (const id of ids) await upsertPersonalReminder(tx, userId, id, { reminderAt });
};

const buildTaskPatch = (
    fields: Record<string, unknown>,
    extra: { checkInAt?: string | null; hideUntil?: string | null; fixed?: boolean },
) => ({
    ...fields,
    ...(extra.checkInAt !== undefined && { waitingReminder: extra.checkInAt }),
    ...(extra.hideUntil !== undefined && { notBefore: extra.hideUntil }),
    ...(extra.fixed !== undefined && {
        interactionMode: extra.fixed ? ("timetable" as const) : ("task" as const),
    }),
});

const listFilters = (args: {
    state?: Parameters<typeof buildTaskWhereClause>[1]["state"];
    projectId?: string;
    pinned?: boolean;
    noDate?: boolean;
    missingStructure?: boolean;
}) => ({
    state: args.state,
    projectId: args.projectId,
    isPinned: args.pinned || undefined,
    hasNoDate: args.missingStructure || args.noDate || undefined,
    hasNoProject: args.missingStructure || undefined,
});

type TaskDraftEntry = z.infer<typeof taskDraftSchema> & { inboxItemId?: string };
type DraftSource = {
    draft: Omit<TaskDraftEntry, "fromImage" | "said" | "tagNames" | "hideUntil" | "tagIds" | "inboxItemId"> & {
        effortOrigin?: "manual";
    };
    allTagIds: string[];
    hideUntil: TaskDraftEntry["hideUntil"];
    destAccess: ListAccess | undefined;
    changes: LiveChange[];
};
type CreatedTask = { taskId: string; title: string; subtaskIds?: string[]; inboxItemId?: string };
type Placement = Parameters<typeof reorderTasks>[3];
type TaskPatch = z.infer<typeof taskPatchSchema>;

const sameTitleRefusal = (dupes: Awaited<ReturnType<typeof sharedCreateDuplicates>>) => ({
    result: {
        created: [],
        placed: [],
        sameTitle: dupes,
        note: "Nothing created: an open task with this title already exists in the shared list. Ask if they still want to add another, or call again with sameTitleOk: true.",
    },
    id: dupes[0].id,
});

const isShared = (access: ListAccess | null | undefined): access is ListAccess =>
    !!access && access.audience.length > 1;

async function draftAccesses(tx: Tx, userId: string, drafts: TaskDraftEntry[]) {
    const accessByList = new Map<string, ListAccess>();
    for (const d of drafts) {
        if (d.projectId && !accessByList.has(d.projectId)) {
            const access = await listAccess(tx, userId, d.projectId);
            requireEdit(access);
            if (access.audience.length > 1) await assertListRoom(tx, access.listId);
            accessByList.set(d.projectId, access);
        }
    }
    return accessByList;
}

async function placedBetween(
    tx: Tx,
    userId: string,
    byList: Map<string | null, string[]>,
    accessByList: Map<string, ListAccess>,
    placement: Placement,
) {
    const ownerOf = (projectId: string | null) =>
        (projectId ? accessByList.get(projectId)?.ownerId : undefined) ?? userId;
    for (const [projectId, ids] of byList) await reorderTasks(tx, ownerOf(projectId), ids, placement);
    const placed = [];
    for (const [projectId, ids] of byList) {
        const rows = await tx
            .select({ id: tasks.id, title: tasks.title })
            .from(tasks)
            .where(
                and(
                    eq(tasks.userId, ownerOf(projectId)),
                    projectId ? eq(tasks.projectId, projectId) : isNull(tasks.projectId),
                    inArray(tasks.state, OPEN_TASK_STATES),
                ),
            )
            .orderBy(asc(tasks.orderIndex), asc(tasks.id));
        const first = rows.findIndex((row) => row.id === ids[0]);
        const last = rows.findIndex((row) => row.id === ids.at(-1));
        placed.push({
            projectId,
            after: rows[first - 1]?.title ?? null,
            before: rows[last + 1]?.title ?? null,
        });
    }
    return placed;
}

async function editableSources(tx: Tx, userId: string, taskIds: string[]) {
    const groups = await tasksByOwner(tx, userId, taskIds);
    const accessByTask = new Map<string, { ownerId: string; access: ListAccess | null }>();
    for (const group of groups) {
        requireEdit(group.access);
        if (isShared(group.access)) await assertListRoom(tx, group.access.listId);
        const ownerId = group.access?.ownerId ?? userId;
        for (const id of group.ids) accessByTask.set(id, { ownerId, access: group.access });
    }
    return { groups, accessByTask };
}

async function copyTask(tx: Tx, ownerId: string, source: { taskId: string; title?: string; targetDate?: string }) {
    const copy = await duplicateTask(tx, ownerId, source.taskId, source.title);
    if (!source.targetDate) return copy;
    const [moved] = await rescheduleTasks(tx, ownerId, { taskIds: [copy.id], date: source.targetDate });
    return moved ? toTask(moved, copy.tagIds) : copy;
}

const changesNothing = (fields: object, patch: TaskPatch) =>
    [
        ...Object.values(fields),
        patch.checkInAt,
        patch.hideUntil,
        patch.fixed,
        patch.note,
        patch.appendNote,
        patch.addTagNames?.length || undefined,
        patch.removeTagNames?.length || undefined,
        patch.addTagIds?.length || undefined,
        patch.removeTagIds?.length || undefined,
    ].every((v) => v === undefined);

interface TaskEdit {
    fields: Record<string, unknown> & {
        reminderAt?: string | null;
        projectId?: string | null;
        sectionId?: string | null;
    };
    extra: { checkInAt?: string | null; hideUntil?: string | null; fixed?: boolean };
    note?: string;
    appendNote?: string;
    destAccess: ListAccess | null;
    tags: { addTagIds: string[]; removeTagIds: string[]; tagOwnerId: string };
}

type EditedRows = Awaited<ReturnType<typeof updateTasks>>;
type OwnerGroup = Awaited<ReturnType<typeof tasksByOwner>>[number];

const changesTask = (shared: object, { extra, note, appendNote }: TaskEdit) =>
    Object.keys(shared).length > 0 ||
    extra.checkInAt !== undefined ||
    extra.hideUntil !== undefined ||
    extra.fixed !== undefined ||
    note !== undefined ||
    Boolean(appendNote);

async function editAsGuest(
    tx: Tx,
    userId: string,
    ownerId: string,
    group: OwnerGroup,
    edit: TaskEdit,
): Promise<EditedRows> {
    const { reminderAt, ...shared } = edit.fields;
    if (reminderAt !== undefined && !changesTask(shared, edit)) {
        await applyPersonalReminders(tx, userId, group.ids, reminderAt);
        if (edit.tags.addTagIds.length || edit.tags.removeTagIds.length) {
            await updateTasks(tx, ownerId, { taskIds: group.ids, patch: {}, ...edit.tags });
        }
        return tx.select().from(tasks).where(inArray(tasks.id, group.ids));
    }
    requireEdit(group.access);
    assertStaysInList(true, group.access, edit.fields.projectId);
    const rows = await updateTasks(tx, ownerId, {
        taskIds: group.ids,
        patch: buildTaskPatch(shared, edit.extra),
        ...edit.tags,
    });
    if (reminderAt !== undefined) await applyPersonalReminders(tx, userId, group.ids, reminderAt);
    return rows;
}

async function moveIntoList(
    tx: Tx,
    userId: string,
    taskIds: string[],
    destAccess: ListAccess,
    edit: TaskEdit,
): Promise<EditedRows> {
    const { reminderAt, projectId: _p, sectionId: _s, ...remaining } = edit.fields;
    await assertListRoom(tx, destAccess.listId, taskIds);
    for (const id of taskIds)
        throwIfNotFound(
            await moveTaskToSharedList(tx, id, destAccess.listId, edit.fields.sectionId ?? null),
            "Task or list",
        );
    const rows = await updateTasks(tx, destAccess.ownerId, {
        taskIds,
        patch: buildTaskPatch(remaining, edit.extra),
        ...edit.tags,
    });
    if (reminderAt !== undefined) await applyPersonalReminders(tx, userId, taskIds, reminderAt);
    return rows;
}

async function editAsOwner(tx: Tx, userId: string, group: OwnerGroup, edit: TaskEdit): Promise<EditedRows> {
    requireEdit(group.access);
    const { destAccess } = edit;
    if (destAccess && destAccess.ownerId !== userId) return moveIntoList(tx, userId, group.ids, destAccess, edit);
    if (isShared(destAccess)) {
        await assertListRoom(tx, destAccess.listId, group.ids);
        for (const id of group.ids) await dropTaskLearningRows(tx, userId, id);
    }
    return updateTasks(tx, userId, {
        taskIds: group.ids,
        patch: buildTaskPatch(edit.fields, edit.extra),
        ...edit.tags,
    });
}

function editGroup(tx: Tx, userId: string, group: OwnerGroup, edit: TaskEdit) {
    const ownerId = group.access?.ownerId ?? userId;
    return ownerId !== userId ? editAsGuest(tx, userId, ownerId, group, edit) : editAsOwner(tx, userId, group, edit);
}

async function destinationAccess(tx: Tx, userId: string, projectId: string | null | undefined) {
    const access = projectId ? await listAccess(tx, userId, projectId) : null;
    if (access) requireEdit(access);
    return access;
}

function viewLimits(view: NonNullable<ReturnType<typeof readFocusView>>) {
    const limits: (SQL | undefined)[] = [];
    if (view.priorityMin !== null) limits.push(gte(tasks.priority, view.priorityMin));
    if (view.effortMin !== null) limits.push(or(isNull(tasks.effort), gte(tasks.effort, view.effortMin)));
    if (view.effortMax !== null) limits.push(or(isNull(tasks.effort), lte(tasks.effort, view.effortMax)));
    if (view.durationMaxMinutes !== null) limits.push(lte(tasks.durationEstimate, view.durationMaxMinutes));
    return limits;
}

async function taskLive(tx: Tx, accesses: (ListAccess | null)[], rows: Awaited<ReturnType<typeof updateTasks>>) {
    const sharedAccesses = accesses.filter((a) => a && a.audience.length > 1);
    if (!sharedAccesses.length) return [];
    const changes: LiveChange[] = (await withTagIds(tx, rows)).map((task) => ({ type: "task" as const, task }));
    return scopeLiveBroadcasts(sharedAccesses, changes);
}

async function editableGroups(tx: Tx, userId: string, taskIds: string[]) {
    const groups = await tasksByOwner(tx, userId, taskIds);
    for (const group of groups) requireEdit(group.access);
    return groups;
}

export const taskTools = (env: Env, userId: string, ctx: AgentContext) => {
    const track = ctx.waitUntil ?? (() => {});
    const run = toolRunner(env, userId, ctx);
    const write = run.write;
    const noteLimit = ctx.rawNotes ? Infinity : NOTE_READ_LIMIT;
    const noteView = (noteText: string, version: number) => {
        const shown = noteText.slice(0, noteLimit);
        return {
            text: shown && fenceUntrusted(ctx, "note", shown),
            ...(ctx.rawNotes && { source: "user-content" as const }),
            truncated: noteText.length > noteLimit,
            version,
        };
    };
    const zone = ctx.timezone;
    const day = daySql(zone);
    const weekStartsOn = ctx.weekStart === "Monday" ? "Monday" : "Sunday";
    const dayRange = (from: LocalDate | undefined, to: LocalDate) =>
        and(isNull(tasks.recurrenceRule), from ? inDayWindow(from, to, zone) : onOrBefore(to, zone));
    const narrowingFilters = (args: {
        dueWindow?: Parameters<typeof resolveDueWindow>[0];
        from?: LocalDate;
        to?: LocalDate;
        sectionId?: string;
        noSection?: boolean;
        tagId?: string;
        minPriority?: number;
    }) => {
        const conditions: (SQL | undefined)[] = [];
        if (args.dueWindow) {
            const window = resolveDueWindow(args.dueWindow, ctx.today, weekStartsOn);
            conditions.push(dayRange(window.from, window.to));
        }
        if (args.from || args.to) conditions.push(dayRange(args.from, args.to ?? "2999-12-31"));
        if (args.sectionId) conditions.push(eq(tasks.sectionId, args.sectionId));
        else if (args.noSection) conditions.push(isNull(tasks.sectionId));
        if (args.tagId) conditions.push(hasAnyTag([args.tagId]));
        if (args.minPriority) conditions.push(gte(tasks.priority, args.minPriority));
        return conditions;
    };

    async function viewFilters(
        tx: Tx,
        args: { focusViewId?: string; state?: unknown; sort?: "priority" | "list" | "date" },
    ) {
        const openOnly = inArray(tasks.state, OPEN_TASK_STATES);
        if (!args.focusViewId) {
            return { view: undefined, sort: args.sort, conditions: args.state ? [] : [openOnly] };
        }
        const applied = await focusViewConditions(tx, args.focusViewId);
        const unstated = !args.state && !applied.hasStates;
        return {
            view: { name: applied.name },
            sort: args.sort ?? applied.sort,
            conditions: unstated ? [...applied.conditions, openOnly] : applied.conditions,
        };
    }

    return {
        get_tasks: tool({
            description:
                "The user's tasks, open ones (Active and Waiting) unless a state is given. Filters combine: words, list, section, tag, state, priority, due window (overdue, today, this week, this month) or a day range. " +
                "When a query finds nothing, possibleMatch may name the task they probably meant: offer it as a guess, never act on it unasked. " +
                "Leaves out Fixed blocks and the days of repeating series (see get_schedule_window). Rows carry their tag names. Pages with offset: more:true and nextOffset when there's more.",
            inputSchema: z
                .object({
                    query: searchWords
                        .optional()
                        .describe(
                            "Words for ONE task: ALL must match its title, note, list, section, subtask or tag. Word forms match; numbers/versions/codes stay exact. Search separate tasks separately.",
                        ),
                    state: taskStateSchema.optional().describe("ARCHIVED = Trash."),
                    dueWindow: z
                        .enum(["overdue", "today", "this_week", "this_month"])
                        .optional()
                        .describe("Local-day window; overdue = dated before today."),
                    from: z.iso.date().optional().describe("Dated on or after this local day."),
                    to: z.iso.date().optional().describe("Dated on or before this local day."),
                    noDate: z.boolean().optional().describe("Only tasks with no date."),
                    projectId: z.uuid().optional().describe("One list only."),
                    sectionId: z.uuid().optional().describe("One section."),
                    noSection: z.boolean().optional().describe("Only tasks in no section (with projectId)."),
                    tagId: z.uuid().optional().describe("Only tasks with this tag."),
                    minPriority: z
                        .number()
                        .int()
                        .min(1)
                        .max(4)
                        .optional()
                        .describe("At least this priority (3 = high and urgent)."),
                    pinned: z.boolean().optional().describe("Only pinned tasks."),
                    missingStructure: z.boolean().optional().describe("Only tasks with no date and no list."),
                    focusViewId: z.uuid().optional().describe("Apply a saved focus view's filters (get_focus_views)."),
                    sort: z
                        .enum(["priority", "list", "date"])
                        .optional()
                        .describe(
                            "Search relevance by default; otherwise priority · list = the list's own order (pinned first) · date = soonest first, undated last.",
                        ),
                    offset: offsetSchema,
                    limit: z.number().int().min(1).max(50).default(20),
                    details: z
                        .boolean()
                        .optional()
                        .describe("Also each task's note and subtasks (at most 10 tasks a page)."),
                })
                .refine((v) => !v.noSection || v.projectId, "noSection needs projectId"),
            execute: async (args) => {
                const limit = args.details ? Math.min(clampLimit(args.limit), 10) : clampLimit(args.limit);
                const offset = args.offset ?? 0;
                let suggestionScope: SQL | undefined;
                const result = await run.read("get_tasks", async (tx) => {
                    const conditions: (SQL | undefined)[] = [
                        ...buildTaskWhereClause(userId, listFilters(args), zone, { shared: true }),
                        ne(tasks.interactionMode, "timetable"),
                    ];
                    const { view, sort, ...viewed } = await viewFilters(tx, args);
                    conditions.push(...viewed.conditions);
                    conditions.push(...narrowingFilters(args));
                    if (args.query) {
                        const search = taskSearch(args.query, Object.values(taskPlaceColumns));
                        suggestionScope = and(...conditions, search.identifiers);
                        conditions.push(search.condition);
                    }

                    const order = {
                        priority: [desc(tasks.priority), desc(tasks.createdAt)],
                        list: [desc(tasks.isPinned), asc(tasks.orderIndex)],
                        date: [sql`${day} asc nulls last`, sql`${tasks.scheduledStart} asc nulls first`],
                    }[sort ?? "priority"];
                    const selection = tx
                        .select({ ...minimalTaskColumns, ...(args.query ? taskSearchColumns : {}) })
                        .from(tasks)
                        .where(and(...conditions))
                        .orderBy(...order, asc(tasks.id));
                    const rows = args.query
                        ? rankBySearch(await selection, args.query, !!sort).slice(offset, offset + limit + 1)
                        : await selection.limit(limit + 1).offset(offset);
                    const { shown, peopleMap } = await showShared(ctx, tx, userId, rows.slice(0, limit));
                    const tagNames = await tagNamesFor(
                        tx,
                        shown.map((row) => row.id),
                    );
                    const hints = await taskHints(tx, userId, shown, ctx.today);
                    const details = args.details
                        ? await detailsFor(
                              tx,
                              shown.map((row) => row.id),
                          )
                        : undefined;
                    const more = rows.length > limit;
                    return {
                        ...(view && { view }),
                        tasks: shown.map((row) => ({
                            ...toMinimalTask(
                                { ...row, tagNames: tagNames.get(row.id), ...sharedTaskMeta(peopleMap, row) },
                                ctx.timezone,
                                hints.get(row.id),
                            ),
                            ...details?.get(row.id),
                        })),
                        count: shown.length,
                        ...(more && { more, nextOffset: offset + limit }),
                    };
                });
                if (args.query && offset === 0 && "count" in result && result.count === 0) {
                    const match = await didYouMean(env, userId, args.query, "assistant_search", suggestionScope);
                    if (match) return { ...result, possibleMatch: { id: match.id, title: match.title } };
                }
                return result;
            },
        }),

        get_task_detail: tool({
            description:
                `One task with its subtasks, tags and note. The note shows its first ${NOTE_READ_LIMIT} characters ` +
                "(truncated:true when longer) and a version to pass back when changing it.",
            inputSchema: z.object({
                taskId: z.uuid(),
            }),
            execute: async ({ taskId }) =>
                run.read("get_task_detail", async (tx) => {
                    const [raw] = await tx
                        .select({ ...minimalTaskColumns })
                        .from(tasks)
                        .where(
                            and(
                                eq(tasks.id, taskId),
                                or(eq(tasks.userId, userId), inArray(tasks.projectId, memberView)),
                            ),
                        )
                        .limit(1);
                    throwIfNotFound(raw && !hasPassed(raw, ctx.currentDate, ctx.timezone) ? raw : null, "Task");
                    const [row] = await overlayPersonalReminders(tx, userId, [raw]);
                    const peopleMap = await sharedListPeople(tx, [row.projectId]);
                    recordSeenSharedTasks(ctx, [row], peopleMap);

                    const subs = await tx
                        .select({
                            id: subtasks.id,
                            title: subtasks.title,
                            isComplete: subtasks.isComplete,
                        })
                        .from(subtasks)
                        .where(eq(subtasks.taskId, taskId))
                        .orderBy(subtasks.orderIndex)
                        .limit(50);

                    const tagRows = await tx
                        .select({ id: tags.id, name: tags.name, color: tags.color })
                        .from(taskTags)
                        .innerJoin(tags, eq(taskTags.tagId, tags.id))
                        .where(eq(taskTags.taskId, taskId))
                        .limit(50);

                    const [noteRow] = await tx
                        .select({ body: taskNotes.body, version: taskNotes.version })
                        .from(taskNotes)
                        .where(eq(taskNotes.taskId, taskId))
                        .limit(1);

                    return {
                        task: toMinimalTask(
                            { ...row, ...sharedTaskMeta(peopleMap, row) },
                            ctx.timezone,
                            (await taskHints(tx, userId, [row], ctx.today)).get(row.id),
                        ),
                        subtasks: subs.map(toMinimalSubtask),
                        tags: tagRows.map(toMinimalTag),
                        note: noteView(noteRow?.body ?? "", noteRow?.version ?? 0),
                    };
                }),
        }),

        create_tasks: tool({
            description:
                "Creates 1–20 tasks, each with optional checklist steps, tags (by id or name), a note, a reminder and a hide-until day. " +
                "With inboxItemId the task is made from that capture, which leaves Capture (no date given = no date). " +
                "They land in the order given, at the end of their list (or the top, per the user's setting); to/beforeTaskId/afterTaskId place them elsewhere in one list. " +
                "Returns each taskId and its subtaskIds, and placed: each list's open tasks just after and before the batch. Never for a task that already exists: use update_tasks.",
            inputSchema: z
                .object({
                    tasks: z
                        .array(
                            taskDraftSchema
                                .extend({
                                    inboxItemId: z
                                        .uuid()
                                        .optional()
                                        .describe(
                                            "The capture this task is made from. A reminder and a hide-until day carry over; a capture can't become a Fixed block.",
                                        ),
                                })
                                .refine(
                                    (d) => !d.inboxItemId || !d.fixed,
                                    "A task from a capture can't be a Fixed block",
                                ),
                        )
                        .min(1)
                        .max(20),
                    to: z
                        .enum(["top", "bottom"])
                        .optional()
                        .describe("Put the new tasks at the top or bottom of their list."),
                    beforeTaskId: z
                        .uuid()
                        .optional()
                        .describe("Put them right before this open task in the same list."),
                    afterTaskId: z.uuid().optional().describe("Put them right after this open task in the same list."),
                    sameTitleOk: z
                        .boolean()
                        .optional()
                        .describe(
                            "Set true when adding a task to a shared list even though an open task with the same title already exists there.",
                        ),
                })
                .refine(
                    (v) => [v.to, v.beforeTaskId, v.afterTaskId].filter(Boolean).length <= 1,
                    "Send at most one of to, beforeTaskId or afterTaskId",
                )
                .refine(
                    (v) =>
                        !(v.to || v.beforeTaskId || v.afterTaskId) ||
                        v.tasks.every((d) => (d.projectId ?? null) === (v.tasks[0].projectId ?? null)),
                    "Placing them needs every task in one list",
                ),
            execute: async ({ tasks: drafts, to, beforeTaskId, afterTaskId, sameTitleOk }, { toolCallId }) => {
                const result = await write<{
                    created: CreatedTask[];
                    placed: { projectId: string | null; after: string | null; before: string | null }[];
                    ignored?: string[];
                    sameTitle?: { id: string; title: string; projectId: string; createdBy?: string }[];
                    note?: string;
                }>("create_tasks", toolCallId, async (tx) => {
                    if (!sameTitleOk) {
                        const dupes = await sharedCreateDuplicates(tx, drafts);
                        if (dupes.length) return sameTitleRefusal(dupes);
                    }
                    const accessByList = await draftAccesses(tx, userId, drafts);
                    const named = await tagIdsByName(
                        tx,
                        drafts.flatMap((draft) => draft.tagNames ?? []),
                    );
                    const read = drafts.map((entry) => readDraft(entry, named, accessByList));
                    const created = await createDrafts(tx, read);
                    const liveChanges = read.flatMap((draft) => draft.changes);
                    const ignored = read.flatMap((draft) => draft.ignored);
                    const efforts = read.map((draft) => draft.effort);
                    const placement = await placementFor(tx, { to, beforeTaskId, afterTaskId });
                    const byList = new Map<string | null, string[]>();
                    created.forEach((c, i) => {
                        const list = drafts[i].projectId ?? null;
                        byList.set(list, [...(byList.get(list) ?? []), c.taskId]);
                    });
                    const placed = await placedBetween(tx, userId, byList, accessByList, placement);
                    const guesses = await effortGuesses(
                        tx,
                        userId,
                        created.map((c, i) => ({
                            id: c.taskId,
                            title: c.title,
                            projectId: drafts[i].projectId ?? null,
                            state: "ACTIVE",
                            recurrenceRule: drafts[i].recurrenceRule ?? null,
                            interactionMode: drafts[i].fixed ? "timetable" : "task",
                            effort: efforts[i],
                        })),
                        ctx.today,
                    );
                    for (const c of created) {
                        const level = guesses.get(c.taskId);
                        if (level) (c as { effortGuess?: number }).effortGuess = level;
                    }
                    const live = scopeLiveBroadcasts([...accessByList.values()], liveChanges);
                    return {
                        result: { created, placed, ...(ignored.length && { ignored }) },
                        id: created[0].taskId,
                        changes: { created: created.map((task) => task.taskId) },
                        ...(live.length > 0 && { live }),
                    };
                });
                const done = result as { created?: { taskId: string }[]; deduped?: boolean; dryRun?: boolean };
                if (!done.deduped && !done.dryRun)
                    for (const c of done.created ?? []) track(suggestEffortGuess(env, userId, c.taskId));
                return result;
            },
        }),

        duplicate_tasks: tool({
            description:
                "Copies 1–20 tasks as new open ones (fields, list, tags and note; not checklist steps or reminders), " +
                "optionally renamed or moved to another day (keeping the time). Returns each new taskId.",
            inputSchema: z.object({
                tasks: z
                    .array(
                        z.object({
                            taskId: z.uuid(),
                            title: z
                                .string()
                                .min(1)
                                .max(500)
                                .optional()
                                .describe('The copy\'s title; default adds "(copy)".'),
                            targetDate: z.iso.date().optional().describe("The copy's local day."),
                        }),
                    )
                    .min(1)
                    .max(20),
            }),
            execute: async ({ tasks: sources }, { toolCallId }) =>
                write("duplicate_tasks", toolCallId, async (tx) => {
                    const { groups, accessByTask } = await editableSources(
                        tx,
                        userId,
                        sources.map((s) => s.taskId),
                    );
                    const created: { taskId: string; title: string; from: string }[] = [];
                    const liveChanges: LiveChange[] = [];
                    for (const source of sources) {
                        const info = accessByTask.get(source.taskId);
                        const copy = await copyTask(tx, info?.ownerId ?? userId, source);
                        created.push({ taskId: copy.id, title: copy.title, from: source.taskId });
                        if (isShared(info?.access)) liveChanges.push({ type: "task", task: copy });
                    }
                    const live = scopeLiveBroadcasts(
                        groups.map((g) => g.access),
                        liveChanges,
                    );
                    return {
                        result: { created },
                        id: created[0].taskId,
                        changes: { created: created.map((task) => task.taskId) },
                        ...(live.length > 0 && { live }),
                    };
                }),
        }),

        update_tasks: tool({
            description:
                "Applies one change to 1–50 tasks, such as moving them to another list or section, or changing a day, time or priority. A title or note change takes exactly one taskId. " +
                "Only the fields that change, plus tags to add (by id or name) or remove. " +
                "Also sets or clears a reminder, a Waiting check-in, a hide-until day, pinning and Fixed. Returns how many changed.",
            inputSchema: z
                .object({
                    taskIds: batchTaskIdsSchema,
                    patch: taskPatchSchema,
                    expectedUpdatedAt: z.iso
                        .datetime({ offset: true })
                        .optional()
                        .describe("For shared tasks: the updatedAt seen on the last read, to catch concurrent edits."),
                })
                .refine(
                    ({ taskIds, patch }) =>
                        taskIds.length === 1 ||
                        [patch.title, patch.note, patch.appendNote].every((v) => v === undefined),
                    "A title or note change is for one task",
                )
                .refine(
                    ({ patch }) => patch.note === undefined || patch.noteVersion !== undefined,
                    "note needs noteVersion from get_task_detail or get_tasks details",
                )
                .refine(
                    ({ patch }) => Object.values(patch).some((v) => v !== undefined),
                    "Nothing to change: set a field, or name it in clear to empty it (null changes nothing)",
                ),
            execute: async ({ taskIds, patch, expectedUpdatedAt }, { toolCallId }) => {
                const result = await write("update_tasks", toolCallId, async (tx) => {
                    await assertTasksNotStale(tx, taskIds, ctx, expectedUpdatedAt);
                    const groups = await tasksByOwner(tx, userId, taskIds);
                    const destAccess = await destinationAccess(tx, userId, patch.projectId);
                    const {
                        addTagIds: _addTagIds,
                        addTagNames: _addTagNames,
                        removeTagIds: _removeTagIds,
                        removeTagNames: _removeTagNames,
                        note,
                        appendNote,
                        noteVersion,
                        checkInAt,
                        hideUntil,
                        fixed,
                        said,
                        ...unchecked
                    } = patch;
                    const checked = checkSaid(unchecked, said, ctx);
                    const fields = {
                        ...checked.fields,
                        ...(checked.effortOrigin && { effortOrigin: checked.effortOrigin }),
                    };
                    if (checked.ignored && changesNothing(checked.fields, patch)) {
                        return { result: { updated: 0, ignored: checked.ignored }, id: taskIds[0] };
                    }
                    const edit: TaskEdit = {
                        fields,
                        extra: { checkInAt, hideUntil, fixed },
                        note,
                        appendNote,
                        destAccess,
                        tags: await tagEditFor(tx, patch),
                    };
                    const allRows: EditedRows = [];
                    const touchedAccesses: (ListAccess | null)[] = [destAccess];

                    for (const group of groups) {
                        touchedAccesses.push(group.access);
                        allRows.push(...(await editGroup(tx, userId, group, edit)));
                    }
                    const resetNoteTaskId = await editNote(tx, taskIds[0], edit, noteVersion, {
                        groups,
                        touchedAccesses,
                    });
                    const changes = hasTaskTemporalMutation(fields) ? { rescheduled: allRows } : undefined;
                    const live = await taskLive(tx, touchedAccesses, allRows);
                    return {
                        result: { updated: allRows.length, ...(checked.ignored && { ignored: checked.ignored }) },
                        id: taskIds[0],
                        changes,
                        resetNoteTaskId,
                        ...(live.length > 0 && { live }),
                    };
                });
                if (
                    (patch.title !== undefined || patch.projectId !== undefined) &&
                    !(result as { dryRun?: boolean }).dryRun
                )
                    for (const id of taskIds) track(suggestEffortGuess(env, userId, id));
                return result;
            },
        }),

        reorder_tasks: tool({
            description:
                "Places 1–50 tasks one after another, in the order given, in their list's own order: at the top or bottom, " +
                "or right before or after another open task in that list. Other tasks keep their places.",
            inputSchema: z
                .object({
                    taskIds: batchTaskIdsSchema.describe("In the order they should end up."),
                    to: z.enum(["top", "bottom"]).optional(),
                    beforeTaskId: z.uuid().optional(),
                    afterTaskId: z.uuid().optional(),
                })
                .refine(
                    (v) => [v.to, v.beforeTaskId, v.afterTaskId].filter(Boolean).length === 1,
                    "Send one of to, beforeTaskId or afterTaskId",
                ),
            execute: async ({ taskIds, to, beforeTaskId, afterTaskId }, { toolCallId }) =>
                write("reorder_tasks", toolCallId, async (tx) => {
                    const groups = await editableGroups(tx, userId, taskIds);
                    const ownerId = groups[0]?.access?.ownerId ?? userId;
                    const placed = await reorderTasks(
                        tx,
                        ownerId,
                        taskIds,
                        to ? { to } : beforeTaskId ? { beforeTaskId } : { afterTaskId: afterTaskId! },
                    );
                    const sharedAccesses = groups.map((g) => g.access).filter((a) => a && a.audience.length > 1);
                    const live = scopeLiveBroadcasts(
                        sharedAccesses,
                        sharedAccesses.map((a) => ({ type: "list" as const, listId: a!.listId })),
                    );
                    return {
                        result: placed,
                        id: taskIds[0],
                        ...(live.length > 0 && { live }),
                    };
                }),
        }),

        edit_subtasks: tool({
            description:
                "Adds, renames, ticks, removes or reorders a task's checklist steps in one go (subtask ids from get_task_detail or get_tasks details). " +
                "Added steps go at the end. Returns the new subtask ids and counts.",
            inputSchema: subtaskEditSchema,
            execute: async (input, { toolCallId }) =>
                write("edit_subtasks", toolCallId, async (tx) => {
                    await assertTasksNotStale(tx, [input.taskId], ctx);
                    const access = await taskAccess(tx, userId, input.taskId);
                    requireEdit(access);
                    const ownerId = access?.ownerId ?? userId;
                    const res = await editSubtasks(tx, ownerId, input);
                    const live = access ? scopeLiveBroadcasts([access], [{ type: "list", listId: access.listId }]) : [];
                    return {
                        result: res,
                        id: input.taskId,
                        ...(live.length > 0 && { live }),
                    };
                }),
        }),

        set_task_state: tool({
            description:
                "Moves 1–50 tasks to Done, Trash (ARCHIVED, restorable), back to open (ACTIVE), or Waiting (with waitingOn and an optional check-in). " +
                "Returns each task with the state it was in. Done or Trash holds when another open task has the same title and day: it lists them to ask about.",
            inputSchema: z.object({
                taskIds: batchTaskIdsSchema,
                state: taskStateSchema,
                waitingOn: waitingOnSchema.min(1).optional().describe("Who or what, with WAITING."),
                checkInAt: taskPatchSchema.shape.checkInAt
                    .unwrap()
                    .unwrap()
                    .optional()
                    .describe(
                        "With WAITING: when to check again, local time with its UTC offset (2026-09-22T14:00:00-04:00), never Z.",
                    ),
                sameTitleOk: z.boolean().optional().describe("The user said which of the same-titled tasks they mean."),
                expectedUpdatedAt: z.iso
                    .datetime({ offset: true })
                    .optional()
                    .describe("For shared tasks: the updatedAt seen on the last read, to catch concurrent edits."),
            }),
            execute: async (input, { toolCallId }) =>
                write<{ updated: number; tasks?: object[]; sameTitle?: object[]; note?: string }>(
                    "set_task_state",
                    toolCallId,
                    async (tx) => {
                        const { taskIds, state, waitingOn, checkInAt, expectedUpdatedAt } = input;
                        await assertTasksNotStale(tx, taskIds, ctx, expectedUpdatedAt);
                        const before = await tasksBefore(tx, taskIds);
                        const groups = await tasksByOwner(tx, userId, taskIds);
                        for (const group of groups) requireEdit(group.access);
                        const twins = await heldTwins(tx, input, before);
                        if (twins.length) {
                            return {
                                result: {
                                    updated: 0,
                                    sameTitle: twins,
                                    note: "Nothing changed: more than one open task has this title and day. If the user didn't say which, ask, naming each by its list or section. If they did, call again with sameTitleOk: true.",
                                },
                                id: taskIds[0],
                            };
                        }
                        const allRows = [];
                        for (const group of groups) {
                            allRows.push(
                                ...(await setTaskState(
                                    tx,
                                    group.access?.ownerId ?? userId,
                                    group.ids,
                                    state,
                                    waitingOn,
                                    checkInAt,
                                )),
                            );
                        }
                        const changes = state === "COMPLETE" ? { completed: allRows.map((row) => row.id) } : undefined;
                        const live = await taskLive(
                            tx,
                            groups.map((g) => g.access),
                            allRows,
                        );
                        return {
                            result: {
                                updated: allRows.length,
                                tasks: before.map(({ id, title, state: was }) => ({ id, title, was })),
                            },
                            id: taskIds[0],
                            changes,
                            ...(live.length > 0 && { live }),
                        };
                    },
                ),
        }),

        delete_tasks: tool({
            description:
                "Deletes 1–20 tasks for good: no Trash, can't be undone. Trash (restorable) is set_task_state ARCHIVED. " +
                "Echo each title. Returns how many were deleted.",
            inputSchema: z.object({
                tasks: z
                    .array(z.object({ taskId: z.uuid(), title: z.string().max(500) }))
                    .min(1)
                    .max(20),
                expectedUpdatedAt: z.iso
                    .datetime({ offset: true })
                    .optional()
                    .describe("For shared tasks: the updatedAt seen on the last read, to catch concurrent edits."),
            }),
            execute: async ({ tasks: targets, expectedUpdatedAt }, { toolCallId }) =>
                write("delete_tasks", toolCallId, async (tx) => {
                    const taskIds = targets.map((target) => target.taskId);
                    await assertTasksNotStale(tx, taskIds, ctx, expectedUpdatedAt);
                    await tasksBefore(tx, taskIds);
                    const groups = await editableGroups(tx, userId, taskIds);
                    let deleted = 0;
                    const gone: LiveChange[] = [];
                    const goneListById = new Map<string, string>();
                    for (const group of groups) {
                        const rows = await deleteTasks(tx, group.access?.ownerId ?? userId, group.ids);
                        deleted += rows.length;
                        if (group.access && group.access.audience.length > 1) {
                            for (const row of rows) {
                                gone.push({ type: "task.gone", id: row.id });
                                goneListById.set(row.id, group.access.listId);
                            }
                        }
                    }
                    const live = scopeLiveBroadcasts(
                        groups.map((g) => g.access),
                        gone,
                        goneListById,
                    );
                    return {
                        result: { deleted },
                        id: targets[0].taskId,
                        ...(live.length > 0 && { live }),
                    };
                }),
        }),

        reschedule_tasks: tool({
            description:
                "Moves 1–50 tasks to another day. Each keeps its own time (all-day stays all-day); " +
                "Fixed blocks stay put unless they're the only ones listed. Returns each task moved with the day it left (from; null = it had none).",
            inputSchema: z.object({
                taskIds: batchTaskIdsSchema,
                targetDate: z.iso.date().describe("The new local day."),
                expectedUpdatedAt: z.iso
                    .datetime({ offset: true })
                    .optional()
                    .describe("For shared tasks: the updatedAt seen on the last read, to catch concurrent edits."),
            }),
            execute: async ({ taskIds, targetDate, expectedUpdatedAt }, { toolCallId }) =>
                write("reschedule_tasks", toolCallId, async (tx) => {
                    await assertTasksNotStale(tx, taskIds, ctx, expectedUpdatedAt);
                    const before = await tasksBefore(tx, taskIds);
                    const groups = await editableGroups(tx, userId, taskIds);
                    const allRows = [];
                    for (const group of groups) {
                        allRows.push(
                            ...(await rescheduleTasks(tx, group.access?.ownerId ?? userId, {
                                taskIds: group.ids,
                                date: targetDate,
                            })),
                        );
                    }
                    const moved = new Set(allRows.map((row) => row.id));
                    const left = before
                        .filter((row) => moved.has(row.id))
                        .map(({ id, title, day }) => ({ id, title, from: day }));
                    const live = await taskLive(
                        tx,
                        groups.map((g) => g.access),
                        allRows,
                    );
                    return {
                        result: { moved: allRows.length, tasks: left },
                        id: taskIds[0],
                        changes: { rescheduled: allRows },
                        ...(live.length > 0 && { live }),
                    };
                }),
        }),
    };

    async function tasksBefore(tx: Tx, taskIds: string[]) {
        const rows = await tx
            .select({
                id: tasks.id,
                title: tasks.title,
                state: tasks.state,
                dueDate: tasks.dueDate,
                scheduledStart: tasks.scheduledStart,
            })
            .from(tasks)
            .where(inArray(tasks.id, taskIds));
        const missing = new Set(taskIds).size - rows.length;
        if (missing)
            throw new AppError(
                404,
                "NOT_FOUND",
                `${missing} of these taskIds match no task. Read the tasks again (get_tasks or get_schedule_window) and retry with the ids it returns`,
            );
        return rows.map(({ dueDate, scheduledStart, ...row }) => ({
            ...row,
            day: taskDay({ dueDate, scheduledStart }, zone),
        }));
    }

    async function sameTitled(tx: Tx, targets: { title: string; day: string | null }[]) {
        const titles = [...new Set(targets.map((row) => row.title.toLowerCase()))];
        const rows = await tx
            .select({
                id: tasks.id,
                title: tasks.title,
                ...taskPlaceColumns,
                dueDate: tasks.dueDate,
                scheduledStart: tasks.scheduledStart,
            })
            .from(tasks)
            .where(
                and(
                    or(eq(tasks.userId, userId), inArray(tasks.projectId, memberView)),
                    inArray(tasks.state, OPEN_TASK_STATES),
                    ne(tasks.interactionMode, "timetable"),
                    inArray(sql`lower(${tasks.title})`, titles),
                ),
            )
            .limit(20);
        const withDay = rows.map(({ dueDate, scheduledStart, ...row }) => ({
            ...row,
            day: taskDay({ dueDate, scheduledStart }, zone),
        }));
        const key = (row: { title: string; day: string | null }) => `${row.title.toLowerCase()}|${row.day ?? ""}`;
        const wanted = new Set(targets.map(key));
        const count = new Map<string, number>();
        for (const row of withDay) count.set(key(row), (count.get(key(row)) ?? 0) + 1);
        return withDay
            .filter((row) => wanted.has(key(row)) && count.get(key(row))! > 1)
            .map(({ id, title, listName, sectionName, day }) => ({
                id,
                title,
                list: listName ?? undefined,
                section: sectionName ?? undefined,
                day: day ?? undefined,
            }));
    }

    async function detailsFor(tx: Tx, taskIds: string[]) {
        const out = new Map<
            string,
            { note: ReturnType<typeof noteView>; subtasks: ReturnType<typeof toMinimalSubtask>[] }
        >();
        if (!taskIds.length) return out;
        const notes = await tx
            .select({ id: tasks.id, body: taskNotes.body, version: taskNotes.version })
            .from(tasks)
            .leftJoin(taskNotes, eq(taskNotes.taskId, tasks.id))
            .where(and(or(eq(tasks.userId, userId), inArray(tasks.projectId, memberView)), inArray(tasks.id, taskIds)));
        const steps = await tx
            .select({
                taskId: subtasks.taskId,
                id: subtasks.id,
                title: subtasks.title,
                isComplete: subtasks.isComplete,
            })
            .from(subtasks)
            .where(inArray(subtasks.taskId, taskIds))
            .orderBy(subtasks.taskId, subtasks.orderIndex);
        for (const n of notes) out.set(n.id, { note: noteView(n.body ?? "", n.version ?? 0), subtasks: [] });
        for (const { taskId, ...step } of steps) {
            const list = out.get(taskId)?.subtasks;
            if (list && list.length < 50) list.push(toMinimalSubtask(step));
        }
        return out;
    }

    async function newTaskPlacement(tx: Tx) {
        return ((await readUserSettings(tx, userId)) as { tasks?: { newTaskPlacement?: "top" | "bottom" } } | null)
            ?.tasks?.newTaskPlacement;
    }

    function readDraft(entry: TaskDraftEntry, named: Map<string, string>, accessByList: Map<string, ListAccess>) {
        const { fromImage, said, tagNames = [], hideUntil, tagIds = [], inboxItemId, ...unchecked } = entry;
        const checked = checkSaid(unchecked, said, ctx, !!fromImage?.priority);
        const draft = {
            ...checked.fields,
            ...(checked.effortOrigin && { effortOrigin: checked.effortOrigin }),
        };
        const ignored = (checked.ignored ?? []).map((reason) => `${unchecked.title}: ${reason}`);
        const effort = checked.fields.effort ?? null;
        const allTagIds = [...tagIds, ...tagNames.map((name) => named.get(name.trim().toLowerCase())!)];
        const destAccess = draft.projectId ? accessByList.get(draft.projectId) : undefined;
        const changes: LiveChange[] = [];
        const from = { draft, allTagIds, hideUntil, destAccess, changes };
        return { inboxItemId, from, changes, ignored, effort };
    }

    // Captures are processed one at a time; new tasks go in one insert per list owner.
    async function createDrafts(tx: Tx, read: ReturnType<typeof readDraft>[]): Promise<CreatedTask[]> {
        const created: CreatedTask[][] = [];
        const byOwner = new Map<string, { index: number; from: DraftSource }[]>();
        for (const [index, { inboxItemId, from }] of read.entries()) {
            if (inboxItemId) {
                created[index] = await createFromCapture(tx, inboxItemId, from);
                continue;
            }
            const owner = from.destAccess?.ownerId ?? userId;
            byOwner.set(owner, [...(byOwner.get(owner) ?? []), { index, from }]);
        }
        for (const [owner, plain] of byOwner) await createPlain(tx, owner, plain, created);
        return created.flat();
    }

    async function createPlain(
        tx: Tx,
        ownerId: string,
        plain: { index: number; from: DraftSource }[],
        created: CreatedTask[][],
    ) {
        const made = await createTasks(
            tx,
            ownerId,
            plain.map(({ from: { draft, allTagIds, hideUntil } }) => ({
                ...draft,
                tagIds: allTagIds,
                notBefore: hideUntil,
            })),
            { createdBy: userId, tagOwnerId: userId },
        );
        for (const [n, { index, from }] of plain.entries()) {
            const { row, tagIds, taskId, title, subtaskIds } = made[n];
            if (isShared(from.destAccess)) from.changes.push({ type: "task" as const, task: toTask(row, tagIds) });
            created[index] = [{ taskId, title, subtaskIds }];
        }
    }

    async function createFromCapture(tx: Tx, inboxItemId: string, from: DraftSource): Promise<CreatedTask[]> {
        const { draft, allTagIds, hideUntil, destAccess, changes } = from;
        const { subtasks: steps, note, fixed: _fixed, ...fields } = draft;
        const { task, broadcast } = await processCapture(
            tx,
            userId,
            inboxItemId,
            {
                ...fields,
                dueDate: fields.dueDate ?? null,
                scheduledStart: fields.scheduledStart ?? null,
                scheduledEnd: fields.scheduledEnd ?? null,
                projectId: fields.projectId ?? null,
                sectionId: fields.sectionId ?? null,
                reminderAt: fields.reminderAt ?? null,
                notBefore: hideUntil ?? null,
                tagIds: allTagIds,
            },
            { subtasks: steps, note },
        );
        if (isShared(destAccess) && broadcast) changes.push({ type: "task", task: broadcast });
        return [{ inboxItemId, taskId: task.id, title: task.title }];
    }

    async function placementFor(
        tx: Tx,
        { to, beforeTaskId, afterTaskId }: { to?: "top" | "bottom"; beforeTaskId?: string; afterTaskId?: string },
    ): Promise<Placement> {
        if (to) return { to };
        if (beforeTaskId) return { beforeTaskId };
        if (afterTaskId) return { afterTaskId };
        return { to: (await newTaskPlacement(tx)) ?? "bottom" };
    }

    async function editNote(
        tx: Tx,
        taskId: string,
        { note, appendNote, destAccess }: TaskEdit,
        noteVersion: number | undefined,
        { groups, touchedAccesses }: { groups: OwnerGroup[]; touchedAccesses: (ListAccess | null)[] },
    ) {
        if (note === undefined && !appendNote) return undefined;
        const firstOwner = destAccess?.ownerId ?? groups[0]?.access?.ownerId ?? userId;
        await changeNote(tx, firstOwner, taskId, { note, appendNote, noteVersion }, noteLimit);
        return touchedAccesses.some(isShared) ? taskId : undefined;
    }

    async function tagEditFor(tx: Tx, patch: TaskPatch) {
        const { addTagIds = [], addTagNames, removeTagIds = [], removeTagNames } = patch;
        return {
            addTagIds: [...addTagIds, ...(addTagNames?.length ? await findOrCreateTags(tx, userId, addTagNames) : [])],
            removeTagIds: [
                ...removeTagIds,
                ...(removeTagNames?.length ? await existingTagIds(tx, removeTagNames) : []),
            ],
            tagOwnerId: userId,
        };
    }

    async function heldTwins(
        tx: Tx,
        input: { state: string; sameTitleOk?: boolean },
        before: Awaited<ReturnType<typeof tasksBefore>>,
    ) {
        const tapped =
            !ctx.approvalMode ||
            approvalFor(ctx.approvalMode)({ toolCall: { toolName: "set_task_state", input } }) !== undefined;
        const closing = input.state === "COMPLETE" || input.state === "ARCHIVED";
        return closing && !tapped && !input.sameTitleOk ? await sameTitled(tx, before) : [];
    }

    async function tagIdsByName(tx: Tx, names: string[]) {
        const clean = names.map((name) => name.trim()).filter(Boolean);
        const ids = await findOrCreateTags(tx, userId, clean);
        return new Map(clean.map((name, i) => [name.toLowerCase(), ids[i]]));
    }

    async function existingTagIds(tx: Tx, names: string[]) {
        const wanted = [...new Set(names.map((name) => name.trim().toLowerCase()).filter(Boolean))];
        if (!wanted.length) return [];
        const rows = await tx
            .select({ id: tags.id })
            .from(tags)
            .where(and(eq(tags.userId, userId), inArray(sql`lower(${tags.name})`, wanted)));
        return rows.map((row) => row.id);
    }

    function hasAnyTag(tagIds: string[]) {
        return exists(
            sql`(select 1 from ${taskTags} where ${taskTags.taskId} = ${tasks.id} and ${inArray(taskTags.tagId, tagIds)})`,
        );
    }

    function dueCondition(window: NonNullable<NonNullable<ReturnType<typeof readFocusView>>["dueWindow"]>) {
        if (window === "overdue") return onOrBefore(addDays(ctx.today, -1), zone);
        return or(hasNoDay(), onOrBefore(resolveDueWindow(window, ctx.today, weekStartsOn).to, zone));
    }

    async function focusViewConditions(tx: Tx, id: string) {
        const [raw] = await tx
            .select()
            .from(savedFocusViews)
            .where(and(eq(savedFocusViews.id, id), eq(savedFocusViews.userId, userId)));
        throwIfNotFound(raw, "Focus view");
        const row = await hydrateFocusView(tx, raw);
        const view = readFocusView(row.definition);
        if (!view) throw new AppError(400, "VALIDATION_ERROR", "That focus view can't be read");
        const conditions: (SQL | undefined)[] = [];
        if (view.states.length) conditions.push(inArray(tasks.state, view.states));
        if (view.projectIds.length) conditions.push(inArray(tasks.projectId, view.projectIds));
        if (view.tagIds.length) conditions.push(hasAnyTag(view.tagIds));
        if (view.needsDate) conditions.push(hasNoDay());
        if (view.needsProject) conditions.push(isNull(tasks.projectId));
        conditions.push(...viewLimits(view));
        if (view.waitingOnly) conditions.push(eq(tasks.state, "WAITING"));
        if (view.missingStructureOnly) conditions.push(or(hasNoDay(), isNull(tasks.projectId)));
        if (view.dueWindow) conditions.push(dueCondition(view.dueWindow));
        const sort = ({ smart: "date", priority: "priority", manual: "list" } as const)[view.sortMode];
        return { name: row.name, conditions, sort, hasStates: view.states.length > 0 };
    }
};

export async function tagNamesFor(tx: Tx, taskIds: string[]) {
    const byTask = new Map<string, string[]>();
    if (!taskIds.length) return byTask;
    const links = await tx
        .select({ taskId: taskTags.taskId, name: tags.name })
        .from(taskTags)
        .innerJoin(tags, eq(taskTags.tagId, tags.id))
        .where(inArray(taskTags.taskId, taskIds))
        .orderBy(asc(tags.name));
    for (const link of links) byTask.set(link.taskId, [...(byTask.get(link.taskId) ?? []), link.name]);
    return byTask;
}

async function changeNote(
    tx: Tx,
    userId: string,
    taskId: string,
    { note, appendNote, noteVersion }: { note?: string; appendNote?: string; noteVersion?: number },
    readLimit: number,
) {
    const [row] = await tx
        .select({ body: taskNotes.body, version: taskNotes.version })
        .from(tasks)
        .leftJoin(taskNotes, eq(taskNotes.taskId, tasks.id))
        .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)));
    const current = row?.body ?? "";
    if (note !== undefined && current.length > readLimit) {
        throw new AppError(400, "NOTE_TOO_LONG", "That note is too long to rewrite whole; add to it with appendNote");
    }
    const body = note ?? (current ? `${current.trimEnd()}\n${appendNote}` : appendNote!);
    await writeNote(tx, userId, taskId, body, { expectedVersion: noteVersion ?? row?.version ?? 0 });
}
