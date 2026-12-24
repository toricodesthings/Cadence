import { Filter, FolderPen, Tag as TagIcon } from "lucide-react";
import { TagPill } from "./ProposalCard";
import { changeRows, emojiRow, renamedRow, simpleCard, type ToolRenderContext } from "./ApprovalCard";
import type { Tag } from "@cadence/contracts/tag";
import { useTagsLookup } from "./card-lookups";
import { useEditableProjects } from "../../../hooks/projects/use-own-projects";
import { useFocusViews } from "../../../hooks/core/use-focus-views";
import { PRIORITY_OPTIONS, EFFORT_OPTIONS } from "../../tasks/task-choice-options";

function useProjectName() {
    const { data } = useEditableProjects();
    return (id?: string) => data?.find((project) => project.id === id)?.name;
}

type ProjectPatch = { name?: string; emoji?: string | null; colorAccent?: string };

const PROJECT_ROWS = [
    renamedRow(),
    emojiRow,
    ({ colorAccent }: ProjectPatch) => (colorAccent ? `Colour: ${colorAccent}` : null),
];

export const UpdateProjectCard = simpleCard<"update_project">((ctx) => {
    const projectName = useProjectName();
    const input = ctx.part?.input ?? {};
    const current = projectName(input.projectId) ?? ctx.part?.output?.name ?? "this list";
    const patch: ProjectPatch = input.patch ?? {};
    const name = patch.name ?? current;
    return {
        eyebrow: "CHANGE LIST",
        glyph: FolderPen,
        aria: `Change list: ${name}`,
        done: `Updated “${name}”.`,
        title: `${patch.emoji ? `${patch.emoji} ` : ""}${name}`,
        subtitle: changeRows(patch, current, PROJECT_ROWS),
    };
});

function deletedListText(name: string, output: ToolRenderContext<"delete_project">["part"]["output"]): string {
    return [
        `Deleted “${name}”.`,
        output?.tasksTrashed ? `${output.tasksTrashed} open tasks moved to Trash.` : null,
        output?.tasksUnlisted ? `${output.tasksUnlisted} tasks kept with no list.` : null,
    ]
        .filter(Boolean)
        .join(" ");
}

export const DeleteProjectCard = simpleCard<"delete_project">((ctx) => {
    const input = ctx.part?.input ?? {};
    const output = ctx.part?.output;
    const name: string = input.name ?? output?.deleted ?? "this list";
    const done = deletedListText(name, output);
    return {
        danger: true,
        eyebrow: "DELETE LIST",
        aria: `Delete list: ${name}`,
        primary: "Delete list",
        done,
        title: name,
        children: (
            <p className="text-xs text-twilight-text-soft">
                {input.tasks === "trash"
                    ? "Its sections go too; its open tasks move to Trash (restorable)."
                    : "Its sections go too; its tasks stay, with no list."}
            </p>
        ),
    };
});

type TagPatch = { name?: string; color?: string };

const TAG_ROWS = [renamedRow((name) => `#${name}`), ({ color }: TagPatch) => (color ? `Colour: ${color}` : null)];

function changedTagName(patch: TagPatch, current: string | undefined, saved: string | undefined): string {
    return patch.name ?? current ?? saved ?? "this tag";
}

function tagPreview(current: Tag | undefined, name: string, color: string | undefined) {
    return current ? (
        <div className="flex">
            <TagPill tag={{ ...current, name, color: color ?? current.color }} />
        </div>
    ) : null;
}

export const UpdateTagCard = simpleCard<"update_tag">((ctx) => {
    const lookupTags = useTagsLookup();
    const input = ctx.part?.input ?? {};
    const [current] = lookupTags(input.tagId ? [input.tagId] : []);
    const patch: TagPatch = input.patch ?? {};
    const name = changedTagName(patch, current?.name, ctx.part?.output?.name);
    return {
        eyebrow: "CHANGE TAG",
        glyph: TagIcon,
        aria: `Change tag: ${name}`,
        done: `Updated #${name}.`,
        title: `#${name}`,
        subtitle: changeRows(patch, current?.name, TAG_ROWS),
        children: tagPreview(current, name, patch.color),
    };
});

export const DeleteTagCard = simpleCard<"delete_tag">((ctx) => {
    const name: string = ctx.part?.input?.name ?? ctx.part?.output?.deleted ?? "this tag";
    return {
        danger: true,
        eyebrow: "DELETE TAG",
        aria: `Delete tag: ${name}`,
        done: `Deleted #${name}.`,
        title: `#${name}`,
        terseNote: "It comes off every task and routine; they stay.",
    };
});

type ViewFilters = {
    states?: string[];
    projectIds?: string[];
    tagIds?: string[];
    needsDate?: boolean;
    needsProject?: boolean;
    priorityMin?: number | null;
    effortMin?: number | null;
    effortMax?: number | null;
    durationMaxMinutes?: number | null;
    dueWindow?: string | null;
    waitingOnly?: boolean;
    missingStructureOnly?: boolean;
    sortMode?: string;
};

const DUE_COPY: Record<string, string> = {
    overdue: "Overdue",
    today: "Due by today",
    this_week: "Due this week",
    this_month: "Due this month",
};
const STATE_COPY: Record<string, string> = { ACTIVE: "Open", WAITING: "Waiting", COMPLETE: "Done", ARCHIVED: "Trash" };

const labelOf = (options: readonly { value: number; label: string }[], value: number) =>
    options.find((o) => o.value === value)?.label ?? value;

function valueFilterParts(filters: ViewFilters) {
    return [...limitFilterParts(filters), ...viewFilterParts(filters)];
}

function limitFilterParts(filters: ViewFilters) {
    return [
        filters.needsDate ? "No date" : null,
        filters.needsProject ? "No list" : null,
        filters.priorityMin ? `${labelOf(PRIORITY_OPTIONS, filters.priorityMin)}+ priority` : null,
        filters.effortMin ? `${labelOf(EFFORT_OPTIONS, filters.effortMin)} effort or more` : null,
        filters.effortMax ? `${labelOf(EFFORT_OPTIONS, filters.effortMax)} effort or less` : null,
        filters.durationMaxMinutes ? `${filters.durationMaxMinutes} min or less` : null,
    ];
}

function viewFilterParts(filters: ViewFilters) {
    return [
        filters.dueWindow ? (DUE_COPY[filters.dueWindow] ?? filters.dueWindow) : null,
        filters.waitingOnly ? "Waiting only" : null,
        filters.missingStructureOnly ? "Missing a date or list" : null,
        filters.sortMode ? `Sort: ${filters.sortMode}` : null,
    ];
}

function useFilterSummary(filters: ViewFilters = {}) {
    const projectName = useProjectName();
    const lookupTags = useTagsLookup();
    return (
        [
            filters.states?.length ? filters.states.map((state) => STATE_COPY[state] ?? state).join(" + ") : null,
            ...(filters.projectIds ?? []).map((id) => projectName(id) ?? "a list"),
            ...lookupTags(filters.tagIds ?? []).map((tag) => `#${tag.name}`),
            ...valueFilterParts(filters),
        ]
            .filter(Boolean)
            .join(" · ") || undefined
    );
}

export const CreateFocusViewCard = simpleCard<"save_focus_view">((ctx) => {
    const input = ctx.part?.input ?? {};
    const name: string = input.name ?? "this view";
    return {
        eyebrow: input.pinned ? "NEW FOCUS VIEW · PINNED" : "NEW FOCUS VIEW",
        glyph: Filter,
        aria: `New focus view: ${name}`,
        primary: "Save view",
        done: `Saved the “${name}” view.`,
        title: name,
        subtitle: useFilterSummary(input.filters),
    };
});

const PIN_COPY: Record<string, string> = { true: "Pin", false: "Unpin" };

const FOCUS_VIEW_ROWS = [renamedRow(), ({ pinned }: { pinned?: boolean }) => PIN_COPY[String(pinned)]];

export const UpdateFocusViewCard = simpleCard<"save_focus_view">((ctx) => {
    const { data: views } = useFocusViews();
    const input = ctx.part?.input ?? {};
    const current = views?.find((view) => view.id === input.focusViewId)?.name;
    const name: string = input.name ?? current ?? ctx.part?.output?.name ?? "this view";
    const summary = useFilterSummary(input.filters);
    return {
        eyebrow: "CHANGE FOCUS VIEW",
        glyph: Filter,
        aria: `Change focus view: ${name}`,
        done: `Updated the “${name}” view.`,
        title: name,
        subtitle: changeRows(input, current, [...FOCUS_VIEW_ROWS, () => summary]),
    };
});

export const DeleteFocusViewCard = simpleCard<"delete_focus_view">((ctx) => {
    const name: string = ctx.part?.input?.name ?? ctx.part?.output?.deleted ?? "this view";
    return {
        danger: true,
        eyebrow: "DELETE FOCUS VIEW",
        aria: `Delete focus view: ${name}`,
        done: `Deleted the “${name}” view.`,
        title: name,
    };
});
