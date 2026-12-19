import { eq } from "drizzle-orm";
import { type CanonicalNlpSnapshot } from "@cadence/nlp";
import { isZone, todayIn, wallTimeOf } from "@cadence/domain/time";
import { users, projects, tags, taskNlpMetadata } from "../../db/schema";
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

export async function persistNlpSnapshot(tx: Tx, snapshot: CanonicalNlpSnapshot, taskId: string, userId: string) {
    const updateValues = {
        parserVersion: snapshot.parserVersion,
        sourceSurface: snapshot.sourceSurface,
        rawInput: snapshot.rawInput,
        cleanedTitle: snapshot.cleanedTitle,
        parseResult: snapshot as unknown as Record<string, unknown>,
        confidenceTier: snapshot.overallConfidence ?? "medium",
        isCurrent: true,
    };
    const [row] = await tx
        .insert(taskNlpMetadata)
        .values({ taskId, userId, ...updateValues })
        .onConflictDoUpdate({
            target: taskNlpMetadata.taskId,
            set: updateValues,
        })
        .returning();
    return row;
}
