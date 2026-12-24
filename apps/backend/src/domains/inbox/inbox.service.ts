import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { parseCanonicalNlpEnvelope } from "@cadence/nlp";
import type { ProcessInboxItem } from "@cadence/contracts/inbox";
import { validateTaskRecurrenceRule } from "@cadence/domain/task-recurrence";
import { inboxItems, inboxItemSuggestions, subtasks, tasks, taskTags } from "../../db/schema";
import { checkIdempotency, insertWithClientId, recordMutation } from "../../platform/idempotency";
import { assertOwnership } from "../../platform/ownership";
import { assertListRoom, listAccess, requireEdit, taskAccess, type ListAccess } from "../../platform/list-access";
import { AppError, throwIfNotFound } from "../../platform/errors";
import type { Tx } from "../../types/db";
import { sourceSurfaceSchema } from "@cadence/contracts/task";
import { effortProvenance, temporalColumns, upsertPersonalReminder, withTagIds } from "../tasks/tasks.service";
import { overlayPersonalReminders, toTask } from "../tasks/tasks.service";
import { userZone } from "../../platform/user-zone";
import type { Zone } from "@cadence/domain/time";
import { inferTaskFieldsFromParse } from "@cadence/domain/nlp-draft";
import { loadNlpRuntime, persistNlpSnapshot } from "../tasks/task-nlp";
import { writeNote } from "../notes/notes.service";
import { placeTagIds } from "../tags/tags.service";
import { assertRowRoom } from "../../platform/storage-ceiling";
import { hydrateInboxItem, hydrateInboxItems, patchInboxAnalysis } from "./inbox-children";

export { hydrateInboxItem, hydrateInboxItems, patchInboxAnalysis };

async function lockCapture(tx: Tx, userId: string, id: string) {
    const [row] = await tx
        .select()
        .from(inboxItems)
        .where(and(eq(inboxItems.id, id), eq(inboxItems.userId, userId)))
        .for("update");
    throwIfNotFound(row, "Inbox item");
    return row;
}

const alreadyProcessed = (task: NonNullable<Awaited<ReturnType<typeof findTask>>>) => ({
    task,
    broadcast: undefined,
    access: null,
    alreadyProcessed: true,
});

async function replayedCapture(tx: Tx, userId: string, idempotencyKey: string | undefined) {
    const existingId = await checkIdempotency(tx, userId, idempotencyKey);
    return existingId ? findTask(tx, userId, existingId) : undefined;
}

async function captureDestination(tx: Tx, userId: string, projectId: string | null | undefined) {
    const destAccess: ListAccess | null = projectId ? await listAccess(tx, userId, projectId) : null;
    if (destAccess) {
        requireEdit(destAccess);
        await assertListRoom(tx, destAccess.listId);
    }
    const ownerId = destAccess?.ownerId ?? userId;
    const isSharedDest = Boolean(destAccess && destAccess.audience.length > 1);
    return { destAccess, ownerId, guest: ownerId !== userId, isSharedDest };
}

async function assertCaptureTarget(
    tx: Tx,
    userId: string,
    ownerId: string,
    { projectId, sectionId }: ReturnType<typeof captureTaskValues>,
    taskTagIds: string[],
) {
    await assertOwnership(tx, ownerId, {
        projectId: sectionId ? (projectId ?? null) : projectId,
        sectionId,
    });
    if (taskTagIds.length > 0) {
        await assertOwnership(tx, userId, { tagIds: taskTagIds });
    }
}

async function placedCapture(tx: Tx, userId: string, item: typeof inboxItems.$inferSelect) {
    return item.captureStatus === "placed" && item.placedTaskId ? findTask(tx, userId, item.placedTaskId) : undefined;
}

async function insertCaptureTask(
    tx: Tx,
    userId: string,
    { ownerId, guest }: { ownerId: string; guest: boolean },
    values: ReturnType<typeof withCaptureGuess>,
    taskId: string | undefined,
) {
    const insertValues = {
        ...values,
        userId: ownerId,
        createdBy: userId,
        ...(guest ? { reminderAt: null } : {}),
    };
    const [task] = await insertWithClientId(() =>
        tx
            .insert(tasks)
            .values(taskId ? { ...insertValues, id: taskId } : insertValues)
            .returning(),
    );

    if (guest && values.reminderAt) {
        await upsertPersonalReminder(tx, userId, task.id, { reminderAt: values.reminderAt });
    }
    return task;
}

async function callerView(
    tx: Tx,
    userId: string,
    task: typeof tasks.$inferSelect,
    tagIds: string[],
    broadcast: ReturnType<typeof toTask>,
    hasPersonalReminder: boolean,
) {
    if (!hasPersonalReminder) return broadcast;
    const [callerRow] = await overlayPersonalReminders(tx, userId, [task]);
    return callerRow === task ? broadcast : toTask(callerRow, tagIds);
}

async function addCaptureChildren(
    tx: Tx,
    ownerId: string,
    taskId: string,
    { subtasks: titles, note }: { subtasks?: string[]; note?: string },
) {
    if (titles?.length) {
        await tx
            .insert(subtasks)
            .values(titles.map((title, orderIndex) => ({ taskId, userId: ownerId, title, orderIndex })));
    }
    if (note) await writeNote(tx, ownerId, taskId, note, { expectedVersion: 0 });
}

function withCaptureGuess(values: ReturnType<typeof captureTaskValues>, guess: number | null | undefined) {
    return {
        ...values,
        ...(values.effort == null && !values.recurrenceRule && effortGuessFromCapture(guess)),
    };
}

export async function processCapture(
    tx: Tx,
    userId: string,
    id: string,
    body: ProcessInboxItem,
    extras: { idempotencyKey?: string; subtasks?: string[]; note?: string } = {},
) {
    const { idempotencyKey } = extras;
    const replayed = await replayedCapture(tx, userId, idempotencyKey);
    if (replayed) return alreadyProcessed(replayed);

    const item = await lockCapture(tx, userId, id);
    const placed = await placedCapture(tx, userId, item);
    if (placed) return alreadyProcessed(placed);

    const [sug] = await tx
        .select({ effort: inboxItemSuggestions.effort })
        .from(inboxItemSuggestions)
        .where(and(eq(inboxItemSuggestions.inboxItemId, id), eq(inboxItemSuggestions.userId, userId)));

    const zone = await userZone(tx, userId);
    const { parsed, inferred } = await inferPlacement(tx, userId, item, body, zone);

    const values = captureTaskValues(userId, body, inferred, zone);
    const taskValues = withCaptureGuess(values, sug?.effort);
    const taskTagIds = Array.from(new Set([...inferred.tagIds, ...(await placeTagIds(tx, userId, taskValues))]));

    validateTaskRecurrenceRule(taskValues.recurrenceRule, taskValues.zone ?? zone);

    const { destAccess, ownerId, guest, isSharedDest } = await captureDestination(tx, userId, taskValues.projectId);

    await assertCaptureTarget(tx, userId, ownerId, taskValues, taskTagIds);

    if (!guest) await assertRowRoom(tx, userId, "tasks");
    const task = await insertCaptureTask(tx, userId, { ownerId, guest }, taskValues, body.taskId);

    if (taskTagIds.length > 0) {
        await tx.insert(taskTags).values(taskTagIds.map((tagId) => ({ taskId: task.id, tagId })));
    }

    if (!isSharedDest) await persistNlpSnapshot(tx, parsed, task.id, userId);

    await addCaptureChildren(tx, ownerId, task.id, extras);

    await tx
        .update(inboxItems)
        .set({
            captureStatus: "placed",
            placedTaskId: task.id,
            sourceSurface: parsed.sourceSurface,
        })
        .where(eq(inboxItems.id, id));

    await recordMutation(tx, userId, idempotencyKey, task.id);

    const broadcast = toTask(task, taskTagIds);
    const callerTask = await callerView(tx, userId, task, taskTagIds, broadcast, guest && !!taskValues.reminderAt);
    return { task: callerTask, broadcast, access: destAccess, alreadyProcessed: false };
}

function effortGuessFromCapture(effort: number | null | undefined) {
    return effort === 1 || effort === 2 || effort === 3
        ? {
              effortGuess: effort,
              effortGuessSource: "model" as const,
          }
        : {};
}

const PLACED_NOWHERE = {
    dueDate: null,
    endDate: null,
    scheduledStart: null,
    scheduledEnd: null,
    zone: null,
    projectId: null,
    sectionId: null,
    recurrenceRule: null,
};

function captureTemporal(
    body: ProcessInboxItem,
    inferred: Awaited<ReturnType<typeof inferPlacement>>["inferred"],
    zone: Zone,
) {
    return temporalColumns(
        {
            dueDate: inferred.dueDate,
            endDate: body.endDate && inferred.dueDate === body.dueDate ? body.endDate : null,
            scheduledStart: inferred.scheduledStart,
            scheduledEnd: inferred.scheduledEnd,
        },
        zone,
    );
}

function optionalFields({ sectionId = null, effort = null, reminderAt = null, notBefore = null }: ProcessInboxItem) {
    return { sectionId, effort, reminderAt, notBefore };
}

function captureTaskValues(
    userId: string,
    body: ProcessInboxItem,
    inferred: Awaited<ReturnType<typeof inferPlacement>>["inferred"],
    zone: Zone,
) {
    const temporalFields = captureTemporal(body, inferred, zone);

    const waitingOn = inferred.waitingOn ?? null;
    const { sectionId, effort, reminderAt, notBefore } = optionalFields(body);
    const values = {
        userId,
        title: body.title,
        orderIndex: 0,
        state: waitingOn ? ("WAITING" as const) : ("ACTIVE" as const),
        origin: null,
        projectId: "projectId" in body ? body.projectId : inferred.projectId,
        sectionId,
        priority: inferred.priority ?? 0,
        durationEstimate: inferred.durationEstimate ?? null,
        effort,
        ...effortProvenance(effort, body.effortOrigin),
        recurrenceRule: inferred.recurrenceRule ?? null,
        waitingOn,
        reminderAt,
        notBefore,
        ...temporalFields,
    };
    return body.complete
        ? { ...values, state: "COMPLETE" as const, origin: "thought" as const, ...PLACED_NOWHERE }
        : values;
}

async function findTask(tx: Tx, userId: string, taskId: string) {
    const rows = await tx.select().from(tasks).where(eq(tasks.id, taskId));
    const [task] = await withTagIds(tx, await overlayPersonalReminders(tx, userId, rows));
    return task;
}

const unset = <T>(value: T | null | undefined): T | undefined => value ?? undefined;

function explicitFields(body: ProcessInboxItem) {
    return {
        projectId: unset(body.projectId),
        tagIds: unset(body.tagIds),
        priority: unset(body.priority),
        durationEstimate: unset(body.durationEstimate),
        waitingOn: unset(body.waitingOn),
        recurrenceRule: unset(body.recurrenceRule),
        dueDate: body.dueDate !== undefined ? body.dueDate : unset(body.scheduledDay),
        scheduledStart: body.scheduledStart,
        scheduledEnd: unset(body.scheduledEnd),
    };
}

function asResolved(explicit: ReturnType<typeof explicitFields>) {
    return {
        ...explicit,
        tagIds: explicit.tagIds ?? [],
        dueDate: explicit.dueDate ?? null,
        scheduledStart: explicit.scheduledStart ?? null,
        scheduledEnd: explicit.scheduledEnd ?? null,
    };
}

async function inferPlacement(
    tx: Tx,
    userId: string,
    item: Pick<typeof inboxItems.$inferSelect, "rawText" | "sourceSurface">,
    body: ProcessInboxItem,
    zone: Zone,
) {
    const nlpRuntime = await loadNlpRuntime(tx, userId);
    const { settings } = nlpRuntime;
    const envelope = body.nlp ?? {
        rawInput: item.rawText,
        sourceSurface: sourceSurfaceSchema.parse(item.sourceSurface ?? "inbox"),
        dateStyle: (settings.dateTime?.dateStyle ?? "mdy") as "mdy" | "dmy" | "ymd",
        dismissedEntityIds: Array.from(nlpRuntime.dismissedEntityIds),
        userOverrides: {},
    };
    const parsed = parseCanonicalNlpEnvelope(envelope, { context: nlpRuntime.context, clock: nlpRuntime.clock });
    const explicit = explicitFields(body);
    const inferred = body.nlp?.resolved ? asResolved(explicit) : inferTaskFieldsFromParse(parsed, explicit, zone);
    return { parsed, inferred };
}

export async function unprocessCapture(tx: Tx, userId: string, id: string) {
    const capture = await lockCapture(tx, userId, id);
    if (capture.placedTaskId) {
        const access = await taskAccess(tx, userId, capture.placedTaskId);
        if (access) requireEdit(access);
        const ownerId = access?.ownerId ?? userId;
        await tx
            .update(tasks)
            .set({ state: "ARCHIVED", updatedAt: sql`NOW()` })
            .where(and(eq(tasks.id, capture.placedTaskId), eq(tasks.userId, ownerId)));
    }
    const [restored] = await tx
        .update(inboxItems)
        .set({ captureStatus: "clarifying", placedTaskId: null })
        .where(and(eq(inboxItems.id, id), eq(inboxItems.userId, userId)))
        .returning();
    return hydrateInboxItem(tx, restored);
}

export async function updateCapture(
    tx: Tx,
    userId: string,
    id: string,
    { analysis, ...change }: Partial<typeof inboxItems.$inferInsert> & { analysis?: Record<string, unknown> },
) {
    let row: typeof inboxItems.$inferSelect | undefined;
    if (Object.keys(change).length > 0) {
        [row] = await tx
            .update(inboxItems)
            .set(change)
            .where(
                and(
                    eq(inboxItems.id, id),
                    eq(inboxItems.userId, userId),
                    change.captureStatus ? isNull(inboxItems.placedTaskId) : undefined,
                ),
            )
            .returning();
        if (!row && change.captureStatus) {
            const [exists] = await tx
                .select({ id: inboxItems.id })
                .from(inboxItems)
                .where(and(eq(inboxItems.id, id), eq(inboxItems.userId, userId)));
            if (exists) throw new AppError(409, "CONFLICT", "This capture was already placed");
        }
    } else {
        [row] = await tx
            .select()
            .from(inboxItems)
            .where(and(eq(inboxItems.id, id), eq(inboxItems.userId, userId)));
    }
    throwIfNotFound(row, "Inbox item");
    if (analysis) await patchInboxAnalysis(tx, userId, id, analysis);
    return hydrateInboxItem(tx, row);
}

export async function deleteCaptures(tx: Tx, userId: string, ids: string[]) {
    return tx
        .delete(inboxItems)
        .where(and(eq(inboxItems.userId, userId), inArray(inboxItems.id, ids)))
        .returning({ id: inboxItems.id });
}
