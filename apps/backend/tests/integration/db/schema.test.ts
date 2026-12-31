import { beforeAll, describe, expect, it } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { asOwner, createUser, getTestDb, startTestDb } from "../../support/db";
import { withRls } from "../../../src/platform/rls";
import {
    aiConversations,
    aiMemories,
    aiMemoryWhenBuckets,
    aiMessages,
    dataExports,
    devices,
    habitLogTimeMarks,
    habitLogs,
    habitTurnOrder,
    habits,
    inboxSections,
    listMembers,
    notificationState,
    personalEvents,
    projects,
    routineCheers,
    savedFocusViews,
    tags,
    taskNotes,
    taskSections,
    tasks,
} from "../../../src/db/schema";
import { forgetFact, insertFact, restoreFact } from "../../../src/domains/ai/memory/memory-store";
import { buildExport } from "../../../src/domains/account/data-export.service";
import { syncHabitTimes } from "../../../src/domains/habits/habit-children";

beforeAll(startTestDb);

async function expectDbError(fn: () => Promise<unknown>, pattern: RegExp) {
    let err: unknown;
    try {
        await fn();
    } catch (e) {
        err = e;
    }
    expect(err, "expected database error").toBeDefined();
    const text = `${(err as { message?: string })?.message ?? ""} ${(err as { cause?: { message?: string } })?.cause?.message ?? ""}`;
    expect(text).toMatch(pattern);
}

describe("0001_normalize_schema invariants", () => {
    it("rejects cross-tenant composite foreign keys", async () => {
        const a = await createUser();
        const b = await createUser();
        const db = getTestDb();

        let projectB!: string;
        let sectionB!: string;
        let tagB!: string;
        let inboxSecB!: string;
        let convoB!: string;
        let taskB!: string;
        let habitB!: string;
        let viewA!: string;

        await withRls(db, b, async (tx) => {
            [projectB] = (
                await tx.insert(projects).values({ userId: b, name: "B" }).returning({ id: projects.id })
            ).map((r) => r.id);
            [sectionB] = (
                await tx
                    .insert(taskSections)
                    .values({ userId: b, projectId: projectB, name: "SecB", orderIndex: 0 })
                    .returning({
                        id: taskSections.id,
                    })
            ).map((r) => r.id);
            [tagB] = (await tx.insert(tags).values({ userId: b, name: "TagB" }).returning({ id: tags.id })).map(
                (r) => r.id,
            );
            [inboxSecB] = (
                await tx.insert(inboxSections).values({ userId: b, name: "InB" }).returning({ id: inboxSections.id })
            ).map((r) => r.id);
            [convoB] = (
                await tx.insert(aiConversations).values({ userId: b, title: "ConvoB" }).returning({
                    id: aiConversations.id,
                })
            ).map((r) => r.id);
            [taskB] = (
                await tx.insert(tasks).values({ userId: b, title: "TaskB", orderIndex: 0 }).returning({ id: tasks.id })
            ).map((r) => r.id);
            [habitB] = (
                await tx
                    .insert(habits)
                    .values({ userId: b, title: "HabitB", recurrenceRule: "FREQ=DAILY" })
                    .returning({ id: habits.id })
            ).map((r) => r.id);
        });

        await withRls(db, a, async (tx) => {
            [viewA] = (
                await tx.insert(savedFocusViews).values({ userId: a, name: "ViewA", source: "composed" }).returning({
                    id: savedFocusViews.id,
                })
            ).map((r) => r.id);
        });

        const [habitA] = await withRls(db, a, (tx) =>
            tx.insert(habits).values({ userId: a, title: "HabitA", recurrenceRule: "FREQ=DAILY" }).returning(),
        );

        await asOwner(async (pg) => {
            await expectDbError(
                () =>
                    pg.query(`INSERT INTO tasks (user_id, title, order_index, section_id) VALUES ($1, 'bad', 0, $2)`, [
                        a,
                        sectionB,
                    ]),
                /foreign key|tasks_section/i,
            );
            await expectDbError(
                () =>
                    pg.query(
                        `INSERT INTO habits (user_id, title, recurrence_rule, project_id) VALUES ($1, 'bad', 'FREQ=DAILY', $2)`,
                        [a, projectB],
                    ),
                /foreign key|habits_project_user_fk/i,
            );
            await expectDbError(
                () =>
                    pg.query(`INSERT INTO habit_tags (user_id, habit_id, tag_id) VALUES ($1, $2, $3)`, [
                        a,
                        habitA.id,
                        tagB,
                    ]),
                /foreign key|habit_tags_tag_user_fk/i,
            );
            await expectDbError(
                () =>
                    pg.query(`INSERT INTO inbox_items (user_id, raw_text, section_id) VALUES ($1, 'bad', $2)`, [
                        a,
                        inboxSecB,
                    ]),
                /foreign key|inbox_items_section_user_fk/i,
            );
            await expectDbError(
                () =>
                    pg.query(
                        `INSERT INTO ai_memories (user_id, kind, content, said_on, last_seen_on, source, confidence, source_conversation_id)
                         VALUES ($1, 'life', 'x', '2026-01-01', '2026-01-01', 'chat', 'stated', $2)`,
                        [a, convoB],
                    ),
                /foreign key|ai_memories_source_convo_user_fk/i,
            );
            await expectDbError(
                () =>
                    pg.query(
                        `INSERT INTO ai_images (user_id, conversation_id, content_hash, bytes, media_type, width, height)
                         VALUES ($1, $2, 'h', 100, 'image/webp', 10, 10)`,
                        [a, convoB],
                    ),
                /foreign key|ai_images_convo_user_fk/i,
            );
            await expectDbError(
                () =>
                    pg.query(
                        `INSERT INTO duration_reports (user_id, task_id, completed_at, low_minutes, high_minutes, title, group_key, said_on)
                         VALUES ($1, $2, NOW(), 10, 20, 't', 'g', '2026-01-01')`,
                        [a, taskB],
                    ),
                /foreign key|duration_reports_task_user_fk/i,
            );
            await expectDbError(
                () =>
                    pg.query(
                        `INSERT INTO duration_reports (user_id, habit_id, target_date, low_minutes, high_minutes, title, group_key, said_on)
                         VALUES ($1, $2, '2026-01-01', 10, 20, 'h', 'g', '2026-01-01')`,
                        [a, habitB],
                    ),
                /foreign key|duration_reports_habit_user_fk/i,
            );
            await expectDbError(
                () =>
                    pg.query(
                        `INSERT INTO planning_records (user_id, task_id, kind, suggested, outcome, said_on)
                         VALUES ($1, $2, 'slot', false, 'chosen', '2026-01-01')`,
                        [a, taskB],
                    ),
                /foreign key|planning_records_task_user_fk/i,
            );
            await expectDbError(
                () =>
                    pg.query(
                        `INSERT INTO saved_focus_view_projects (focus_view_id, user_id, project_id) VALUES ($1, $2, $3)`,
                        [viewA, a, projectB],
                    ),
                /foreign key|saved_focus_view_projects_project_user_fk/i,
            );
        });
    });

    it("enforces deferred task integrity trigger (MATCH SIMPLE section_id and non-member taken_by)", async () => {
        const owner = await createUser();
        const stranger = await createUser();
        const db = getTestDb();

        const [project] = await withRls(db, owner, (tx) =>
            tx.insert(projects).values({ userId: owner, name: "P" }).returning(),
        );
        const [section] = await withRls(db, owner, (tx) =>
            tx
                .insert(taskSections)
                .values({ userId: owner, projectId: project.id, name: "S", orderIndex: 0 })
                .returning(),
        );

        await expectDbError(
            () =>
                withRls(db, owner, (tx) =>
                    tx.insert(tasks).values({
                        userId: owner,
                        projectId: null,
                        sectionId: section.id,
                        title: "Leaky section",
                        orderIndex: 0,
                    }),
                ),
            /section/i,
        );

        await expectDbError(
            () =>
                withRls(db, owner, (tx) =>
                    tx.insert(tasks).values({
                        userId: owner,
                        projectId: project.id,
                        title: "Stranger taken",
                        orderIndex: 0,
                        takenBy: stranger,
                    }),
                ),
            /taken_by|member/i,
        );
    });

    it("rejects coupled-state CHECK and participant trigger violations", async () => {
        const a = await createUser();
        const stranger = await createUser();
        const db = getTestDb();

        const [task] = await withRls(db, a, (tx) =>
            tx.insert(tasks).values({ userId: a, title: "T", orderIndex: 0 }).returning(),
        );
        const [habit] = await withRls(db, a, (tx) =>
            tx.insert(habits).values({ userId: a, title: "H", recurrenceRule: "FREQ=DAILY" }).returning(),
        );

        await expectDbError(
            () =>
                withRls(db, a, (tx) =>
                    tx.insert(aiMemories).values({
                        userId: a,
                        kind: "life",
                        content: "bad",
                        saidOn: "2026-01-01",
                        lastSeenOn: "2026-01-01",
                        source: "chat",
                        confidence: "stated",
                        status: "forgotten",
                        forgottenAt: null,
                    }),
                ),
            /ai_memories_forgotten_check/,
        );
        await expectDbError(
            () =>
                withRls(db, a, (tx) =>
                    tx.insert(aiMemories).values({
                        userId: a,
                        kind: "life",
                        content: "bad",
                        saidOn: "2026-01-01",
                        lastSeenOn: "2026-01-01",
                        source: "chat",
                        confidence: "stated",
                        status: "active",
                        scrubbedAt: new Date().toISOString(),
                    }),
                ),
            /ai_memories_scrubbed_check/,
        );
        await expectDbError(
            () =>
                withRls(db, a, (tx) =>
                    tx.insert(tasks).values({
                        userId: a,
                        title: "Reversed",
                        orderIndex: 1,
                        scheduledStart: "2026-05-01T12:00:00.000Z",
                        scheduledEnd: "2026-05-01T11:00:00.000Z",
                    }),
                ),
            /tasks_scheduled_order_check/,
        );
        await expectDbError(
            () =>
                withRls(db, a, (tx) =>
                    tx.insert(habitLogs).values({
                        userId: a,
                        habitId: habit.id,
                        targetDate: "2026-05-01",
                        status: "COMPLETED",
                        completedAt: null,
                    }),
                ),
            /habit_logs_completed_at_check/,
        );
        await expectDbError(
            () =>
                withRls(db, a, (tx) =>
                    tx.insert(devices).values({
                        userId: a,
                        installId: "i1",
                        kind: "computer",
                        label: "Browser",
                        endpoint: "https://push.example/1",
                        p256dh: null,
                        auth: null,
                    }),
                ),
            /devices_/,
        );
        await expectDbError(
            () =>
                withRls(db, a, (tx) =>
                    tx.insert(dataExports).values({
                        userId: a,
                        email: "a@example.test",
                        status: "sent",
                        completedAt: null,
                    }),
                ),
            /data_exports_completed_check/,
        );
        await expectDbError(
            () =>
                withRls(db, a, (tx) =>
                    tx.insert(notificationState).values({
                        userId: a,
                        taskId: task.id,
                        habitId: habit.id,
                        triggerId: "t1",
                    }),
                ),
            /notification_state_one_target_check/,
        );
        await expectDbError(
            () =>
                withRls(db, a, (tx) =>
                    tx.insert(routineCheers).values({
                        habitId: habit.id,
                        fromUserId: a,
                        toUserId: a,
                        targetDate: "2026-05-01",
                    }),
                ),
            /routine_cheers_no_self_check/,
        );
        await expectDbError(
            () =>
                withRls(db, a, (tx) =>
                    tx.insert(routineCheers).values({
                        habitId: habit.id,
                        fromUserId: a,
                        toUserId: stranger,
                        targetDate: "2026-05-01",
                    }),
                ),
            /cheer recipient/,
        );
        await expectDbError(
            () =>
                withRls(db, a, (tx) =>
                    tx.insert(habitTurnOrder).values({
                        habitId: habit.id,
                        userId: stranger,
                        position: 0,
                    }),
                ),
            /turn_order/,
        );
    });

    it("preserves valid cascades, triggers, Undo state, and full data export", async () => {
        const owner = await createUser();
        const guest = await createUser();
        const db = getTestDb();

        const [project] = await withRls(db, owner, (tx) =>
            tx.insert(projects).values({ userId: owner, name: "Shared" }).returning(),
        );
        await asOwner(async (pg) => {
            await pg.query(
                `INSERT INTO list_members (list_id, user_id, role, invited_by) VALUES ($1, $2, 'edit', $3)`,
                [project.id, guest, owner],
            );
        });
        const [sharedTask] = await withRls(db, owner, (tx) =>
            tx
                .insert(tasks)
                .values({ userId: owner, projectId: project.id, title: "Shared task", orderIndex: 0, takenBy: guest })
                .returning(),
        );
        const [note] = await withRls(db, owner, (tx) =>
            tx
                .insert(taskNotes)
                .values({ userId: owner, taskId: sharedTask.id, body: "One two   three four" })
                .returning(),
        );
        expect(note.wordCount).toBe(4);

        const [event] = await withRls(db, owner, (tx) =>
            tx
                .insert(personalEvents)
                .values({ userId: owner, label: "Birthday", monthDay: "05-01", emoji: "🎂" })
                .returning(),
        );
        const [notif] = await withRls(db, owner, (tx) =>
            tx.insert(notificationState).values({ userId: owner, eventId: event.id, triggerId: "ev-1" }).returning(),
        );
        expect(notif.objectType).toBe("event");
        expect(notif.objectId).toBe(event.id);
        await withRls(db, owner, (tx) =>
            tx.delete(personalEvents).where(and(eq(personalEvents.id, event.id), eq(personalEvents.userId, owner))),
        );
        const remainingNotifs = await withRls(db, owner, (tx) =>
            tx.select().from(notificationState).where(eq(notificationState.userId, owner)),
        );
        expect(remainingNotifs).toHaveLength(0);

        await withRls(db, owner, (tx) =>
            tx.select().from(sql`cadence_transfer_list(${project.id}::uuid, ${guest}::uuid)`),
        );
        const [movedTask] = await withRls(db, guest, (tx) =>
            tx.select().from(tasks).where(eq(tasks.id, sharedTask.id)),
        );
        expect(movedTask.userId).toBe(guest);
        expect(movedTask.takenBy).toBe(guest);
        const [movedNote] = await withRls(db, guest, (tx) =>
            tx.select().from(taskNotes).where(eq(taskNotes.taskId, sharedTask.id)),
        );
        expect(movedNote.userId).toBe(guest);
        const [oldOwnerMembership] = await withRls(db, guest, (tx) =>
            tx
                .select()
                .from(listMembers)
                .where(and(eq(listMembers.listId, project.id), eq(listMembers.userId, owner))),
        );
        expect(oldOwnerMembership.role).toBe("edit");

        const [timedHabit] = await withRls(db, owner, (tx) =>
            tx
                .insert(habits)
                .values({ userId: owner, title: "Meds", recurrenceRule: "FREQ=DAILY", scheduleMode: "times" })
                .returning(),
        );
        await withRls(db, owner, async (tx) => {
            await syncHabitTimes(tx, timedHabit.id, [], ["08:00", "20:00"]);
            const [log] = await tx
                .insert(habitLogs)
                .values({ userId: owner, habitId: timedHabit.id, targetDate: "2026-05-01", status: "PENDING" })
                .returning();
            await tx.insert(habitLogTimeMarks).values({
                habitLogId: log.id,
                habitId: timedHabit.id,
                wallTime: "08:00",
                status: "COMPLETED",
                markedAt: "2026-05-01T12:00:00.000Z",
            });
            await syncHabitTimes(tx, timedHabit.id, ["08:00", "20:00"], ["09:00", "20:00"]);
            const marks = await tx.select().from(habitLogTimeMarks).where(eq(habitLogTimeMarks.habitLogId, log.id));
            expect(marks.map((m) => m.wallTime)).toEqual(["09:00"]);
        });

        const [convo] = await withRls(db, owner, (tx) =>
            tx.insert(aiConversations).values({ userId: owner, title: "Chat" }).returning(),
        );
        expect(convo.lastMessageAt).toBeNull();
        await withRls(db, owner, (tx) =>
            tx.insert(aiMessages).values({
                id: "m1",
                conversationId: convo.id,
                userId: owner,
                role: "user",
                parts: [{ type: "text", text: "hello" }],
                orderIndex: 1,
            }),
        );
        const [convoAfter] = await withRls(db, owner, (tx) =>
            tx.select().from(aiConversations).where(eq(aiConversations.id, convo.id)),
        );
        expect(convoAfter.lastMessageAt).not.toBeNull();

        await withRls(db, owner, async (tx) => {
            const saved = await insertFact(tx, owner, {
                kind: "preference",
                content: "Prefers mornings for deep work",
                value: { when: { buckets: ["morning"], about: "deep work" }, avoid: "steps" },
                saidOn: "2026-05-01",
                source: "chat",
                confidence: "stated",
                conversationId: convo.id,
                messageId: "m1",
            });
            expect(saved).not.toBeNull();
            await forgetFact(tx, owner, saved!.id, "Morning preference");
            const restored = await restoreFact(tx, owner, saved!.id);
            expect(restored).not.toBeNull();
            const [mem] = await tx.select().from(aiMemories).where(eq(aiMemories.id, saved!.id));
            expect(mem.avoidOffer).toBe("steps");
            expect(mem.whenAbout).toBe("deep work");
            const buckets = await tx
                .select()
                .from(aiMemoryWhenBuckets)
                .where(eq(aiMemoryWhenBuckets.memoryId, saved!.id));
            expect(buckets.map((b) => b.bucket)).toEqual(["morning"]);

            await tx
                .delete(aiConversations)
                .where(and(eq(aiConversations.id, convo.id), eq(aiConversations.userId, owner)));
            const [afterConvoDelete] = await tx.select().from(aiMemories).where(eq(aiMemories.id, saved!.id));
            expect(afterConvoDelete.sourceConversationId).toBeNull();
            expect(afterConvoDelete.sourceMessageId).toBeNull();
        });

        const exportedJson = await withRls(db, owner, (tx) =>
            buildExport(tx, { userId: owner, email: "owner@example.test" }),
        );
        const exported = JSON.parse(exportedJson) as { data: Record<string, unknown[]> };
        expect(exported.data.habit_times).toBeDefined();
        expect(exported.data.ai_memory_when_buckets).toBeDefined();
        expect(exported.data.task_tags).toBeDefined();
        expect(exported.data.saved_focus_view_states).toBeDefined();
        expect(exported.data.mcp_connection_scopes).toBeDefined();
    });
});
