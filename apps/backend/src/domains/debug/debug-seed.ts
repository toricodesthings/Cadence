import { z } from "zod";
import { normalizeTaskTemporalFields } from "@cadence/domain/task-temporal";
import { addDays, atLocal, todayIn, type Instant, type LocalDate, type Zone } from "@cadence/domain/time";
import { insertTaskSchema } from "@cadence/contracts/task";
import { upsertNoteSchema } from "@cadence/contracts/note";

export const seedSectionSchema = z.object({
    name: z.string().min(1).max(200),
    orderIndex: z.number(),
    projectId: z.uuid().nullable().optional(),
});

export type SeedClock = { zone: Zone; today: LocalDate };

export function seedClock(zone: Zone, now: Date = new Date()): SeedClock {
    return { zone, today: todayIn(zone, now) };
}

export function seedDate(clock: SeedClock, dayOffset: number): LocalDate {
    return addDays(clock.today, dayOffset);
}

export function seedDateTime(clock: SeedClock, dayOffset: number, hours = 12, minutes = 0): Instant {
    return atLocal(
        seedDate(clock, dayOffset),
        `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`,
        clock.zone,
    );
}

export function parseSeed<S extends z.ZodType<Record<string, unknown>>, E extends object = object>(
    schema: S,
    userId: string,
    input: z.input<S>,
    extra?: E,
): { userId: string } & E & z.output<S> {
    return { userId, ...extra, ...schema.parse(input) } as { userId: string } & E & z.output<S>;
}

export function createSeedTask(userId: string, input: z.input<typeof insertTaskSchema>, zone: Zone) {
    const parsed = insertTaskSchema.parse(input);
    return {
        userId,
        ...parsed,
        interactionMode: parsed.interactionMode ?? "task",
        ...normalizeTaskTemporalFields(parsed, zone),
    };
}

export function createSeedTaskNote(userId: string, taskId: string, body: string) {
    const parsed = upsertNoteSchema.parse({ body });
    return {
        userId,
        taskId,
        body: parsed.body,
        excerpt: parsed.body.slice(0, 120),
        wordCount: parsed.body.split(/\s+/).filter(Boolean).length,
        headingCount: (parsed.body.match(/^#{1,6}\s/gm) ?? []).length,
        version: 1,
    };
}
