import type { Tx } from "../../../types/db";
import {
    aiConversations,
    aiMemories,
    aiMessages,
    inboxItems,
    type habits,
    type personalEvents,
    type projects,
    type savedFocusViews,
    type subtasks,
    type tags,
    type tasks,
    type userMetrics,
} from "../../../db/schema";
import { seedDate, seedDateTime, type SeedClock } from "../debug-seed";
import { createTasks, setTaskState } from "../../tasks/tasks.service";
import { resolveHabit } from "../../habits/habits.service";
import { hydrateHabitRows } from "../../habits/habits.service";
import { hydrateFocusViews } from "../../settings/focus-presets";
import { processCapture } from "../../inbox/inbox.service";
import { createProject } from "../../projects/projects.service";
import { routinesDue } from "../../ai/tools/calendar";
import { toMinimalEvent } from "../../ai/tools/events";
import { toMinimalFocusView } from "../../ai/tools/focus-views";
import { HELP_TOPICS } from "../../ai/tools/help";
import {
    toMinimalHabit,
    toMinimalInboxItem,
    toMinimalProject,
    toMinimalTag,
    toMinimalTask,
} from "../../ai/tools/projections";

type TaskRow = typeof tasks.$inferSelect;
type MetricsRow = typeof userMetrics.$inferSelect;

interface ShowcaseRefs {
    clock: SeedClock;
    tasks: TaskRow[];
    habits: (typeof habits.$inferSelect)[];
    inboxItems: (typeof inboxItems.$inferSelect)[];
    projects: (typeof projects.$inferSelect)[];
    sections: { id: string; name: string; projectId: string | null }[];
    tags: (typeof tags.$inferSelect)[];
    subtasks: (typeof subtasks.$inferSelect)[];
    personalEvents: (typeof personalEvents.$inferSelect)[];
    focusViews: (typeof savedFocusViews.$inferSelect)[];
    metrics: MetricsRow;
}

const TZ = "UTC";
const step = { type: "step-start" };
const text = (value: string) => ({ type: "text", text: value, state: "done" });

function find<T>(rows: T[], match: (row: T) => boolean, label: string): T {
    const row = rows.find(match);
    if (!row) throw new Error(`Seed error: ${label} not found`);
    return row;
}

export async function seedAiShowcaseConversation(db: Tx, userId: string, refs: ShowcaseRefs) {
    let callSeq = 0;
    const read = (name: string, input: unknown, output: unknown) => ({
        type: `tool-${name}`,
        toolCallId: `call_seed_${++callSeq}`,
        state: "output-available",
        input,
        output,
    });
    const wait = (name: string, input: unknown) => ({
        type: `tool-${name}`,
        toolCallId: `call_seed_${++callSeq}`,
        state: "approval-requested",
        input,
        approval: { id: `approval_seed_${callSeq}` },
    });
    const waitList = (calls: [string, unknown][]) => calls.map(([name, input]) => wait(name, input));
    const approved = (name: string, input: unknown, output: unknown, isAutomatic = false) => ({
        ...read(name, input, output),
        approval: { id: `approval_seed_${callSeq}`, approved: true, ...(isAutomatic && { isAutomatic }) },
    });
    const declined = (name: string, input: unknown, reason: string) => ({
        type: `tool-${name}`,
        toolCallId: `call_seed_${++callSeq}`,
        state: "output-denied",
        input,
        approval: { id: `approval_seed_${callSeq}`, approved: false, reason },
    });
    const user = (minute: number, msg: string) => ({ role: "user" as const, minute, parts: [text(msg)] });
    const assistant = (minute: number, ...parts: unknown[]) => ({ role: "assistant" as const, minute, parts });

    const { clock } = refs;
    const d = (offset: number) => seedDate(clock, offset);
    const dt = (offset: number, h: number, m = 0) => seedDateTime(clock, offset, h, m);
    const today = d(0);
    const weekEnd = d(6);
    const task = (t: string) => find(refs.tasks, (r) => r.title === t, `task "${t}"`);
    const habit = (t: string) => find(refs.habits, (r) => r.title === t, `habit "${t}"`);
    const inbox = (p: string) => find(refs.inboxItems, (r) => r.rawText.startsWith(p), `inbox "${p}"`);
    const project = (n: string) => find(refs.projects, (r) => r.name === n, `project "${n}"`);
    const section = (pId: string, n: string) =>
        find(refs.sections, (r) => r.projectId === pId && r.name === n, `section "${n}"`);
    const tag = (n: string) => find(refs.tags, (r) => r.name === n, `tag "${n}"`);
    const subtask = (t: string) => find(refs.subtasks, (r) => r.title === t, `subtask "${t}"`);
    const event = (l: string) => find(refs.personalEvents, (r) => r.label === l, `event "${l}"`);
    const view = (n: string) => find(refs.focusViews, (r) => r.name === n, `focus view "${n}"`);
    const mini = (row: TaskRow) => toMinimalTask(row, TZ);

    const [invoices, venue, acme, receipts, launch, q2] = [
        task("Reconcile subscription invoices"),
        task("Follow up on venue booking"),
        task("Send revised proposal to Acme Corp"),
        task("Archive 2025 receipts"),
        task("Draft launch announcement"),
        task("Outline Q2 research themes"),
    ];
    const [clientOps, featureLaunch, homeReset] = [
        project("Client Ops"),
        project("Feature Launch"),
        project("Home Reset"),
    ];
    const [hydrate, strength] = [habit("Hydrate before coffee"), habit("Strength session")];
    const [transcript, prescription, teardown, askMaya] = [
        inbox("Review customer interview"),
        inbox("Pick up prescription"),
        inbox("Save the campaign teardown"),
        inbox("Ask Maya"),
    ];
    const [followUp, admin] = [tag("Follow-up"), tag("Admin")];

    const [passport] = await db
        .insert(inboxItems)
        .values({ userId, rawText: "Renew passport before March", captureKind: "task", orderIndex: 10 })
        .returning();
    const [remembered] = await db
        .insert(aiMemories)
        .values({
            userId,
            kind: "preference",
            content: "Prefers one question at a time when things are busy",
            saidOn: today,
            lastSeenOn: today,
            source: "explicit",
            confidence: "stated",
            pinned: true,
        })
        .returning();

    await setTaskState(db, userId, [invoices.id], "COMPLETE");
    const slidesDraft = {
        title: "Prep slides for client review",
        note: "Pull Q3 numbers and the revised timeline.",
        subtasks: ["Pull Q3 numbers", "Update the timeline slide"],
        scheduledStart: dt(2, 13),
        scheduledEnd: dt(2, 14),
        durationEstimate: 60,
        projectId: clientOps.id,
        priority: 2 as const,
    };
    const slidesCreated = await createTasks(db, userId, [slidesDraft]);
    const hydrateLog = await resolveHabit(db, userId, hydrate.id, { targetDate: today, status: "COMPLETED" });
    const strengthLog = await resolveHabit(db, userId, strength.id, { targetDate: today, status: "SKIPPED" });
    const transcriptDraft = {
        title: "Pull quotable lines from customer interview",
        dueDate: d(3),
        durationEstimate: 45,
        projectId: featureLaunch.id,
    };
    const { task: transcriptTask } = await processCapture(db, userId, transcript.id, {
        ...transcriptDraft,
        scheduledStart: null,
        tagIds: [],
    });
    const planningDraft = { name: "Q3 Planning", emoji: "🧭", colorAccent: "luminous-amber" };
    const planning = await createProject(db, userId, planningDraft);

    const {
        rescheduleVelocity,
        currentBurnoutIndex,
        completionRatio,
        overdueCarryLoad,
        habitAdherenceRate,
        scheduleDensity,
    } = refs.metrics;
    const metrics = {
        rescheduleVelocity,
        currentBurnoutIndex,
        completionRatio,
        overdueCarryLoad,
        habitAdherenceRate,
        scheduleDensity,
    };
    const activeTasks = refs.tasks.filter((t) => t.state === "ACTIVE" || t.state === "WAITING");
    const todayTasks = activeTasks.filter((t) => (t.scheduledStart ?? t.dueDate)?.slice(0, 10) === today).map(mini);
    const inWeek = activeTasks.filter((t) => {
        const day = (t.scheduledStart ?? t.dueDate)?.slice(0, 10);
        return !!day && day >= today && day <= weekEnd;
    });
    const activeHabits = (
        await hydrateHabitRows(
            db,
            refs.habits.filter((h) => !h.archived),
        )
    ).map((h) => ({
        ...h,
        totalCompletions: 0,
        currentStreak: 0,
        longestStreak: 0,
    }));

    const [conversation] = await db
        .insert(aiConversations)
        .values({ userId, title: "Planning a heavy day", lastMessageAt: dt(0, 9, 18) })
        .returning();

    const momBirthday = event("Mom's Birthday");
    const turns = [
        user(0, "Morning! What's on my plate today? I feel a bit behind."),
        assistant(
            1,
            step,
            read("get_user_metrics", {}, { metrics }),
            read("get_tasks", { dueWindow: "today", limit: 20 }, { tasks: todayTasks, count: todayTasks.length }),
            read("get_tasks", { dueWindow: "overdue", limit: 20 }, { tasks: [mini(venue)], count: 1 }),
            read(
                "get_schedule_window",
                { start: today, end: weekEnd, limit: 50 },
                {
                    range: { start: today, end: weekEnd, timezone: TZ },
                    tasks: inWeek.map(mini),
                    routines: routinesDue(activeHabits, today, weekEnd, today),
                },
            ),
            read(
                "find_time",
                { taskId: venue.id, day: d(1) },
                {
                    ok: true,
                    task: { id: venue.id, title: venue.title, minutes: 30 },
                    day: d(1),
                    proposals: [
                        {
                            start: `${d(1)}T09:00:00-04:00`,
                            end: `${d(1)}T09:30:00-04:00`,
                            label: "Tomorrow 9:00–9:30 AM",
                            gap: true,
                        },
                    ],
                },
            ),
            read(
                "fit_day",
                { day: today },
                {
                    ok: true,
                    day: today,
                    placed: [
                        {
                            id: venue.id,
                            title: venue.title,
                            start: `${today}T16:00:00-04:00`,
                            end: `${today}T16:30:00-04:00`,
                            label: "4:00–4:30 PM",
                        },
                    ],
                    didntFit: [],
                    notSized: [],
                    gaps: true,
                },
            ),
            read(
                "get_habit_status_today",
                {},
                {
                    date: today,
                    statuses: routinesDue(activeHabits, today, today, today).map((h) => ({
                        habitId: h.id,
                        title: h.title,
                        status: "PENDING",
                    })),
                },
            ),
            step,
            text(
                "Today is full but doable. You have **the launch announcement block at 2 PM**, the " +
                    "invoice reconcile, the Acme proposal, and a call to your landlord.\n\n" +
                    "One thing slipped: **Follow up on venue booking** was due yesterday. " +
                    "Want me to move it to tomorrow so it stops nagging you?",
            ),
            declined("reschedule_tasks", { taskIds: [venue.id], targetDate: d(1) }, "Not answered"),
        ),
        user(
            4,
            "Invoices are already done, mark them off. And add a task to prep slides for the client review in two days.",
        ),
        assistant(
            5,
            step,
            read("get_tasks", { query: "invoice", limit: 20 }, { tasks: [mini(invoices)], count: 1 }),
            read("get_projects", {}, { projects: refs.projects.map((p) => toMinimalProject(p, refs.sections)) }),
            step,
            text("Nice, that's one off the list. I put the slides in **Client Ops** as a one-hour block."),
            approved("set_task_state", { taskIds: [invoices.id], state: "COMPLETE" }, { updated: 1 }),
            approved("create_tasks", { tasks: [slidesDraft] }, { created: slidesCreated }),
        ),
        user(5, "Actually, when's the review again?"),
        assistant(
            5,
            step,
            read(
                "ask_user",
                {
                    question: "Which review do you mean?",
                    options: [
                        { label: "The client review", description: "In two days, with the slides" },
                        { label: "Something else" },
                    ],
                },
                { asked: true },
            ),
        ),
        user(8, "I drank water before coffee today! Log that. Skip strength though, my back is sore."),
        assistant(
            9,
            step,
            read(
                "get_habits",
                { includeArchived: false, limit: 20 },
                { habits: activeHabits.map((h) => toMinimalHabit(h, today)) },
            ),
            read(
                "get_habit_history",
                { start: d(-2), end: d(-1) },
                {
                    range: { start: d(-2), end: d(-1) },
                    routines: routinesDue(activeHabits, d(-2), d(-1), today, clock.zone).map((h) => ({
                        habitId: h.id,
                        title: h.title,
                        due: h.days.length,
                        missed: h.days,
                    })),
                },
            ),
            step,
            text("Good call resting your back. Here are both check-ins:"),
            approved(
                "log_habit",
                { habitId: hydrate.id, status: "COMPLETED", targetDate: today },
                { status: "COMPLETED", currentStreak: hydrateLog.habit.currentStreak },
                true,
            ),
            approved(
                "log_habit",
                { habitId: strength.id, status: "SKIPPED", targetDate: today },
                { status: "SKIPPED", currentStreak: strengthLog.habit.currentStreak },
                true,
            ),
        ),
        user(12, "Can you tidy up my inbox?"),
        assistant(
            13,
            step,
            read(
                "get_inbox_items",
                { includeProcessed: false, limit: 20 },
                { items: refs.inboxItems.map(toMinimalInboxItem) },
            ),
            read("get_tags", {}, { tags: refs.tags.map(toMinimalTag) }),
            step,
            text(
                "Four captures in there. The interview transcript is real work for the launch, so I drafted it as a task. " +
                    "The teardown deck feeds next quarter, so it could live in a new list once you say yes to it. " +
                    "I also suggested an **Errands** tag for things like the prescription.",
            ),
            approved(
                "create_tasks",
                { tasks: [{ inboxItemId: transcript.id, ...transcriptDraft }] },
                { created: [{ inboxItemId: transcript.id, taskId: transcriptTask.id, title: transcriptTask.title }] },
            ),
            approved("create_project", planningDraft, { projectId: planning.id, name: planning.name }),
            declined("create_tag", { name: "Errands", color: "default" }, "Declined"),
        ),
        user(
            15,
            "Skip the tag. Random thought: renew my passport before March. Also the 2025 receipts task can go, " +
                `and put the Acme proposal on hold until Maya signs off. Oh, and I still need to ${prescription.rawText.toLowerCase()}, ` +
                "plus the essay on the handout I photographed. Give Strength an emoji, set up a nightly 9:30 stretch routine, add Sam's birthday on Nov 3, " +
                "make Mom's cake emoji a flower, drop the launch-day event, and in Client Ops add a Waiting section, " +
                "rename Today to Now and drop Later This Week.",
        ),
        assistant(
            16,
            step,
            read(
                "capture_to_inbox",
                { rawText: passport.rawText, captureKind: "task" },
                { item: { id: passport.id, rawText: passport.rawText }, deduped: false },
            ),
            read(
                "recall",
                { query: "one question at a time" },
                { ok: true, facts: [{ id: remembered.id, text: remembered.content, saidOn: today }] },
            ),
            read("search_past_chats", { query: "passport", after: d(-30) }, { ok: true, chats: [] }),
            read(
                "remember",
                { action: "save", kind: "preference", text: remembered.content },
                { ok: true, action: "saved", id: remembered.id, text: remembered.content },
            ),
            read("get_events", {}, { today, events: [toMinimalEvent(momBirthday, today)] }),
            read(
                "get_task_detail",
                { taskId: acme.id },
                { task: mini(acme), subtasks: [], tags: [], note: { text: "", truncated: false, version: 0 } },
            ),
            step,
            text(
                "Passport is saved to Capture. Below: Acme on hold for Maya, the checklist changes, " +
                    "deleting the receipts task for good, and the two new tasks.",
            ),
            ...waitList([
                ["set_task_state", { taskIds: [acme.id], state: "WAITING", waitingOn: "Maya: legal review" }],
                [
                    "update_tasks",
                    {
                        taskIds: [acme.id],
                        patch: { appendNote: "Waiting on Maya's legal review before sending.", noteVersion: 0 },
                    },
                ],
                ["edit_subtasks", { taskId: acme.id, add: ["Send redlines to Maya"] }],
                [
                    "edit_subtasks",
                    {
                        taskId: q2.id,
                        update: [{ subtaskId: subtask("Cluster themes").id, isComplete: true }],
                        remove: [{ subtaskId: subtask("Write three hypotheses").id, title: "Write three hypotheses" }],
                    },
                ],
                ["delete_tasks", { tasks: [{ taskId: receipts.id, title: receipts.title }] }],
                [
                    "create_tasks",
                    {
                        tasks: [
                            {
                                title: prescription.rawText,
                                scheduledStart: dt(0, 17, 15),
                                scheduledEnd: dt(0, 17, 45),
                                durationEstimate: 30,
                                priority: 3,
                                effort: 1,
                            },
                            {
                                title: "History essay: causes of the 1929 crash",
                                dueDate: d(4),
                                priority: 4,
                                subtasks: ["Pick three primary sources", "Outline the argument"],
                                fromImage: {
                                    dueDate: "due Friday",
                                    priority: "URGENT",
                                    subtasks: "1. sources 2. outline",
                                },
                            },
                        ],
                    },
                ],
                ["update_habit", { habitId: strength.id, patch: { emoji: "🏋️" } }],
                [
                    "create_habit",
                    {
                        title: "Evening stretch",
                        recurrenceRule: "FREQ=DAILY",
                        targetTime: "21:30",
                        emoji: "🧘",
                        steps: ["Neck rolls", "Hamstrings", "Child's pose"],
                    },
                ],
                ["save_event", { patch: { label: "Sam's birthday", monthDay: "11-03", emoji: "🎂" } }],
                ["save_event", { eventId: momBirthday.id, patch: { emoji: "🌷" } }],
                ["delete_event", { eventId: event("Cadence launch day").id }],
                ["create_sections", { projectId: clientOps.id, names: ["Waiting"] }],
                ["update_section", { sectionId: section(clientOps.id, "Today").id, name: "Now" }],
                ["delete_section", { sectionId: section(clientOps.id, "Later This Week").id }],
            ]),
            text(`I left **${launch.title}** alone. That 2 PM block is still your best focus time today.`),
        ),
        user(
            20,
            "Housekeeping: copy the slides task for next week, put the launch announcement at the top, remind me about Acme at 4, " +
                "rename Home Reset to Home, drop Spring Semester but keep its tasks, rename Follow-up to Chase, turn off routine streaks, delete the Admin tag, " +
                "keep the teardown deck as a note, bin the Maya capture for good, delete Hydrate for good, " +
                "save a view of my urgent work, pin Overdue Review and drop the This Week view.",
        ),
        assistant(
            21,
            step,
            read(
                "get_focus_views",
                {},
                { views: (await hydrateFocusViews(db, refs.focusViews)).map(toMinimalFocusView) },
            ),
            read("get_tags", { query: "follow" }, { tags: [toMinimalTag(followUp)] }),
            read("get_settings", {}, { settings: { tasks: { showStreaks: true } } }),
            read("get_cadence_help", { topic: "organizing" }, { topic: "organizing", text: HELP_TOPICS.organizing }),
            step,
            text(
                "Here's the whole tidy-up. Deleting Hydrate and the Maya capture is for good, so those wait for you either way.",
            ),
            ...waitList([
                ["duplicate_tasks", { tasks: [{ taskId: slidesCreated[0].taskId, targetDate: d(9) }] }],
                ["reorder_tasks", { taskIds: [launch.id], to: "top" }],
                ["update_tasks", { taskIds: [acme.id], patch: { reminderAt: dt(0, 16), addTagNames: ["Legal"] } }],
                ["update_project", { projectId: homeReset.id, patch: { name: "Home" } }],
                [
                    "delete_project",
                    { projectId: project("Spring Semester").id, name: "Spring Semester", tasks: "keep" },
                ],
                ["update_tag", { tagId: followUp.id, patch: { name: "Chase" } }],
                ["update_settings", { patch: { tasks: { showStreaks: false } } }],
                ["delete_tag", { tagId: admin.id, name: admin.name }],
                ["update_captures", { items: [{ inboxItemId: teardown.id, action: "note" }] }],
                ["delete_captures", { items: [{ inboxItemId: askMaya.id, text: askMaya.rawText }] }],
                ["delete_habit", { habitId: hydrate.id, title: hydrate.title }],
                ["save_focus_view", { name: "Urgent work", filters: { priorityMin: 4 }, pinned: true }],
                ["save_focus_view", { focusViewId: view("Overdue Review").id, pinned: true }],
                ["delete_focus_view", { focusViewId: view("This Week").id, name: "This Week" }],
            ]),
        ),
    ];

    await db.insert(aiMessages).values(
        turns.map((turn, index) => ({
            id: crypto.randomUUID(),
            conversationId: conversation.id,
            userId,
            role: turn.role,
            parts: turn.parts,
            orderIndex: index + 1,
            createdAt: dt(0, 9, turn.minute),
        })),
    );
}
