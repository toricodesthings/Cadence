import { useThisYear } from "../../../lib/utils/user-zone";
import { DAY_LABELS } from "../../habits/DayTimes";
import { FolderPlus, TagIcon, Flame, Check, CalendarHeart, Columns3 } from "lucide-react";
import { IdentityBlock } from "./ProposalCard";
import { ApprovalCard, changeRows, renamedRow, simpleCard, type ToolRenderContext } from "./ApprovalCard";
import { useHabitLookup, useSectionLookup, useTagsLookup } from "./card-lookups";
import { TaskDestination } from "./TaskDestination";
import { usePersonalEvents } from "../../../hooks/calendar/use-personal-events";
import { formatShortDate, formatTime } from "../../../lib/utils/date-format";
import { getTaskRecurrenceSummary } from "../../../lib/utils/task/task-scheduling";
import { getNextPersonalEventDate } from "../../../lib/utils/personal-events";

const withEmoji = (emoji: string | null | undefined, name: string) => (emoji ? `${emoji} ${name}` : name);
const wallClock = (time: string) => formatTime(`2000-01-01T${time}:00`);
const switchCopy = (value: boolean | undefined, on: string, off: string) =>
    value === undefined ? null : value ? on : off;

export const CreateProjectCard = simpleCard<"create_project">((ctx) => {
    const input = ctx.part?.input ?? {};
    const name: string = input.name ?? "this list";
    const sections: string[] = input.sections ?? [];
    return {
        eyebrow: "NEW LIST",
        glyph: FolderPlus,
        aria: `New list: ${name}`,
        primary: "Create",
        done: `Created “${name}”.`,
        title: withEmoji(input.emoji, name),
        subtitle: sections.length ? `Sections: ${sections.join(" · ")}` : undefined,
    };
});

export const CreateTagCard = simpleCard<"create_tag">((ctx) => {
    const name: string = ctx.part?.input?.name ?? "this tag";
    return {
        eyebrow: "NEW TAG",
        glyph: TagIcon,
        aria: `New tag: ${name}`,
        primary: "Create",
        done: `Created #${name}.`,
        title: `#${name}`,
    };
});

const LOG_COPY: Record<string, { done: string; ask: string }> = {
    COMPLETED: { done: "Done", ask: "Mark complete" },
    SKIPPED: { done: "Skipped", ask: "Skip" },
};

function logHabitText(
    input: { status?: string; time?: unknown; stepStatus?: Record<string, string> },
    steps: { id: string; title: string }[],
) {
    const marks = input.stepStatus;
    const copy = LOG_COPY[input.status ?? "COMPLETED"] ?? { done: "Cleared", ask: "Clear" };
    const at = typeof input.time === "string" ? ` at ${wallClock(input.time)}` : "";
    if (!marks) return { verb: copy.done + at, line: copy.ask + at };
    const line = steps
        .filter((step) => marks[step.id])
        .map((step) => `${step.title} ${marks[step.id] === "SKIPPED" ? "skipped" : "✓"}`)
        .join(" · ");
    return { verb: "Logged steps", line: line || "Clear every step" };
}

export function LogHabitCard({ ctx }: { ctx: ToolRenderContext<"log_habit"> }) {
    const lookupHabit = useHabitLookup();
    const input = ctx.part?.input ?? {};
    const habit = lookupHabit(input.habitId ?? "");
    const habitName = habit?.title ?? "this routine";
    const { verb, line } = logHabitText(input, habit?.steps ?? []);
    return (
        <ApprovalCard
            ctx={ctx}
            eyebrow="LOG ROUTINE"
            eyebrowGlyph={Flame}
            ariaLabel={`Log routine: ${habitName}`}
            primaryLabel="Log it"
            primaryGlyph={Check}
            doneText={`${verb}: ${habitName}.`}
            declinedText="No worries, left it."
        >
            <IdentityBlock title={habitName} subtitle={line} />
        </ApprovalCard>
    );
}

type RoutineDraft = {
    title?: string;
    recurrenceRule?: string;
    targetTime?: string | null;
    emoji?: string | null;
    description?: string | null;
    reminderEnabled?: boolean;
    steps?: (string | { title: string })[] | null;
    pausedUntil?: string | null;
    archived?: boolean;
    dayTimes?: Record<string, string> | null;
    times?: string[] | null;
    colorAccent?: string;
    projectId?: string | null;
    tagIds?: string[];
    position?: number;
};

function routineTimeParts(draft: RoutineDraft) {
    const times = draft.times?.length
        ? draft.times.map(wallClock).join(", ")
        : draft.targetTime
          ? wallClock(draft.targetTime)
          : draft.targetTime === null
            ? "Any time"
            : null;
    const dayTimes = draft.dayTimes
        ? Object.entries(draft.dayTimes)
              .map(
                  ([day, time]) =>
                      `${DAY_LABELS[day as keyof typeof DAY_LABELS] ?? day} ${time ? wallClock(time) : "any time"}`,
              )
              .join(", ")
        : draft.dayTimes === null
          ? "Same time every day"
          : null;
    return { times, dayTimes };
}

function routinePlacementParts(draft: RoutineDraft, tagNames: string[]) {
    return [
        draft.colorAccent ? `Colour: ${draft.colorAccent}` : null,
        tagNames.length ? tagNames.map((tag) => `#${tag}`).join(" ") : draft.tagIds?.length === 0 ? "No tags" : null,
        draft.projectId === null ? "No list" : null,
        draft.position ? (draft.position === 1 ? "Moved to the top" : `Moved to place ${draft.position}`) : null,
        draft.emoji === null ? "No emoji" : null,
    ];
}

function pausedCopy(pausedUntil: RoutineDraft["pausedUntil"]) {
    if (pausedUntil) return `Paused until ${formatShortDate(pausedUntil)}`;
    return pausedUntil === null ? "Resumed" : null;
}

function routineSummary(draft: RoutineDraft, tagNames: string[] = []) {
    const { times, dayTimes } = routineTimeParts(draft);
    const steps = draft.steps?.map((step) => (typeof step === "string" ? step : step.title)).join(" → ");
    return (
        [
            draft.recurrenceRule
                ? (getTaskRecurrenceSummary({
                      recurrenceRule: draft.recurrenceRule,
                      scheduledStart: null,
                      scheduledEnd: null,
                  })?.cadenceLabel ?? "Repeats")
                : null,
            times,
            draft.steps ? (draft.steps.length ? steps : "No steps") : null,
            switchCopy(draft.reminderEnabled, "Reminder on", "Reminder off"),
            pausedCopy(draft.pausedUntil),
            switchCopy(draft.archived, "Archived", "Restored"),
            dayTimes,
            ...routinePlacementParts(draft, tagNames),
        ]
            .filter(Boolean)
            .join(" · ") || undefined
    );
}

export const CreateHabitCard = simpleCard<"create_habit">((ctx) => {
    const lookupTags = useTagsLookup();
    const draft: RoutineDraft = ctx.part?.input ?? {};
    const name = draft.title ?? "this routine";
    return {
        eyebrow: "NEW ROUTINE",
        glyph: Flame,
        aria: `New routine: ${name}`,
        primary: "Create",
        done: `Added “${name}” to Routines.`,
        title: withEmoji(draft.emoji, name),
        subtitle: routineSummary(
            draft,
            lookupTags(draft.tagIds ?? []).map((tag) => tag.name),
        ),
        children: (
            <>
                {draft.projectId ? (
                    <div className="flex flex-wrap gap-1.5">
                        <TaskDestination projectId={draft.projectId} />
                    </div>
                ) : null}
                {draft.description ? <p className="text-xs text-twilight-text-soft">{draft.description}</p> : null}
            </>
        ),
    };
});

function habitChanges(patch: RoutineDraft, habit: { title: string } | undefined, tagNames: string[]) {
    const summary = routineSummary(patch, tagNames);
    if (summary) return summary;
    if (patch.title && habit && patch.title !== habit.title) return `Renamed from “${habit.title}”`;
    return patch.emoji ? "New emoji" : undefined;
}

function habitCardTitle(
    patch: RoutineDraft,
    habit: { title: string; emoji?: string | null } | undefined,
    saved: string | undefined,
) {
    const name = patch.title ?? habit?.title ?? saved ?? "this routine";
    const emoji = "emoji" in patch ? patch.emoji : habit?.emoji;
    return { name, title: withEmoji(emoji, name) };
}

export const UpdateHabitCard = simpleCard<"update_habit">((ctx) => {
    const lookupHabit = useHabitLookup();
    const lookupTags = useTagsLookup();
    const input = ctx.part?.input ?? {};
    const habit = lookupHabit(input.habitId ?? "");
    const patch: RoutineDraft = input.patch ?? {};
    const { name, title } = habitCardTitle(patch, habit, ctx.part?.output?.title);
    return {
        eyebrow: "CHANGE ROUTINE",
        glyph: Flame,
        aria: `Change routine: ${name}`,
        done: `Updated “${name}”.`,
        title,
        subtitle: habitChanges(
            patch,
            habit,
            lookupTags(patch.tagIds ?? []).map((tag) => tag.name),
        ),
        children: (
            <>
                {patch.description ? <p className="text-xs text-twilight-text-soft">{patch.description}</p> : null}
                {patch.projectId ? (
                    <div className="flex flex-wrap gap-1.5">
                        <TaskDestination projectId={patch.projectId} />
                    </div>
                ) : null}
            </>
        ),
    };
});

export const DeleteHabitCard = simpleCard<"delete_habit">((ctx) => {
    const name: string = ctx.part?.input?.title ?? ctx.part?.output?.deleted ?? "this routine";
    return {
        danger: true,
        eyebrow: "DELETE ROUTINE",
        aria: `Delete routine: ${name}`,
        done: `Deleted “${name}” and its history.`,
        title: name,
        terseNote: "Its history and streaks go too. Archive keeps them.",
    };
});

type EventDraft = {
    label?: string;
    monthDay?: string;
    emoji?: string | null;
    notify?: boolean;
    startedOn?: string | null;
    color?: string | null;
};

function useEventLookup() {
    const { items } = usePersonalEvents(useThisYear());
    return (id: string) => items.find((event) => event.id === id);
}

function eventTitle(draft: EventDraft, fallback: string) {
    return withEmoji(draft.emoji, draft.label ?? fallback);
}

function eventSubtitle(draft: EventDraft) {
    const parts = [
        draft.monthDay ? `Every ${formatShortDate(getNextPersonalEventDate({ monthDay: draft.monthDay }))}` : null,
        draft.startedOn ? `since ${draft.startedOn.slice(0, 4)}` : null,
        draft.notify === false ? "no reminder" : null,
        draft.color ? `colour: ${draft.color}` : draft.color === null ? "no colour" : null,
    ].filter(Boolean);
    return parts.join(" · ") || undefined;
}

type CreateEventContext =
    | ToolRenderContext<"save_event">
    | (Omit<ToolRenderContext<"save_event">, "part"> & {
          part: Omit<ToolRenderContext<"save_event">["part"], "input"> & { input?: EventDraft };
      });

function isEventDraft(input: CreateEventContext["part"]["input"]): input is EventDraft {
    return !!input && !("patch" in input) && !("eventId" in input);
}

export const CreateEventCard = simpleCard<"save_event">((ctx: CreateEventContext) => {
    const input = ctx.part?.input;
    const draft: EventDraft = input && "patch" in input ? (input.patch ?? {}) : isEventDraft(input) ? input : {};
    const title = eventTitle(draft, "this event");
    return {
        eyebrow: "NEW EVENT",
        glyph: CalendarHeart,
        aria: `New event: ${title}`,
        primary: "Add it",
        done: `Added “${draft.label ?? "the event"}” to Events.`,
        title,
        subtitle: eventSubtitle(draft),
    };
});

function eventName(patch: EventDraft, current: string | undefined, saved: string | undefined) {
    return patch.label ?? current ?? saved ?? "this event";
}

function eventChanges(patch: EventDraft) {
    const subtitle = eventSubtitle(patch);
    if (subtitle || !("emoji" in patch)) return subtitle;
    return patch.emoji ? "New emoji" : "No emoji";
}

export const UpdateEventCard = simpleCard<"save_event">((ctx) => {
    const lookupEvent = useEventLookup();
    const input = ctx.part?.input ?? {};
    const current = lookupEvent(input.eventId ?? "");
    const patch: EventDraft = input.patch ?? {};
    const name = eventName(patch, current?.label, ctx.part?.output?.label);
    const emoji = "emoji" in patch ? patch.emoji : current?.emoji;
    return {
        eyebrow: "CHANGE EVENT",
        glyph: CalendarHeart,
        aria: `Change event: ${name}`,
        done: `Updated “${name}”.`,
        title: eventTitle({ label: name, emoji }, name),
        subtitle: eventChanges(patch),
    };
});

export const DeleteEventCard = simpleCard<"delete_event">((ctx) => {
    const lookupEvent = useEventLookup();
    const name = lookupEvent(ctx.part?.input?.eventId ?? "")?.label ?? ctx.part?.output?.deleted ?? "this event";
    return {
        danger: true,
        eyebrow: "DELETE EVENT",
        aria: `Delete event: ${name}`,
        done: `Deleted “${name}”.`,
        title: name,
    };
});

export const CreateSectionsCard = simpleCard<"create_sections">((ctx) => {
    const input = ctx.part?.input ?? {};
    const names: string[] = input.names ?? [];
    const label = names.length > 1 ? `${names.length} sections` : `“${names[0] ?? "a section"}”`;
    return {
        eyebrow: names.length > 1 ? `NEW SECTIONS · ${names.length}` : "NEW SECTION",
        glyph: Columns3,
        aria: `New sections: ${names.join(", ")}`,
        primary: "Create",
        done: `Added ${label}.`,
        title: names.join(" · "),
        subtitle: input.projectId ? <TaskDestination projectId={input.projectId} /> : undefined,
    };
});

const SECTION_ROWS = [
    renamedRow(),
    ({ position }: { position?: number }) =>
        position ? (position === 1 ? "Moved to the top" : `Moved to position ${position}`) : null,
];

export const UpdateSectionCard = simpleCard<"update_section">((ctx) => {
    const lookupSection = useSectionLookup();
    const input = ctx.part?.input ?? {};
    const current = lookupSection(input.sectionId ?? "")?.name ?? "this section";
    const name: string = input.name ?? current;
    return {
        eyebrow: "CHANGE SECTION",
        glyph: Columns3,
        aria: `Change section: ${name}`,
        done: `Updated “${name}”.`,
        title: name,
        subtitle: changeRows(input, current, SECTION_ROWS),
    };
});

const unsectionedNote = (count: number | undefined) => (count ? `; ${count} tasks now have no section` : "");

export const DeleteSectionCard = simpleCard<"delete_section">((ctx) => {
    const lookupSection = useSectionLookup();
    const output = ctx.part?.output;
    const name = lookupSection(ctx.part?.input?.sectionId ?? "")?.name ?? output?.deleted ?? "this section";
    return {
        danger: true,
        eyebrow: "DELETE SECTION",
        aria: `Delete section: ${name}`,
        done: `Deleted “${name}”${unsectionedNote(output?.tasksUnsectioned)}.`,
        title: name,
        terseNote: "Its tasks stay in the list, with no section.",
    };
});
