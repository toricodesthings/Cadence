import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const persona = vi.hoisted(() => ({ terse: false, emoji: false }));
vi.mock("../../../../app/hooks/ai/use-assistant-persona", () => ({ useAssistantPersona: () => persona }));
vi.mock("../../../../app/components/assistant/widgets/card-lookups", () => ({
    formatWhen: (iso: string) => iso,
    useTaskLookup: () => () => undefined,
    useTaskTitleLookup: () => (id: string) => `T-${id}`,
    useCaptureLookup: () => () => undefined,
    useHabitLookup: () => (id: string) => (id === "h1" ? { id, title: "Gym", emoji: "💪", steps: [] } : undefined),
    useSectionLookup: () => (id: string) => (id === "s1" ? { id, name: "Old" } : undefined),
    useTagsLookup: () => (ids: string[]) => ids.map((id) => ({ id, name: `tag-${id}`, color: "blue" })),
}));
vi.mock("../../../../app/hooks/calendar/use-personal-events", () => ({
    usePersonalEvents: () => ({ items: [{ id: "e1", label: "Bday", emoji: "🎂" }] }),
}));
vi.mock("../../../../app/hooks/projects/use-own-projects", () => ({
    useEditableProjects: () => ({ data: [{ id: "p1", name: "Work" }] }),
}));
vi.mock("../../../../app/hooks/core/use-focus-views", () => ({
    useFocusViews: () => ({ data: [{ id: "f1", name: "Old view" }] }),
}));
vi.mock("../../../../app/components/assistant/widgets/TaskDestination", () => ({
    TaskDestination: ({ projectId }: { projectId: string }) => <span>dest:{projectId}</span>,
}));

import { getToolDescriptor } from "../../../../app/components/assistant/tool-registry";

type Case = [tool: string, input: object, output?: object];

const CASES: Case[] = [
    ["create_project", { name: "Home", emoji: "🏠", sections: ["A", "B"] }],
    ["create_project", {}],
    ["create_tag", { name: "x" }],
    [
        "create_habit",
        {
            title: "Gym",
            emoji: "💪",
            times: ["08:00"],
            steps: ["a", { title: "b" }],
            reminderEnabled: true,
            tagIds: ["t1"],
            description: "Lift",
            projectId: "p1",
            pausedUntil: null,
            dayTimes: { MO: "07:00", SU: "" },
            colorAccent: "red",
            position: 2,
        },
    ],
    ["update_habit", { habitId: "h1", patch: { archived: false, emoji: null, projectId: null, tagIds: [] } }],
    ["update_habit", { habitId: "h1", patch: { title: "Run" } }],
    ["update_habit", { habitId: "h9", patch: { emoji: "🏃" } }, { title: "Saved" }],
    ["delete_habit", { title: "Gym" }],
    ["delete_habit", {}, { deleted: "Old routine" }],
    [
        "save_event",
        { label: "Bday", monthDay: "03-04", emoji: "🎂", notify: false, startedOn: "1990-03-04", color: null },
    ],
    ["save_event", { eventId: "e1", patch: { emoji: null } }],
    ["save_event", { eventId: "e1", patch: { emoji: "🎉" } }],
    ["save_event", { eventId: "e9", patch: { label: "New", color: "red" } }],
    ["delete_event", { eventId: "e1" }],
    ["delete_event", { eventId: "e9" }, { deleted: "Gone" }],
    ["create_sections", { names: ["A", "B"], projectId: "p1" }],
    ["create_sections", { names: ["A"] }],
    ["update_section", { sectionId: "s1", name: "New", position: 1 }],
    ["update_section", { sectionId: "s1", position: 3 }],
    ["delete_section", { sectionId: "s1" }, { tasksUnsectioned: 2 }],
    ["update_project", { projectId: "p1", patch: { name: "X", emoji: null, colorAccent: "red" } }],
    ["update_project", { projectId: "p1", patch: { emoji: "🎯" } }],
    ["update_project", { projectId: "p9", patch: {} }, { name: "Saved list" }],
    ["delete_project", { name: "Home", tasks: "trash" }, { tasksTrashed: 2, tasksUnlisted: 1 }],
    ["delete_project", { name: "Home", tasks: "keep" }],
    ["update_tag", { tagId: "t1", patch: { name: "y", color: "red" } }],
    ["update_tag", { patch: {} }, { name: "saved" }],
    ["delete_tag", { name: "x" }],
    [
        "save_focus_view",
        {
            name: "V",
            pinned: true,
            filters: {
                states: ["ACTIVE", "WAITING"],
                projectIds: ["p1", "p9"],
                tagIds: ["t1"],
                needsDate: true,
                priorityMin: 2,
                effortMax: 1,
                durationMaxMinutes: 30,
                dueWindow: "today",
                sortMode: "due",
            },
        },
    ],
    ["save_focus_view", { focusViewId: "f1", name: "W", pinned: false, filters: { waitingOnly: true } }],
    ["save_focus_view", { focusViewId: "f1" }],
    ["delete_focus_view", { name: "V" }],
    ["reorder_tasks", { taskIds: ["a", "b"], to: "top" }],
    ["reorder_tasks", { taskIds: ["a"], beforeTaskId: "b" }],
    ["reorder_tasks", { taskIds: ["a"], afterTaskId: "c" }],
];

function show(tool: string, part: object) {
    cleanup();
    const ctx = { part, toolName: tool, answer: () => {} };
    return render(<>{getToolDescriptor(tool)?.render?.(ctx as never)}</>).container;
}

function pin([tool, input, output = {}]: Case) {
    const ask = show(tool, { state: "approval-requested", input });
    const group = ask.querySelector('[role="group"]');
    const card = {
        eyebrow: group?.querySelector("span")?.textContent,
        aria: group?.getAttribute("aria-label"),
        buttons: [...ask.querySelectorAll("button")].map((button) => button.textContent),
        body: group?.querySelector(".space-y-2")?.textContent,
    };
    persona.terse = true;
    const terse = show(tool, { state: "approval-requested", input }).querySelector(".space-y-2")?.textContent;
    persona.terse = false;
    const done = show(tool, { state: "output-available", input, output }).textContent;
    const declined = show(tool, { state: "output-denied", input }).textContent;
    return { ...card, terse: terse === card.body ? "same" : terse, done, declined };
}

afterEach(cleanup);

describe("simple approval cards", () => {
    it.each(CASES)("%s %j", (...entry) => {
        expect(pin(entry)).toMatchSnapshot();
    });
});
