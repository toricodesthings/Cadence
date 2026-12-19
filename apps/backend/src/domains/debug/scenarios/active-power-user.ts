import { eq } from "drizzle-orm";
import { insertHabitSchema } from "@cadence/contracts/habit";
import { insertInboxItemSchema, insertInboxSectionSchema } from "@cadence/contracts/inbox";
import { insertProjectSchema } from "@cadence/contracts/project";
import { insertSubtaskSchema } from "@cadence/contracts/subtask";
import { insertTagSchema } from "@cadence/contracts/tag";
import type { insertTaskSchema } from "@cadence/contracts/task";
import { wallTimeOf } from "@cadence/domain/time";
import type { z } from "zod";
import {
    aiMemories,
    habitLogs,
    habitTags,
    habits,
    inboxItems,
    inboxSections,
    personalEvents,
    projects,
    savedFocusViews,
    subtasks,
    tags,
    taskMetrics,
    taskNlpMetadata,
    taskNotes,
    taskSections,
    taskTags,
    tasks,
    usageEvents,
    userMetrics,
    users,
} from "../../../db/schema";
import { userZone } from "../../../platform/user-zone";
import type { Tx } from "../../../types/db";
import {
    createSeedTask,
    createSeedTaskNote,
    parseSeed,
    seedClock,
    seedDate,
    seedDateTime,
    seedSectionSchema,
} from "../debug-seed";
import { seedAiShowcaseConversation } from "./ai-showcase-conversation";

function req<T>(row: T | undefined, label: string): T {
    if (!row) throw new Error(`Seed error: ${label} not found`);
    return row;
}

function startedOn(today: string, yearsAgo: number): string {
    const [y, md] = [Number(today.slice(0, 4)) - yearsAgo, today.slice(5)];
    const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    return `${y}-${md === "02-29" && !leap ? "02-28" : md}`;
}

export async function seed(db: Tx, userId: string) {
    const zone = await userZone(db, userId);
    const clock = seedClock(zone);
    const d = (offset: number) => seedDate(clock, offset);
    const dt = (offset: number, h = 12, m = 0) => seedDateTime(clock, offset, h, m);
    const task = (orderIndex: number, input: Omit<z.input<typeof insertTaskSchema>, "orderIndex">) =>
        createSeedTask(userId, { state: "ACTIVE", ...input, orderIndex }, zone);

    const seededProjects = await db
        .insert(projects)
        .values(
            (
                [
                    ["Feature Launch", undefined],
                    ["Client Ops", "glacier"],
                    ["Home Reset", "emerald"],
                    ["Spring Semester", "rose"],
                ] as const
            ).map(([name, colorAccent]) =>
                parseSeed(insertProjectSchema, userId, { name, ...(colorAccent && { colorAccent }) }),
            ),
        )
        .returning();
    const projectId = (name: string) =>
        req(
            seededProjects.find((p) => p.name === name),
            `project "${name}"`,
        ).id;
    const [launchId, opsId, homeId, springId] = [
        projectId("Feature Launch"),
        projectId("Client Ops"),
        projectId("Home Reset"),
        projectId("Spring Semester"),
    ];

    const seededSections = await db
        .insert(taskSections)
        .values(
            (
                [
                    [null, "Today", 0],
                    [null, "Later This Week", 1],
                    [launchId, "Today", 0],
                    [launchId, "Later This Week", 1],
                    [opsId, "Today", 0],
                    [opsId, "Later This Week", 1],
                    [homeId, "Later This Week", 0],
                    [springId, "Weekly Anchors", 0],
                ] as const
            ).map(([pId, name, orderIndex]) =>
                parseSeed(seedSectionSchema, userId, { name, orderIndex, projectId: pId }),
            ),
        )
        .returning();
    const secId = (pId: string | null, name: string) =>
        req(
            seededSections.find((s) => s.projectId === pId && s.name === name),
            `section "${name}"`,
        ).id;

    const seededInboxSections = await db
        .insert(inboxSections)
        .values(
            ["Capture", "Errands", "Reference"].map((name, orderIndex) =>
                parseSeed(insertInboxSectionSchema, userId, { name, orderIndex }),
            ),
        )
        .returning();
    const inboxSecId = (name: string) =>
        req(
            seededInboxSections.find((s) => s.name === name),
            `inbox section "${name}"`,
        ).id;

    const seededTags = await db
        .insert(tags)
        .values(
            (
                [
                    ["Deep Work", "#f2cc60"],
                    ["Admin", "#79c0ff"],
                    ["Home", "#7ee787"],
                    ["Follow-up", "#f472b6"],
                ] as const
            ).map(([name, color]) => parseSeed(insertTagSchema, userId, { name, color })),
        )
        .returning();
    const tagId = (name: string) =>
        req(
            seededTags.find((t) => t.name === name),
            `tag "${name}"`,
        ).id;

    const seededTasks = await db
        .insert(tasks)
        .values([
            task(1, {
                projectId: launchId,
                sectionId: secId(launchId, "Today"),
                title: "Draft launch announcement",
                content: "Include retention numbers and revised CTA.",
                scheduledStart: dt(0, 14),
                scheduledEnd: dt(0, 15, 30),
                durationEstimate: 90,
                priority: 3,
                isPinned: true,
                reminderAt: dt(0, 13, 30),
                effort: 2,
            }),
            task(2, {
                sectionId: secId(null, "Today"),
                title: "Call landlord about hallway leak",
                dueDate: d(0),
                priority: 4,
                isPinned: true,
                reminderAt: dt(0, 16),
                effort: 1,
            }),
            task(3, {
                projectId: opsId,
                sectionId: secId(opsId, "Today"),
                title: "Reconcile subscription invoices",
                scheduledStart: dt(0, 10),
                scheduledEnd: dt(0, 10, 30),
                durationEstimate: 30,
                priority: 2,
                effort: 1,
            }),
            task(4, {
                projectId: opsId,
                sectionId: secId(opsId, "Today"),
                title: "Wait for legal sign-off",
                state: "WAITING",
                waitingOn: "external counsel",
                waitingReminder: dt(1, 15),
                effort: 1,
            }),
            task(5, {
                projectId: opsId,
                sectionId: secId(opsId, "Later This Week"),
                title: "Prepare weekly reset notes",
                dueDate: d(1),
                recurrenceRule: "FREQ=WEEKLY;BYDAY=MO",
                priority: 1,
            }),
            task(6, {
                sectionId: secId(null, "Later This Week"),
                title: "Outline Q2 research themes",
                content: "Collect wins, friction points, and three testable hypotheses for the next cycle.",
                durationEstimate: 120,
                effort: 3,
            }),
            task(7, {
                projectId: homeId,
                sectionId: secId(homeId, "Later This Week"),
                title: "Stage weekend reset window",
                dueDate: d(2),
                endDate: d(3),
                priority: 1,
                effort: 2,
            }),
            task(8, {
                projectId: launchId,
                sectionId: secId(launchId, "Later This Week"),
                title: "Pack samples for studio shoot",
                scheduledStart: dt(1, 16),
                scheduledEnd: dt(1, 17),
                durationEstimate: 60,
                timezoneLocked: true,
                priority: 1,
                notBefore: d(1),
                effort: 2,
            }),
            task(9, {
                projectId: launchId,
                title: "Ship retrospective notes",
                content: "Published after the team recap.",
                state: "COMPLETE",
                dueDate: d(-1),
                priority: 1,
            }),
            task(10, { projectId: homeId, title: "Archive 2025 receipts", state: "ARCHIVED", dueDate: d(-3) }),
            task(11, {
                projectId: opsId,
                sectionId: secId(opsId, "Later This Week"),
                title: "Clear inbox to zero",
                scheduledStart: dt(3, 13),
                scheduledEnd: dt(3, 13, 45),
                durationEstimate: 45,
                recurrenceRule: "FREQ=WEEKLY;BYDAY=TH",
                effort: 2,
            }),
            task(12, { title: "Book dentist follow-up", dueDate: d(5), reminderAt: dt(4, 18), effort: 1 }),
            task(13, {
                projectId: springId,
                sectionId: secId(springId, "Weekly Anchors"),
                title: "Calculus II lecture",
                content: "Recurring timetable clock for Tuesday and Thursday mornings during the spring term.",
                interactionMode: "timetable",
                scheduledStart: "2026-03-10T09:30:00.000Z",
                scheduledEnd: "2026-03-10T10:45:00.000Z",
                durationEstimate: 75,
                timezoneLocked: true,
                recurrenceRule: "FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20260502T235959Z",
                priority: 2,
                effort: 2,
            }),
        ])
        .returning();

    const notifTasks = await db
        .insert(tasks)
        .values([
            task(20, {
                projectId: launchId,
                title: "Review analytics dashboard mockups",
                content: "Check the latest Figma frames from design.",
                reminderAt: dt(0, Math.max(Number(wallTimeOf(new Date(), zone).slice(0, 2)) - 1, 0)),
                reminderSilenced: false,
                priority: 3,
                effort: 2,
            }),
            task(21, {
                projectId: opsId,
                title: "Send revised proposal to Acme Corp",
                dueDate: d(0),
                priority: 4,
                effort: 1,
            }),
            task(22, { title: "Follow up on venue booking", dueDate: d(-1), priority: 2, effort: 1 }),
        ])
        .returning();

    await db
        .insert(tasks)
        .values([
            task(30, { title: "Brainstorm podcast episode topics", effort: 2 }),
            task(31, { title: "Research ergonomic keyboard options", effort: 1 }),
        ]);

    const allTasks = [...seededTasks, ...notifTasks];
    const taskId = (title: string) =>
        req(
            allTasks.find((t) => t.title === title),
            `task "${title}"`,
        ).id;

    const seededSubtasks = await db
        .insert(subtasks)
        .values(
            (
                [
                    ["Draft launch announcement", "Pull retention numbers", true, 1],
                    ["Draft launch announcement", "Trim CTA copy", false, 2],
                    ["Draft launch announcement", "Send to brand review", false, 3],
                    ["Outline Q2 research themes", "Review interview notes", true, 1],
                    ["Outline Q2 research themes", "Cluster themes", false, 2],
                    ["Outline Q2 research themes", "Write three hypotheses", false, 3],
                ] as const
            ).map(([t, title, isComplete, orderIndex]) =>
                parseSeed(insertSubtaskSchema, userId, { title, orderIndex }, { taskId: taskId(t), isComplete }),
            ),
        )
        .returning();

    await db.insert(taskMetrics).values([
        {
            userId,
            taskId: taskId("Draft launch announcement"),
            rescheduleCount: 2,
            delayCount: 1,
            firstScheduled: d(-2),
        },
        {
            userId,
            taskId: taskId("Ship retrospective notes"),
            rescheduleCount: 1,
            delayCount: 0,
            createdToDone: 2880,
            firstScheduled: d(-3),
            completedAt: dt(-1, 17),
        },
    ]);

    await db.insert(taskTags).values(
        (
            [
                ["Draft launch announcement", "Deep Work"],
                ["Draft launch announcement", "Admin"],
                ["Call landlord about hallway leak", "Home"],
                ["Reconcile subscription invoices", "Admin"],
                ["Wait for legal sign-off", "Follow-up"],
                ["Prepare weekly reset notes", "Admin"],
                ["Outline Q2 research themes", "Deep Work"],
                ["Stage weekend reset window", "Home"],
                ["Pack samples for studio shoot", "Follow-up"],
                ["Book dentist follow-up", "Home"],
                ["Calculus II lecture", "Deep Work"],
                ["Review analytics dashboard mockups", "Deep Work"],
                ["Send revised proposal to Acme Corp", "Follow-up"],
            ] as const
        ).map(([t, tag]) => ({ taskId: taskId(t), tagId: tagId(tag) })),
    );

    const seededHabits = await db
        .insert(habits)
        .values([
            parseSeed(
                insertHabitSchema,
                userId,
                {
                    title: "Morning review",
                    description: "Open Cadence before messages.",
                    recurrenceRule: "FREQ=DAILY",
                    targetTime: "07:30",
                    reminderEnabled: true,
                    colorAccent: "lantern",
                    notes: "Best paired with tea and a five-minute calendar sweep.",
                },
                { totalCompletions: 24, totalSkips: 3, currentStreak: 4, longestStreak: 11 },
            ),
            parseSeed(
                insertHabitSchema,
                userId,
                {
                    title: "Hydrate before coffee",
                    description: "One full glass of water before caffeine.",
                    recurrenceRule: "FREQ=DAILY",
                    reminderEnabled: false,
                    colorAccent: "glacier",
                },
                { totalCompletions: 17, totalSkips: 2, currentStreak: 2, longestStreak: 6 },
            ),
            parseSeed(
                insertHabitSchema,
                userId,
                {
                    title: "Strength session",
                    description: "A short lift or resistance circuit.",
                    recurrenceRule: "FREQ=DAILY",
                    targetTime: "18:00",
                    reminderEnabled: true,
                    colorAccent: "emerald",
                },
                { totalCompletions: 12, totalSkips: 1, currentStreak: 1, longestStreak: 4 },
            ),
            parseSeed(
                insertHabitSchema,
                userId,
                {
                    title: "Archive bedside reading",
                    description: "Legacy habit kept for archive view testing.",
                    recurrenceRule: "FREQ=DAILY",
                    targetTime: "21:30",
                    reminderEnabled: false,
                    colorAccent: "rose",
                    archived: true,
                    notes: "No longer active, but useful for archived-state QA.",
                },
                { totalCompletions: 8, totalSkips: 5, currentStreak: 0, longestStreak: 3 },
            ),
        ])
        .returning();
    const habitId = (title: string) =>
        req(
            seededHabits.find((h) => h.title === title),
            `habit "${title}"`,
        ).id;

    await db.insert(habitLogs).values(
        (
            [
                ["Morning review", "COMPLETED", -3, 7, 42],
                ["Morning review", "COMPLETED", -2, 7, 40],
                ["Morning review", "COMPLETED", -1, 7, 38],
                ["Hydrate before coffee", "SKIPPED", -2],
                ["Hydrate before coffee", "COMPLETED", -1, 9, 5],
                ["Strength session", "COMPLETED", -2, 18, 50],
                ["Strength session", "PENDING", 0],
                ["Archive bedside reading", "COMPLETED", -4, 21, 55],
            ] as const
        ).map(([h, status, off, hr, min]) => ({
            userId,
            habitId: habitId(h),
            status,
            targetDate: d(off),
            ...(hr !== undefined && { completedAt: dt(off, hr, min ?? 0) }),
        })),
    );

    await db.insert(habitTags).values([
        { userId, habitId: habitId("Morning review"), tagId: tagId("Admin") },
        { userId, habitId: habitId("Strength session"), tagId: tagId("Home") },
    ]);

    const seededInboxItems = await db
        .insert(inboxItems)
        .values(
            (
                [
                    ["Capture", 0, "Review customer interview transcript and pull quotable lines"],
                    ["Errands", 1, "Pick up prescription before 6 PM"],
                    ["Reference", 2, "Save the campaign teardown deck for next quarter planning"],
                    [null, 3, "Ask Maya whether the onboarding checklist needs legal review"],
                ] as const
            ).map(([sec, orderIndex, rawText]) =>
                parseSeed(
                    insertInboxItemSchema,
                    userId,
                    { orderIndex, rawText, ...(sec && { sectionId: inboxSecId(sec) }) },
                    { processed: false },
                ),
            ),
        )
        .returning();

    const today = d(0);
    await db.insert(aiMemories).values(
        (
            [
                ["preference", "stated", "Prefers deep work between 9 AM and noon when the inbox is empty."],
                ["life", "observed", "Weekly reset usually happens on Monday afternoon after the inbox is processed."],
                ["quirk", "stated", "Groups home errands into a single evening block."],
            ] as const
        ).map(([kind, confidence, content]) => ({
            userId,
            kind,
            content,
            saidOn: today,
            lastSeenOn: today,
            source: "chat" as const,
            confidence,
        })),
    );

    const [metrics] = await db
        .insert(userMetrics)
        .values({ userId, rescheduleVelocity: 1.6, currentBurnoutIndex: 34, lastCalculatedAt: dt(0, 6) })
        .returning();

    await db
        .insert(taskNotes)
        .values([
            createSeedTaskNote(
                userId,
                taskId("Draft launch announcement"),
                "## Key Points\n\n- Retention up 14% QoQ\n- New onboarding funnel live\n- CTA needs A/B variant copy\n\nCheck with design before finalising the hero.",
            ),
            createSeedTaskNote(
                userId,
                taskId("Outline Q2 research themes"),
                "# Research Themes\n\n## Wins\n- Reduced churn by 8%\n- NPS score improved\n\n## Friction\n- Onboarding drop-off at step 3\n- Mobile sessions shorter than expected\n\n## Hypotheses\n1. Guided tour reduces drop-off\n2. Push notifications improve retention\n3. Simplified dashboard increases engagement",
            ),
        ]);

    await db.insert(taskNlpMetadata).values([
        {
            userId,
            taskId: taskId("Call landlord about hallway leak"),
            parserVersion: "2.0.0",
            sourceSurface: "quick_add",
            rawInput: "call landlord about hallway leak today p4",
            cleanedTitle: "Call landlord about hallway leak",
            confidenceTier: "high",
            parseResult: { dueDate: "today", priority: 4, tokens: ["call", "landlord", "about", "hallway", "leak"] },
            isCurrent: true,
        },
        {
            userId,
            taskId: taskId("Book dentist follow-up"),
            parserVersion: "2.0.0",
            sourceSurface: "inline_add",
            rawInput: "book dentist follow-up next friday",
            cleanedTitle: "Book dentist follow-up",
            confidenceTier: "medium",
            parseResult: { dueDate: "next friday", tokens: ["book", "dentist", "follow-up"] },
            isCurrent: true,
        },
    ]);

    const seededViews = await db
        .insert(savedFocusViews)
        .values([
            {
                userId,
                name: "Deep Work Only",
                definition: { tagIds: [tagId("Deep Work")], states: ["ACTIVE"] },
                isPinned: true,
                source: "composed",
                orderIndex: 0,
            },
            {
                userId,
                name: "This Week",
                definition: { dateRange: "this_week", states: ["ACTIVE"] },
                isPinned: true,
                source: "preset",
                orderIndex: 1,
            },
            {
                userId,
                name: "Overdue Review",
                definition: { overdue: true, states: ["ACTIVE"] },
                isPinned: false,
                source: "composed",
                orderIndex: 2,
            },
        ])
        .returning();

    const seededEvents = await db
        .insert(personalEvents)
        .values(
            (
                [
                    ["First coffee date", 0, "☕", true, 2],
                    ["Mom's Birthday", 4, "🎂", true, null],
                    ["Cadence launch day", 11, "🚀", false, 1],
                    ["Move-in anniversary", 26, "🏡", true, 4],
                    ["Wedding anniversary", 63, "💍", true, 7],
                ] as const
            ).map(([label, off, emoji, notify, yrs]) => {
                const date = d(off);
                return {
                    userId,
                    label,
                    monthDay: date.slice(5),
                    emoji,
                    notify,
                    startedOn: yrs === null ? null : startedOn(date, yrs),
                };
            }),
        )
        .returning();

    await seedAiShowcaseConversation(db, userId, {
        clock,
        tasks: allTasks,
        habits: seededHabits,
        inboxItems: seededInboxItems,
        projects: seededProjects,
        sections: seededSections,
        tags: seededTags,
        subtasks: seededSubtasks,
        personalEvents: seededEvents,
        focusViews: seededViews,
        metrics,
    });

    await db.insert(usageEvents).values(
        (
            [
                ["schedule.open", { route: "/schedule", surface: "schedule", input_method: "click" }],
                ["capture.submitted", { route: "/tasks", surface: "quick_add", object_type: "capture" }],
                ["nlp.parse_completed", { surface: "quick_add", confidence_tier: "high", latency_ms: 148 }],
                ["task.create", { route: "/tasks", surface: "inline_add", object_type: "task" }],
                ["task.quick_action_used", { route: "/tasks", object_type: "task", outcome: "complete" }],
                [
                    "schedule.drop_completed",
                    { route: "/schedule", input_method: "dnd", object_type: "task", outcome: "timed" },
                ],
                ["event.context_menu_opened", { route: "/events", input_method: "context_menu", object_type: "event" }],
                ["reminder.presented", { route: "/tasks", object_type: "task", outcome: "due_today" }],
            ] as const
        ).map(([event, metadata]) => ({ userId, event, metadata })),
    );

    await db
        .update(users)
        .set({
            timeZone: zone,
            settings: {
                tasks: { defaultDueDate: null, hideTrash: false, hideCompleted: false },
                dateTime: { weekStart: "Sunday", timezone: "device", timeDisplay: "12h" },
                location: {
                    mode: "approximate",
                    countryCode: null,
                    subdivisionCode: null,
                    city: null,
                    promptDismissedAt: null,
                },
                calendar: { holidays: { enabled: true }, personalEvents: { enabled: true } },
                notifications: {
                    email: true,
                    browser: false,
                    taskReminders: true,
                    habitReminders: true,
                    dueDateAlerts: true,
                },
                shortcuts: {},
            },
        })
        .where(eq(users.id, userId));
}
