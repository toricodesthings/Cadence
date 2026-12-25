import { z } from "zod";
import { Hono } from "hono";
import type { AppContext, AppEnv } from "../../platform/types";
import {
    assertListRoom,
    listAccess,
    noteAudience,
    noteChange,
    requireEdit,
    requireOwner,
    taskAccess,
    tasksByOwner,
    type ListAccess,
} from "../../platform/list-access";
import { AppError, assertNoConflict, throwIfNotFound } from "../../platform/errors";
import { hasTaskTemporalMutation } from "@cadence/domain/task-temporal";
import { reorderSlots } from "@cadence/domain/ordering";
import { apiValidator, idParam } from "../../platform/validation";
import { and, eq, inArray, sql } from "drizzle-orm";
import { parseCanonicalNlpEnvelope, type CanonicalNlpEnvelope } from "@cadence/nlp";
import { tasks, tags, taskTags, taskNlpMetadata } from "../../db/schema";
import { getDbClient } from "../../platform/db";
import { withRls, withCallerRls } from "../../platform/rls";
import { checkIdempotency, getIdempotencyKey, recordMutation, storedResult } from "../../platform/idempotency";
import { readEffortEvidence, readTaskBatch, readTasks } from "./tasks.read";
import { taskTagParamSchema, taskTagSchema } from "@cadence/contracts/tag";
import {
    batchDeleteSchema,
    batchRescheduleSchema,
    batchStateSchema,
    insertTaskSchema,
    nlpReparseSchema,
    placeTasksSchema,
    reorderTaskSchema,
    taskListQuerySchema,
    taskBatchQuerySchema,
    updateTaskSchema,
} from "@cadence/contracts/task";
import type { Tx } from "../../types/db";
import { inferTaskFieldsFromParse } from "@cadence/domain/nlp-draft";
import { loadNlpRuntime, persistNlpSnapshot } from "./task-nlp";
import { writeNote } from "../notes/notes.service";
import { recordSlot } from "../ai/memory/planning.service";
import { suggestEffortGuess } from "../decisions/effort-guess";
import {
    createTask,
    deleteTasks,
    deleteTrashedTasks,
    dropTaskLearningRows,
    duplicateTask,
    justCompleted,
    moveTaskToSharedList,
    hydrateTasks,
    placeTasks,
    rescheduleTasks,
    setTaskState,
    slotsOf,
    trackTaskChanges,
    updateTask,
    upsertPersonalReminder,
    withTagIds,
    type TaskSlot,
} from "./tasks.service";
import { temporalColumns } from "@cadence/domain/task-temporal";
import { overlayPersonalReminders, toTask } from "./task-rows";
import { userZone } from "../../platform/user-zone";
import type { Zone } from "@cadence/domain/time";
import type { Task, TaskRow } from "@cadence/contracts/task";

async function replayedTask(tx: Tx, userId: string, idempotencyKey: string | undefined, ownerId = userId) {
    const existingId = await checkIdempotency(tx, userId, idempotencyKey);
    if (!existingId) return undefined;
    const [existing] = await withTagIds(
        tx,
        await tx
            .select()
            .from(tasks)
            .where(and(eq(tasks.id, existingId), eq(tasks.userId, ownerId))),
    );
    return existing;
}

function ownership(access: ListAccess | null, userId: string) {
    const ownerId = access?.ownerId ?? userId;
    return { ownerId, guest: ownerId !== userId };
}

function actingAs(access: ListAccess | null, userId: string) {
    requireEdit(access);
    return ownership(access, userId);
}

function announce(c: AppContext, accesses: (ListAccess | null)[], rows: Task[]) {
    noteAudience(c, ...accesses);
    for (const task of rows) noteChange(c, { type: "task", task });
}

type Group = { access: ListAccess | null; ids: string[]; ownerId: string; guest: boolean };

async function batchWrite(c: AppContext, taskIds: string[], write: (tx: Tx, group: Group) => Promise<TaskRow[]>) {
    const done = await withCallerRls(c, async (tx, userId) => {
        const groups = await tasksByOwner(tx, userId, taskIds, { skipMissing: true });
        const rows: Task[] = [];
        const own: Task[] = [];
        for (const { access, ids } of groups) {
            const acting = actingAs(access, userId);
            const written = await withTagIds(tx, await write(tx, { access, ids, ...acting }));
            rows.push(...written);
            if (!acting.guest) own.push(...written);
        }
        return { rows, own, accesses: groups.map((group) => group.access) };
    });
    announce(c, done.accesses, done.rows);
    return done;
}

type CreateTaskBody = Omit<z.infer<typeof insertTaskSchema>, "tagIds" | "nlp">;

async function parseCreateNlp(tx: Tx, userId: string, nlp: NonNullable<z.infer<typeof insertTaskSchema>["nlp"]>) {
    const runtime = await loadNlpRuntime(tx, userId);
    const parsed = parseCanonicalNlpEnvelope(
        {
            ...nlp,
            dismissedEntityIds: [...(nlp.dismissedEntityIds ?? []), ...Array.from(runtime.dismissedEntityIds)],
        },
        { context: runtime.context, clock: runtime.clock },
    );
    return { runtime, parsed };
}

function inferredTemporal(body: CreateTaskBody, inferred: ReturnType<typeof inferTaskFieldsFromParse>, zone: Zone) {
    return temporalColumns(
        {
            dueDate: inferred.dueDate ?? body.dueDate ?? null,
            endDate: body.endDate,
            scheduledStart: inferred.scheduledStart ?? body.scheduledStart ?? null,
            scheduledEnd: inferred.scheduledEnd ?? body.scheduledEnd ?? null,
            zone: body.zone,
            notBefore: body.notBefore,
        },
        zone,
    );
}

function withInferred(body: CreateTaskBody, inferred: ReturnType<typeof inferTaskFieldsFromParse>, zone: Zone) {
    return {
        ...body,
        projectId: inferred.projectId !== undefined ? inferred.projectId : body.projectId,
        priority: inferred.priority ?? body.priority,
        durationEstimate: inferred.durationEstimate ?? body.durationEstimate,
        waitingOn: inferred.waitingOn ?? body.waitingOn,
        recurrenceRule: inferred.recurrenceRule ?? body.recurrenceRule,
        ...inferredTemporal(body, inferred, zone),
    };
}

type NlpRuntime = Awaited<ReturnType<typeof loadNlpRuntime>>;

function fallbackEnvelope(body: z.infer<typeof nlpReparseSchema>, runtime: NlpRuntime) {
    return {
        rawInput: body.rawInput,
        sourceSurface: (body.sourceSurface ?? "quick_add") as CanonicalNlpEnvelope["sourceSurface"],
        dateStyle: (body.dateStyle ??
            runtime.settings.dateTime?.dateStyle ??
            "mdy") as CanonicalNlpEnvelope["dateStyle"],
        dismissedEntityIds: body.dismissedEntityIds ?? Array.from(runtime.dismissedEntityIds),
        userOverrides: body.userOverrides ?? {},
    } satisfies CanonicalNlpEnvelope;
}

function reparseEnvelope(body: z.infer<typeof nlpReparseSchema>, runtime: NlpRuntime): CanonicalNlpEnvelope {
    const fallback = fallbackEnvelope(body, runtime);
    return body.nlp ? mergeEnvelope(fallback, body.nlp) : fallback;
}

function mergeEnvelope(
    fallback: CanonicalNlpEnvelope,
    nlp: NonNullable<z.infer<typeof nlpReparseSchema>["nlp"]>,
): CanonicalNlpEnvelope {
    return {
        ...fallback,
        ...nlp,
        sourceSurface: nlp.sourceSurface ?? fallback.sourceSurface,
        dateStyle: nlp.dateStyle ?? fallback.dateStyle,
        dismissedEntityIds: nlp.dismissedEntityIds ?? fallback.dismissedEntityIds,
        userOverrides: nlp.userOverrides ?? fallback.userOverrides,
    };
}

type CreateInput = {
    body: CreateTaskBody;
    tagIds: z.infer<typeof insertTaskSchema>["tagIds"];
    nlp: z.infer<typeof insertTaskSchema>["nlp"];
    guest: boolean;
};

function inferForCreate(
    fromWords: Awaited<ReturnType<typeof parseCreateNlp>> | null,
    { body, tagIds, nlp, guest }: CreateInput,
    zone: Zone,
) {
    const inferred =
        fromWords && !nlp?.resolved
            ? inferTaskFieldsFromParse(
                  fromWords.parsed,
                  {
                      projectId: body.projectId,
                      tagIds: tagIds,
                      priority: body.priority,
                      durationEstimate: body.durationEstimate,
                      waitingOn: body.waitingOn,
                      recurrenceRule: body.recurrenceRule,
                      dueDate: body.dueDate,
                      scheduledStart: body.scheduledStart,
                      scheduledEnd: body.scheduledEnd,
                  },
                  zone,
              )
            : null;
    return inferred && guest ? { ...inferred, projectId: undefined } : inferred;
}

function splitReminder(body: CreateTaskBody, guest: boolean) {
    const guestReminder = guest
        ? { reminderAt: body.reminderAt ?? null, reminderSilenced: body.reminderSilenced }
        : null;
    const sharedFields = guest ? { ...body, reminderAt: null, reminderSilenced: false } : body;
    return { guestReminder, sharedFields };
}

async function prepareCreate(tx: Tx, userId: string, input: CreateInput) {
    const { body, tagIds, nlp, guest } = input;
    const fromWords = nlp ? await parseCreateNlp(tx, userId, nlp) : null;
    const parsed = fromWords?.parsed ?? null;

    const zone = await userZone(tx, userId);
    const inferred = inferForCreate(fromWords, input, zone);

    const allTagIds = Array.from(new Set([...(tagIds ?? []), ...(inferred?.tagIds ?? [])]));
    const { guestReminder, sharedFields } = splitReminder(body, guest);
    const taskBody = inferred
        ? withInferred(sharedFields, inferred, zone)
        : {
              ...sharedFields,
              ...temporalColumns(sharedFields, zone),
          };
    return { parsed, allTagIds, guestReminder, taskBody };
}

async function saveGuestReminder(
    tx: Tx,
    userId: string,
    taskId: string,
    reminder: ReturnType<typeof splitReminder>["guestReminder"],
) {
    return reminder && reminder.reminderAt !== null ? upsertPersonalReminder(tx, userId, taskId, reminder) : null;
}

type PersonalReminder = Parameters<typeof upsertPersonalReminder>[3];
type InPlaceChange = {
    body: Parameters<typeof updateTask>[3];
    sharedBody: Omit<TaskPatch, "expectedUpdatedAt" | "findTime" | "reminderAt" | "reminderSilenced">;
    personal: PersonalReminder;
    expectedUpdatedAt: string | undefined;
};

const touchesPersonal = ({ reminderAt, reminderSilenced }: PersonalReminder) =>
    reminderAt !== undefined || reminderSilenced !== undefined;

async function overlaidTask(tx: Tx, userId: string, rows: (typeof tasks.$inferSelect)[]) {
    const [task] = await withTagIds(tx, await overlayPersonalReminders(tx, userId, rows));
    return task;
}

async function saveReminderOnly(tx: Tx, userId: string, id: string, personal: PersonalReminder) {
    await upsertPersonalReminder(tx, userId, id, personal);
    const task = await overlaidTask(tx, userId, await tx.select().from(tasks).where(eq(tasks.id, id)));
    throwIfNotFound(task, "Task");
    return task;
}

type TaskPatch = z.infer<typeof updateTaskSchema>;

async function assertTakenBy(
    tx: Tx,
    userId: string,
    id: string,
    access: ListAccess | null,
    takenBy: TaskPatch["takenBy"],
) {
    if (takenBy === undefined) return;
    if (takenBy !== null && takenBy !== userId) {
        throw new AppError(403, "TAKE_SELF_ONLY", "You can only take a task for yourself.");
    }
    if (takenBy !== null) return;
    const [current] = await tx
        .select({ takenBy: tasks.takenBy })
        .from(tasks)
        .where(and(eq(tasks.id, id), eq(tasks.userId, ownership(access, userId).ownerId)));
    if (current?.takenBy && current.takenBy !== userId) requireOwner(access);
}

function assertStaysInList(access: ListAccess | null, guest: boolean, projectId: string | null | undefined) {
    if (guest && projectId !== undefined && projectId !== access!.listId) {
        throw new AppError(403, "OWNER_ONLY", "Only the owner of this list can move its tasks to another list.");
    }
}

async function moveDestination(
    tx: Tx,
    userId: string,
    access: ListAccess | null,
    guest: boolean,
    projectId: string | null | undefined,
) {
    const destAccess =
        !guest && projectId && projectId !== access?.listId ? await listAccess(tx, userId, projectId) : null;
    if (destAccess) {
        requireEdit(destAccess);
        await assertListRoom(tx, destAccess.listId);
    }
    return destAccess;
}

async function assertOwnUnchanged(tx: Tx, userId: string, id: string, expectedUpdatedAt: string | undefined) {
    if (!expectedUpdatedAt) return;
    const [existing] = await tx
        .select({ updatedAt: tasks.updatedAt })
        .from(tasks)
        .where(and(eq(tasks.id, id), eq(tasks.userId, userId)))
        .for("update");
    throwIfNotFound(existing, "Task");
    assertNoConflict(expectedUpdatedAt, existing.updatedAt, "Task");
}

async function updateOrRead(
    tx: Tx,
    ownerId: string,
    id: string,
    change: Parameters<typeof updateTask>[3],
): Promise<typeof tasks.$inferSelect | undefined> {
    if (Object.keys(change).length > 0) return updateTask(tx, ownerId, id, change);
    const [selected] = await tx.select().from(tasks).where(eq(tasks.id, id));
    return selected;
}

async function moveIntoSharedList(
    tx: Tx,
    userId: string,
    id: string,
    destAccess: ListAccess,
    { sharedBody, personal, expectedUpdatedAt }: Omit<InPlaceChange, "body">,
) {
    await assertOwnUnchanged(tx, userId, id, expectedUpdatedAt);
    const moved = await moveTaskToSharedList(tx, id, destAccess.listId, sharedBody.sectionId ?? null);
    if (!moved) throw new AppError(404, "NOT_FOUND", "Task or list not found");
    const { projectId: _p, sectionId: _s, ...restShared } = sharedBody;
    const row = await updateOrRead(tx, destAccess.ownerId, id, restShared);
    throwIfNotFound(row, "Task");
    if (touchesPersonal(personal)) {
        await upsertPersonalReminder(tx, userId, id, personal);
    }
    const [broadcast] = await withTagIds(tx, [row]);
    const task = await overlaidTask(tx, userId, [row]);
    return { task, broadcast };
}

async function updateInPlace(
    tx: Tx,
    userId: string,
    id: string,
    { ownerId, guest }: ReturnType<typeof ownership>,
    { body, sharedBody, personal, expectedUpdatedAt }: InPlaceChange,
) {
    const row = await updateTask(tx, ownerId, id, guest ? sharedBody : body, expectedUpdatedAt);
    if (guest && touchesPersonal(personal)) {
        await upsertPersonalReminder(tx, userId, id, personal);
    }
    const [broadcast] = await withTagIds(tx, [row]);
    const task = guest ? await overlaidTask(tx, userId, [row]) : broadcast;
    return { task, broadcast };
}

const slotBefore = (from: Map<string, TaskSlot>, id: string) => ({
    scheduledStart: from.get(id)?.scheduledStart ?? null,
});

export const taskRoutes = new Hono<AppEnv>()
    .post("/:id/duplicate", idParam, async (c) => {
        const { id } = c.req.valid("param");
        const idempotencyKey = getIdempotencyKey(c);

        const { duplicate, access } = await withCallerRls(c, async (tx, userId) => {
            const [{ access }] = await tasksByOwner(tx, userId, [id]);
            const { ownerId, guest } = actingAs(access, userId);
            const replayed = await replayedTask(tx, userId, idempotencyKey, ownerId);
            if (replayed) return { duplicate: replayed, access };

            if (guest) await assertListRoom(tx, access!.listId);
            const dup = await duplicateTask(tx, ownerId, id);
            await recordMutation(tx, userId, idempotencyKey, dup.id);
            return { duplicate: dup, access };
        });

        announce(c, [access], [duplicate]);
        return c.json({ data: duplicate }, 201);
    })
    .post("/:id/reparse", idParam, apiValidator("json", nlpReparseSchema), async (c) => {
        const { id } = c.req.valid("param");
        const body = c.req.valid("json");
        const idempotencyKey = getIdempotencyKey(c);

        const metadata = await withCallerRls(c, async (tx, userId) => {
            const dedupId = await checkIdempotency(tx, userId, idempotencyKey);
            if (dedupId) {
                const [existing] = await tx
                    .select()
                    .from(taskNlpMetadata)
                    .where(and(eq(taskNlpMetadata.taskId, id), eq(taskNlpMetadata.userId, userId)));
                if (existing) return existing;
            }

            requireOwner(await taskAccess(tx, userId, id));

            const nlpRuntime = await loadNlpRuntime(tx, userId);
            const parsed = parseCanonicalNlpEnvelope(reparseEnvelope(body, nlpRuntime), {
                context: nlpRuntime.context,
                clock: nlpRuntime.clock,
            });

            const row = await persistNlpSnapshot(tx, parsed, id, userId);
            await recordMutation(tx, userId, idempotencyKey, row.id);
            return row;
        });

        return c.json({ data: metadata }, 201);
    })
    .post("/", apiValidator("json", insertTaskSchema), async (c) => {
        const userId = c.get("userId");
        const { tagIds, nlp, note, ...body } = c.req.valid("json");
        const idempotencyKey = getIdempotencyKey(c);
        const db = getDbClient(c.env);

        const { task, broadcast, access, guest } = await withRls(db, userId, async (tx) => {
            let access = body.projectId ? await listAccess(tx, userId, body.projectId) : null;
            const { ownerId, guest } = actingAs(access, userId);
            const replayed = await replayedTask(tx, userId, idempotencyKey, ownerId);
            if (replayed) return { task: replayed, broadcast: replayed, access, guest };
            if (guest) await assertListRoom(tx, access!.listId);

            const { parsed, allTagIds, guestReminder, taskBody } = await prepareCreate(tx, userId, {
                body,
                tagIds,
                nlp,
                guest,
            });

            if (taskBody.projectId && taskBody.projectId !== body.projectId)
                access = await listAccess(tx, userId, taskBody.projectId);
            const { row, tagIds: storedTagIds } = await createTask(tx, ownerId, taskBody, allTagIds, userId);
            if (note) await writeNote(tx, ownerId, row.id, note, { expectedVersion: 0 });
            const personal = await saveGuestReminder(tx, userId, row.id, guestReminder);

            if (parsed && !guest) {
                await persistNlpSnapshot(tx, parsed, row.id, userId);
            }

            await recordMutation(tx, userId, idempotencyKey, row.id);
            const broadcast = toTask(row, storedTagIds);
            const task = personal ? { ...broadcast, ...personal } : broadcast;
            return { task, broadcast, access, guest };
        });

        announce(c, [access], [broadcast]);
        if (!guest) {
            trackTaskChanges((p) => c.executionCtx.waitUntil(p), db, userId, { created: [task.id] });
            c.executionCtx.waitUntil(suggestEffortGuess(c.env, userId, task.id));
        }

        return c.json({ data: task }, 201);
    })
    .post("/:id/tags", idParam, apiValidator("json", taskTagSchema), async (c) => {
        const { id } = c.req.valid("param");
        const { tagId } = c.req.valid("json");

        const association = await withCallerRls(c, async (tx, userId) => {
            await taskAccess(tx, userId, id);

            const [tag] = await tx
                .select({ id: tags.id })
                .from(tags)
                .where(and(eq(tags.id, tagId), eq(tags.userId, userId)));

            throwIfNotFound(tag, "Tag");

            const [assoc] = await tx.insert(taskTags).values({ taskId: id, tagId }).onConflictDoNothing().returning();
            if (assoc) return assoc;
            const [existing] = await tx
                .select()
                .from(taskTags)
                .where(and(eq(taskTags.taskId, id), eq(taskTags.tagId, tagId)));
            return existing;
        });

        return c.json({ data: association }, 201);
    })
    .post("/batch/reschedule", apiValidator("json", batchRescheduleSchema), async (c) => {
        const userId = c.get("userId");
        const body = c.req.valid("json");
        const db = getDbClient(c.env);

        const from = new Map<string, TaskSlot>();
        const { rows: updatedTasks, own } = await batchWrite(c, body.taskIds, async (tx, { ids, ownerId }) => {
            for (const [id, slot] of await slotsOf(tx, ownerId, ids)) from.set(id, slot);
            return rescheduleTasks(tx, ownerId, { ...body, taskIds: ids });
        });
        trackTaskChanges((p) => c.executionCtx.waitUntil(p), db, userId, { rescheduled: own, from }, { env: c.env });

        return c.json({ data: updatedTasks });
    })
    .post("/place", apiValidator("json", placeTasksSchema), async (c) => {
        const userId = c.get("userId");
        const { items } = c.req.valid("json");
        const key = getIdempotencyKey(c);
        const result = await withRls(getDbClient(c.env), userId, async (tx) => {
            if (await checkIdempotency(tx, userId, key)) {
                const replay = await storedResult(tx, userId, key!);
                if (replay)
                    return replay as Awaited<ReturnType<typeof placeTasks>> & { accesses?: (ListAccess | null)[] };
            }
            const groups = await tasksByOwner(
                tx,
                userId,
                items.map((item) => item.id),
            );
            const placed = { tasks: [] as Task[], previous: [] as Awaited<ReturnType<typeof placeTasks>>["previous"] };
            for (const { access, ids } of groups) {
                const { ownerId } = actingAs(access, userId);
                const part = await placeTasks(
                    tx,
                    ownerId,
                    items.filter((item) => ids.includes(item.id)),
                );
                placed.tasks.push(...part.tasks);
                placed.previous.push(...part.previous);
            }
            await recordMutation(tx, userId, key, items[0].id, placed);
            return { ...placed, accesses: groups.map((group) => group.access) };
        });
        announce(c, result.accesses ?? [], result.tasks);
        return c.json({ data: { tasks: result.tasks, previous: result.previous } });
    })
    .patch("/:id", idParam, apiValidator("json", updateTaskSchema), async (c) => {
        const userId = c.get("userId");
        const { id } = c.req.valid("param");
        const { expectedUpdatedAt, findTime, ...body } = c.req.valid("json");
        const db = getDbClient(c.env);

        const moving = hasTaskTemporalMutation(body);
        let from = new Map<string, TaskSlot>();
        const {
            task: updated,
            broadcast,
            access,
            destAccess,
            guest,
        } = await withRls(db, userId, async (tx) => {
            const [{ access }] = await tasksByOwner(tx, userId, [id]);
            const acting = ownership(access, userId);
            const { ownerId, guest } = acting;
            const { reminderAt, reminderSilenced, ...sharedBody } = body;
            const personal = { reminderAt, reminderSilenced };
            const hasShared = Object.keys(sharedBody).length > 0;

            if (guest && touchesPersonal(personal) && !hasShared) {
                const task = await saveReminderOnly(tx, userId, id, personal);
                return { task, broadcast: null, access, destAccess: null, guest };
            }

            requireEdit(access);
            assertStaysInList(access, guest, body.projectId);
            await assertTakenBy(tx, userId, id, access, body.takenBy);

            const destAccess = await moveDestination(tx, userId, access, guest, body.projectId);
            if (destAccess && destAccess.ownerId !== userId) {
                const change = { sharedBody, personal, expectedUpdatedAt };
                const moved = await moveIntoSharedList(tx, userId, id, destAccess, change);
                return { ...moved, access, destAccess, guest: true };
            }
            if (destAccess && destAccess.audience.length > 1) {
                await dropTaskLearningRows(tx, userId, id);
            }
            if (moving || findTime) from = await slotsOf(tx, ownerId, [id]);
            const change = { body, sharedBody, personal, expectedUpdatedAt };
            const saved = await updateInPlace(tx, userId, id, acting, change);
            return { ...saved, access, destAccess, guest };
        });
        if (broadcast) announce(c, [access, destAccess], [broadcast]);
        if (guest) return c.json({ data: updated });
        trackTaskChanges(
            (p) => c.executionCtx.waitUntil(p),
            db,
            userId,
            {
                rescheduled: moving ? [updated] : [],
                completed: justCompleted(updated) ? [id] : [],
                from,
            },
            { env: c.env },
        );
        if (body.title !== undefined || body.projectId !== undefined)
            c.executionCtx.waitUntil(suggestEffortGuess(c.env, userId, id));
        if (moving || findTime) {
            c.executionCtx.waitUntil(
                recordSlot(c.env, userId, {
                    taskId: id,
                    before: slotBefore(from, id),
                    after: {
                        scheduledStart: updated.scheduledStart,
                        scheduledEnd: updated.scheduledEnd,
                        projectId: updated.projectId,
                        durationEstimate: updated.durationEstimate,
                        recurrenceRule: updated.recurrenceRule,
                    },
                    findTime,
                    queuedAt: c.req.header("X-Queued-At"),
                }),
            );
        }

        return c.json({ data: updated });
    })
    .patch("/:id/reorder", idParam, apiValidator("json", reorderTaskSchema), async (c) => {
        const { id } = c.req.valid("param");
        const { orderIndex, orderedTaskIds } = c.req.valid("json");

        const { updated, access } = await withCallerRls(c, async (tx, callerId) => {
            const [{ access }] = await tasksByOwner(tx, callerId, [id]);
            const { ownerId: userId } = actingAs(access, callerId);
            if (orderedTaskIds && orderedTaskIds.length > 1) {
                const listed = await tx
                    .select({ id: tasks.id, orderIndex: tasks.orderIndex })
                    .from(tasks)
                    .where(and(inArray(tasks.id, orderedTaskIds), eq(tasks.userId, userId)));
                const found = new Set(listed.map((row) => row.id));
                const slots = reorderSlots(listed.map((row) => row.orderIndex));
                const caseChunks = orderedTaskIds
                    .filter((taskId) => found.has(taskId))
                    .map((taskId, idx) => sql`WHEN ${taskId} THEN ${slots[idx]}::double precision`);
                await tx.execute(sql`
                    UPDATE tasks
                    SET order_index = CASE id ${sql.join(caseChunks, sql` `)} END,
                        updated_at = NOW()
                    WHERE id IN ${sql`(${sql.join(
                        orderedTaskIds.map((id) => sql`${id}`),
                        sql`, `,
                    )})`}
                      AND user_id = ${userId}
                `);

                const rows = await tx
                    .select()
                    .from(tasks)
                    .where(and(eq(tasks.id, id), eq(tasks.userId, userId)));
                return { updated: (await withTagIds(tx, rows))[0], access };
            }

            const rows = await tx
                .update(tasks)
                .set({ orderIndex, updatedAt: sql`NOW()` })
                .where(and(eq(tasks.id, id), eq(tasks.userId, userId)))
                .returning();
            return { updated: (await withTagIds(tx, rows))[0], access };
        });

        throwIfNotFound(updated, "Task");
        noteAudience(c, access);
        if (updated.projectId) noteChange(c, { type: "list", listId: updated.projectId });
        return c.json({ data: updated });
    })
    .patch("/batch/state", apiValidator("json", batchStateSchema), async (c) => {
        const userId = c.get("userId");
        const { taskIds, state } = c.req.valid("json");
        const db = getDbClient(c.env);

        const { rows: updatedTasks, own } = await batchWrite(c, taskIds, (tx, { ids, ownerId }) =>
            setTaskState(tx, ownerId, ids, state),
        );
        trackTaskChanges(
            (p) => c.executionCtx.waitUntil(p),
            db,
            userId,
            {
                completed: own.filter(justCompleted).map((task) => task.id),
            },
            { env: c.env },
        );

        return c.json({ data: updatedTasks });
    })
    .get("/", apiValidator("query", taskListQuerySchema), async (c) => {
        const query = c.req.valid("query");

        const items = await withCallerRls(c, (tx, userId) => readTasks(tx, userId, query, { shared: true }));

        c.header("Cache-Control", "private, no-store");
        return c.json({ data: items });
    })
    .get("/batch", apiValidator("query", taskBatchQuerySchema), async (c) => {
        const { queries } = c.req.valid("query");
        const items = await withCallerRls(c, (tx, userId) => readTaskBatch(tx, userId, queries, { shared: true }));
        c.header("Cache-Control", "private, no-store");
        return c.json({ data: items });
    })
    .get("/effort-evidence", async (c) => {
        const items = await withCallerRls(c, (tx, userId) => readEffortEvidence(tx, userId));
        c.header("Cache-Control", "private, no-store");
        return c.json({ data: items });
    })
    .get("/:id", idParam, async (c) => {
        const { id } = c.req.valid("param");

        const [task] = await withCallerRls(c, async (tx, userId) =>
            hydrateTasks(tx, userId, await tx.select().from(tasks).where(eq(tasks.id, id))),
        );

        throwIfNotFound(task, "Task");

        c.header("Cache-Control", "private, no-store");
        return c.json({ data: task });
    })
    .get("/:id/tags", idParam, async (c) => {
        const { id } = c.req.valid("param");

        const associations = await withCallerRls(c, async (tx, userId) => {
            await taskAccess(tx, userId, id);

            return tx
                .select({
                    id: tags.id,
                    userId: tags.userId,
                    name: tags.name,
                    color: tags.color,
                    createdAt: tags.createdAt,
                })
                .from(taskTags)
                .innerJoin(tags, eq(taskTags.tagId, tags.id))
                .where(and(eq(taskTags.taskId, id), eq(tags.userId, userId)));
        });

        c.header("Cache-Control", "private, no-store");
        return c.json({ data: associations });
    })
    .post("/batch/delete", apiValidator("json", batchDeleteSchema), async (c) => {
        const { taskIds } = c.req.valid("json");

        const { deleted, accesses } = await withCallerRls(c, async (tx, userId) => {
            const groups = await tasksByOwner(tx, userId, taskIds, { skipMissing: true });
            for (const { access } of groups) requireOwner(access);
            return { deleted: await deleteTasks(tx, userId, taskIds), accesses: groups.map((group) => group.access) };
        });
        noteAudience(c, ...accesses);
        for (const row of deleted) noteChange(c, { type: "task.gone", id: row.id });
        return c.json({ data: deleted.map((row) => toTask(row, [])) });
    })
    .delete("/trash", async (c) => {
        const deleted = await withCallerRls(c, (tx, userId) => deleteTrashedTasks(tx, userId));
        return c.json({ data: { deleted } });
    })
    .delete("/:id", idParam, async (c) => {
        const { id } = c.req.valid("param");

        const { deleted, accesses } = await withCallerRls(c, async (tx, userId) => {
            const groups = await tasksByOwner(tx, userId, [id], { skipMissing: true });
            for (const { access } of groups) requireOwner(access);
            return { deleted: (await deleteTasks(tx, userId, [id]))[0], accesses: groups.map((group) => group.access) };
        });

        throwIfNotFound(deleted, "Task");
        noteAudience(c, ...accesses);
        noteChange(c, { type: "task.gone", id });
        return c.json({ data: toTask(deleted, []) });
    })
    .delete("/:id/tags/:tagId", apiValidator("param", taskTagParamSchema), async (c) => {
        const { id: taskId, tagId } = c.req.valid("param");

        const deleted = await withCallerRls(c, async (tx, userId) => {
            await taskAccess(tx, userId, taskId);

            const [row] = await tx
                .delete(taskTags)
                .where(and(eq(taskTags.taskId, taskId), eq(taskTags.tagId, tagId)))
                .returning();
            return row;
        });

        throwIfNotFound(deleted, "Tag association");
        return c.json({ data: { success: true } });
    });
