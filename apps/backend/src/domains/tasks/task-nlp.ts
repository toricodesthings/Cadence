import { eq, and } from "drizzle-orm";
import { type CanonicalNlpSnapshot, type DateValue, type ParsedEntity, type ResolvedRefValue } from "@cadence/nlp";
import { atLocal, isZone, todayIn, wallTimeOf, type Zone } from "@cadence/domain/time";
import { users, projects, tags, taskNlpMetadata } from "../../db/schema";
import { appliesWithoutChoice } from "@cadence/domain/nlp-draft";
import type { Tx } from "../../types/db";

export async function loadNlpRuntime(tx: Tx, userId: string) {
    const [user] = await tx
        .select({ settings: users.settings, zone: users.timeZone })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
    const zone = isZone(user?.zone) ? user.zone : "UTC";

    const [projectRows, tagRows] = await Promise.all([
        tx.select({ id: projects.id, name: projects.name }).from(projects).where(eq(projects.userId, userId)),
        tx.select({ id: tags.id, name: tags.name }).from(tags).where(eq(tags.userId, userId)),
    ]);

    const settings = user?.settings ?? {};
    const intelligence = settings.tasks?.intelligence;
    const dismissedEntityIds = new Set<string>(intelligence?.dismissedEntityIds ?? []);

    const weekStart = settings.dateTime?.weekStart ?? "Sunday";

    return {
        settings,
        zone,
        clock: { today: todayIn(zone), now: wallTimeOf(new Date(), zone), weekStart },
        context: {
            projects: projectRows,
            tags: tagRows,
        },
        dismissedEntityIds,
    };
}

export function inferTaskFieldsFromParse(
    parsed: CanonicalNlpSnapshot,
    explicit: {
        projectId?: string | null;
        tagIds?: string[];
        priority?: number;
        durationEstimate?: number | null;
        waitingOn?: string | null;
        recurrenceRule?: string | null;
        dueDate?: string | null;
        scheduledStart?: string | null;
        scheduledEnd?: string | null;
        scheduledDay?: string | null;
    },
    zone: Zone,
) {
    const found = readEntities(parsed, zone);
    const placed = [explicit.dueDate, explicit.scheduledStart, explicit.scheduledEnd, explicit.scheduledDay].some(
        (field) => field !== undefined,
    );
    const temporal = placed ? undefined : found.temporal;
    return {
        projectId: given(explicit.projectId, found.projectId),
        tagIds: given(explicit.tagIds, Array.from(found.tagIds)),
        priority: given(explicit.priority, found.priority),
        durationEstimate: given(explicit.durationEstimate, found.duration),
        waitingOn: given(explicit.waitingOn, found.waitingOn),
        recurrenceRule: given(explicit.recurrenceRule, found.recurrence),
        dueDate: given(explicit.dueDate, temporal?.dueDate),
        scheduledStart: given(explicit.scheduledStart, temporal?.scheduledStart),
        scheduledEnd: explicit.scheduledEnd,
    };
}

function readEntities(parsed: CanonicalNlpSnapshot, zone: Zone) {
    const found: {
        tagIds: Set<string>;
        projectId?: string | null;
        priority?: number;
        duration?: number | null;
        waitingOn?: string | null;
        recurrence?: string | null;
        temporal?: { dueDate?: string; scheduledStart?: string };
    } = { tagIds: new Set<string>() };
    for (const entity of parsed.entities) {
        if (!appliesWithoutChoice(entity)) continue;
        switch (entity.type) {
            case "project":
                found.projectId = idOf(entity.normalizedValue) ?? found.projectId;
                break;
            case "tag": {
                const tagId = idOf(entity.normalizedValue);
                if (tagId) found.tagIds.add(tagId);
                break;
            }
            case "priority":
                found.priority = entity.normalizedValue;
                break;
            case "duration":
                found.duration = entity.normalizedValue.minutes;
                break;
            case "waiting_on":
                found.waitingOn = entity.normalizedValue.person;
                break;
            case "recurrence":
                found.recurrence = entity.normalizedValue.rrule;
                break;
            case "due_date":
            case "scheduled_start":
                found.temporal = temporalOf(entity.type, entity.normalizedValue, zone);
                break;
            case "not_before":
            case "reminder":
                break;
            default: {
                const unhandled: never = entity;
                throw new Error(`Unhandled entity type: ${(unhandled as ParsedEntity).type}`);
            }
        }
    }
    return found;
}

const idOf = (value: ResolvedRefValue): string | undefined => value.resolvedId ?? value.id;

function temporalOf(type: "due_date" | "scheduled_start", { date, time, hasTime }: DateValue, zone: Zone) {
    return type === "scheduled_start" && hasTime && time
        ? { scheduledStart: atLocal(date, time, zone) }
        : { dueDate: date };
}

function given<T, P>(explicit: T | undefined, parsed: P): T | P {
    return explicit !== undefined ? explicit : parsed;
}

export async function persistNlpSnapshot(tx: Tx, snapshot: CanonicalNlpSnapshot, taskId: string, userId: string) {
    const [existing] = await tx
        .select()
        .from(taskNlpMetadata)
        .where(and(eq(taskNlpMetadata.taskId, taskId), eq(taskNlpMetadata.userId, userId)))
        .limit(1);

    const snapshotRecord = snapshot as unknown as Record<string, unknown>;
    const updateValues = {
        parserVersion: snapshot.parserVersion,
        sourceSurface: snapshot.sourceSurface,
        rawInput: snapshot.rawInput,
        cleanedTitle: snapshot.cleanedTitle,
        parseResult: snapshotRecord,
        confidenceTier: snapshot.overallConfidence ?? "medium",
        isCurrent: true,
    };
    const currentValues = { taskId, userId, ...updateValues };

    if (existing) {
        const [row] = await tx
            .update(taskNlpMetadata)
            .set(updateValues)
            .where(and(eq(taskNlpMetadata.taskId, taskId), eq(taskNlpMetadata.userId, userId)))
            .returning();
        return row;
    }

    const [row] = await tx.insert(taskNlpMetadata).values(currentValues).returning();
    return row;
}
