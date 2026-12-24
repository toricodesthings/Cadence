import { useEffect, useRef, useState } from "react";
import { Calendar, CheckSquare, Clock, FolderOpen, Plus, Repeat, StickyNote, Tag, X } from "lucide-react";
import { ChipScroller } from "../shared/ChipScroller";
import {
    ComposerMore,
    ComposerRow,
    ComposerRows,
    ComposerTitle,
    COMPOSER_FIELD,
    ROW_PILL,
    type ComposerDraft,
} from "../shared/Composer";
import { DatePicker } from "../shared/DatePicker";
import { REPEAT_PRESETS } from "./RecurrencePicker";
import { Switch } from "../primitives";
import { TimePicker } from "../primitives/TimePicker";
import { ValueSelect } from "../shared/DetailPanelSections";
import { TagField } from "./TagField";
import { FIELD_LABEL } from "./task-choice-options";
import { ComposerEffortRow, EffortField, PriorityField } from "./TaskWeightFields";
import { useComposerEffort } from "../../hooks/tasks/use-composer-effort";
import { DraftRow, useDraftChoices } from "./DraftRow";
import { useCreateTask } from "../../hooks/tasks/use-create-task";
import { useEditableProjects } from "../../hooks/projects/use-own-projects";
import { useTags } from "../../hooks/tags/use-tags";
import { useSections } from "../../hooks/sections/use-sections";
import { useSettings } from "../../hooks/core/use-settings";
import { TASK_FIELDS, useNlpParse, type NlpParseOutput } from "../../hooks/use-nlp-parse";
import { useTypedWhen } from "../../hooks/use-typed-when";
import { computeNextOrderIndex } from "../../lib/utils/order-index";
import { mapPriorityNameToNumber, resolveDefaultDueDate } from "../../lib/utils/task/task-defaults";
import { buildTypedTaskInput } from "../../lib/utils/task/typed-task-input";

import { trackUsageEvent } from "../../lib/api/track-event";
import type { Task, TaskPriority } from "@cadence/contracts/task";

export const UNSECTIONED_ID = "ungrouped";

export const tasksIn = (tasks: Task[], sectionId: string) =>
    tasks.filter((t) => (sectionId === UNSECTIONED_ID ? !t.sectionId : t.sectionId === sectionId));

export const chipClass = (active: boolean) =>
    `touch-target inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-2xl border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50 ${
        active
            ? "border-accent-primary/30 bg-accent-primary/14 text-accent-primary"
            : "border-twilight-border/45 bg-wash/[0.03] text-twilight-text-soft"
    }`;

const REPEAT_CHOICES = REPEAT_PRESETS.map((p) => ({ value: p.rrule ?? "", label: p.rrule ? p.label : "Never" }));

const INITIAL_WHEN = { date: "", allDay: true, start: "09:00", end: "10:00" };

function draftSchedule(fields: NlpParseOutput["fields"], defaultDueDate: Parameters<typeof resolveDefaultDueDate>[0]) {
    const start = fields.scheduledStart;
    return {
        dueDate: start ? null : fields.dueDate || resolveDefaultDueDate(defaultDueDate) || null,
        scheduledStart: start,
        scheduledEnd: fields.scheduledEnd,
        recurrenceRule: fields.recurrenceRule,
    };
}
type ComposerProject = { id: string; name: string; sectionId: string; onSectionChange: (id: string) => void };
type NamedRef = { id: string; name: string };

function sectionTarget(project: ComposerProject | undefined, sections: NamedRef[]) {
    const projectSections = project ? sections : [];
    const target = projectSections.some((s) => s.id === project?.sectionId) ? project!.sectionId : UNSECTIONED_ID;
    const targetName = projectSections.find((s) => s.id === target)?.name ?? "Unsectioned";
    return { projectSections, target, targetName };
}

type ManualChoices = {
    priority: TaskPriority;
    projectId: string | null | undefined;
    tagIds: string[] | undefined;
    repeat: string | null | undefined;
};

function manualChoices({ priority, projectId, tagIds, repeat }: ManualChoices) {
    return {
        ...(priority > 0 && { priority }),
        ...(projectId !== undefined && { projectId }),
        ...(tagIds && { tagIds }),
        ...(repeat !== undefined && { recurrenceRule: repeat }),
    };
}

const withLockedTag = (lockedTag: NamedRef | undefined, tagIds: string[]) =>
    Array.from(new Set([...(lockedTag ? [lockedTag.id] : []), ...tagIds]));

const surfaceOf = (project: ComposerProject | undefined) => (project ? "inline_add" : "quick_add");

const titleOf = (cleanedTitle: string, typed: string) => cleanedTitle.trim() || typed.trim();

function composerSubtitle(
    project: ComposerProject | undefined,
    hasSections: boolean,
    targetName: string,
    lockedTag: NamedRef | undefined,
) {
    if (project) return hasSections ? `${project.name} · ${targetName}` : project.name;
    return lockedTag ? `Tagged #${lockedTag.name}` : "Lands in Capture unless you pick a list";
}

type ComposerInput = {
    draft: NlpParseOutput;
    title: string;
    notes: string;
    tasks: Task[];
    project: ComposerProject | undefined;
    target: string;
    lockedTag: NamedRef | undefined;
    settings: ReturnType<typeof useSettings>["data"];
    dateStyle: Parameters<typeof buildTypedTaskInput>[0]["dateStyle"];
    dismissedEntityIds: string[];
    effortSaved: ReturnType<typeof useComposerEffort>["saved"];
};

function orderAndNote({ tasks, project, target, settings, notes }: ComposerInput) {
    const siblings = project ? tasksIn(tasks, target) : tasks;
    return {
        orderIndex: settings?.tasks?.newTaskPlacement === "top" ? 0 : computeNextOrderIndex(siblings),
        note: notes.trim() || null,
    };
}

function composerTaskInput(input: ComposerInput) {
    const { draft, title, project, target, lockedTag, settings, dateStyle, dismissedEntityIds, effortSaved } = input;
    return buildTypedTaskInput({
        rawInput: title,
        title: titleOf(draft.cleanedTitle, title),
        schedule: draftSchedule(draft.fields, settings?.tasks?.defaultDueDate),
        priority: (draft.fields.priority || mapPriorityNameToNumber(settings?.tasks?.defaultPriority)) as TaskPriority,
        projectId: project?.id ?? draft.fields.projectId,
        tagIds: withLockedTag(lockedTag, draft.fields.tagIds),
        waitingOn: draft.fields.waitingOn,
        durationMinutes: draft.fields.durationMinutes,
        notBefore: draft.fields.notBefore,
        reminderAt: draft.fields.reminderAt,
        surface: surfaceOf(project),
        dateStyle,
        dismissedEntityIds,
        extra: {
            ...orderAndNote(input),
            ...effortSaved,
            ...(project && target !== UNSECTIONED_ID && { sectionId: target }),
        },
    });
}

function sectionBand(project: ComposerProject | undefined, sections: NamedRef[], target: string) {
    if (sections.length === 0) return undefined;
    return (
        <ChipScroller role="group" aria-label="Add to section">
            {[{ id: UNSECTIONED_ID, name: "Unsectioned" }, ...sections].map((s) => (
                <button
                    key={s.id}
                    type="button"
                    aria-pressed={target === s.id}
                    onClick={() => project?.onSectionChange(s.id)}
                    className={chipClass(target === s.id)}
                >
                    {s.name}
                </button>
            ))}
        </ChipScroller>
    );
}

function useComposerData(projectId: string | undefined) {
    const { data: sections = [] } = useSections(projectId);
    const { data: projects = [] } = useEditableProjects();
    const { data: tags = [] } = useTags();
    const { data: settings } = useSettings();
    return { sections, projects, tags, settings };
}

function useComposerNlp({
    open,
    title,
    project,
    projects,
    tags,
    settings,
    choices,
    manual,
}: {
    open: boolean;
    title: string;
    project: ComposerProject | undefined;
    projects: NamedRef[];
    tags: NamedRef[];
    settings: ReturnType<typeof useSettings>["data"];
    choices: ReturnType<typeof useDraftChoices>;
    manual: ReturnType<typeof manualChoices>;
}) {
    const intelligence = settings?.tasks?.intelligence;
    const dateStyle = settings?.dateTime?.dateStyle ?? "mdy";
    const typedWhen = useTypedWhen(INITIAL_WHEN);
    const nlp = useNlpParse({
        input: title,
        projects: project ? [] : projects.map((p) => ({ id: p.id, name: p.name })),
        tags: tags.map((t) => ({ id: t.id, name: t.name })),
        dismissedEntityIds: choices.dismissed,
        acceptedEntityIds: choices.accepted,
        literal: choices.literal,
        manual: { ...typedWhen.manual, ...manual },
        capabilities: TASK_FIELDS,
        enabled: open && intelligence?.nlpEnabled !== false,
        sourceSurface: surfaceOf(project),
        dateStyle,
    });
    return { typedWhen, nlp, dateStyle };
}

const listNameOf = (project: ComposerProject | undefined, projects: NamedRef[], id: string | null | undefined) =>
    project ? null : (projects.find((p) => p.id === id)?.name ?? null);

const composerSubmit = (onSubmit: () => void, pending: boolean, title: string) => ({
    onSubmit,
    submitLabel: pending ? "Adding…" : "Add task",
    icon: Plus,
    disabled: !title || pending,
});

export function useTaskComposer({
    open,
    tasks,
    project,
    lockedTag,
    onSaved,
    onSubmitted,
}: {
    open: boolean;
    tasks: Task[];
    project?: ComposerProject;
    lockedTag?: { id: string; name: string };
    onSaved: (created: Task | null | undefined) => void;
    onSubmitted?: () => void;
}): ComposerDraft {
    const { sections, projects, tags, settings } = useComposerData(project?.id);
    const createTask = useCreateTask();
    const titleRef = useRef<HTMLInputElement>(null);
    const { projectSections, target, targetName } = sectionTarget(project, sections);

    const [title, setTitle] = useState("");
    const [notes, setNotes] = useState("");
    const [priority, setPriority] = useState<TaskPriority>(0);
    const choices = useDraftChoices();
    const { dismissed: dismissedEntityIds, literal } = choices;
    const [manualProject, setManualProject] = useState<string | null | undefined>(undefined);
    const [manualTags, setManualTags] = useState<string[] | undefined>(undefined);
    const [manualRepeat, setManualRepeat] = useState<string | null | undefined>(undefined);

    useEffect(() => {
        if (!open) return;
        const frame = requestAnimationFrame(() => titleRef.current?.focus());
        return () => cancelAnimationFrame(frame);
    }, [open]);

    const { typedWhen, nlp, dateStyle } = useComposerNlp({
        open,
        title,
        project,
        projects,
        tags,
        settings,
        choices,
        manual: manualChoices({ priority, projectId: manualProject, tagIds: manualTags, repeat: manualRepeat }),
    });
    const typed = typedWhen.bind(nlp);
    const { when } = typed;
    const resolvedProjectId = project?.id ?? nlp.fields.projectId;
    const resolvedTagIds = withLockedTag(lockedTag, nlp.fields.tagIds);
    const submitTitle = titleOf(nlp.cleanedTitle, title);
    const effortChoice = useComposerEffort({ title: submitTitle, projectId: resolvedProjectId, literal, open });
    const { effort } = effortChoice;

    const reset = () => {
        setTitle("");
        setNotes("");
        setPriority(0);
        effortChoice.reset();
        setManualProject(undefined);
        setManualTags(undefined);
        setManualRepeat(undefined);
        choices.reset();
        typed.reset();
    };

    const listName = listNameOf(project, projects, resolvedProjectId);

    const toggleTag = (tagId: string) =>
        tagId !== lockedTag?.id &&
        setManualTags((current) => {
            const shown = current ?? nlp.fields.tagIds;
            return shown.includes(tagId) ? shown.filter((id) => id !== tagId) : [...shown, tagId];
        });

    const submit = async () => {
        if (!title.trim() || createTask.isPending) return;
        if (!nlp.ready) {
            const draft = await nlp.finalize();
            return send(draft);
        }
        send(nlp);
    };

    const send = (draft: NlpParseOutput) => {
        trackUsageEvent("task.create", { surface: surfaceOf(project), object_type: "task" });
        createTask.mutate(
            composerTaskInput({
                draft,
                title,
                notes,
                tasks,
                project,
                target,
                lockedTag,
                settings,
                dateStyle,
                dismissedEntityIds,
                effortSaved: effortChoice.saved,
            }),
            {
                onSuccess: (created) => {
                    reset();
                    onSaved(created);
                },
            },
        );
        onSubmitted?.();
    };

    const isDirty = [
        title.trim(),
        notes.trim(),
        typed.touched,
        manualRepeat,
        priority > 0,
        effort !== null,
        manualProject,
        manualTags?.length,
    ].some(Boolean);

    return {
        title: "Add task",
        icon: CheckSquare,
        subtitle: composerSubtitle(project, projectSections.length > 0, targetName, lockedTag),
        band: sectionBand(project, projectSections, target),
        isDirty,
        discardTitle: "Discard this task?",
        submit: composerSubmit(() => void submit(), createTask.isPending, submitTitle),
        reset,
        children: (
            <>
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        void submit();
                    }}
                    className="space-y-3"
                >
                    <ComposerTitle
                        inputRef={titleRef}
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="What needs doing? e.g. Send deck Fri 3pm"
                        aria-label="Task title"
                        enterKeyHint="done"
                    />
                    <DraftRow
                        applied={nlp.applied}
                        suggestions={nlp.suggestions}
                        shownElsewhere={["due_date", "scheduled_start", "project", "tag"]}
                        {...choices.row}
                    />
                    <ComposerEffortRow choice={effortChoice} />
                </form>

                <WhenRows
                    when={when}
                    onEdit={typed.edit}
                    repeat={nlp.fields.recurrenceRule}
                    onRepeat={setManualRepeat}
                />

                <ComposerMore summary={listName}>
                    {project ? null : (
                        <ListRow projects={projects} value={resolvedProjectId} onChange={setManualProject} />
                    )}

                    <div>
                        <span className={`mb-2 flex items-center gap-1.5 ${FIELD_LABEL}`}>
                            <Tag size={12} aria-hidden="true" />
                            Tags
                        </span>
                        <TagField tagIds={resolvedTagIds} onAdd={toggleTag} onRemove={toggleTag} />
                    </div>

                    <label className="block">
                        <span className={`mb-2 flex items-center gap-1.5 ${FIELD_LABEL}`}>
                            <StickyNote size={12} aria-hidden="true" />
                            Notes
                        </span>
                        <textarea
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            rows={2}
                            className={`${COMPOSER_FIELD} resize-y`}
                            placeholder="Context, links, next step…"
                        />
                    </label>

                    <PriorityField value={priority} onChange={setPriority} />
                    <EffortField value={effort} onChange={effortChoice.set} />
                </ComposerMore>
            </>
        ),
    };
}

type TypedWhen = ReturnType<ReturnType<typeof useTypedWhen>["bind"]>;

function WhenRows({
    when,
    onEdit,
    repeat,
    onRepeat,
}: {
    when: TypedWhen["when"];
    onEdit: TypedWhen["edit"];
    repeat: string | null | undefined;
    onRepeat: (rule: string | null) => void;
}) {
    return (
        <ComposerRows>
            <ComposerRow icon={Calendar} label="Date">
                <DatePicker
                    label="Date"
                    value={when.date}
                    placeholder="None"
                    className={ROW_PILL}
                    onChange={(date) => {
                        if (date) onEdit({ date });
                    }}
                />
                {when.date ? (
                    <button
                        type="button"
                        onClick={() => onEdit({ date: "", allDay: true })}
                        aria-label="Clear date"
                        className="glass-none flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-twilight-text-soft transition-colors hover:text-twilight-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50"
                    >
                        <X size={16} aria-hidden="true" />
                    </button>
                ) : null}
            </ComposerRow>
            {when.date ? (
                <>
                    <ComposerRow icon={Clock} label="All-day">
                        <Switch
                            checked={when.allDay}
                            onCheckedChange={(allDay) => onEdit({ allDay })}
                            aria-label="All day"
                        />
                    </ComposerRow>
                    {when.allDay ? null : (
                        <>
                            <ComposerRow label="Starts">
                                <TimePicker
                                    label="Start time"
                                    value={when.start}
                                    onChange={(start) => onEdit({ start })}
                                    className={ROW_PILL}
                                />
                            </ComposerRow>
                            <ComposerRow label="Ends">
                                <TimePicker
                                    label="End time"
                                    value={when.end}
                                    onChange={(end) => onEdit({ end })}
                                    className={ROW_PILL}
                                />
                            </ComposerRow>
                        </>
                    )}
                    <ComposerRow icon={Repeat} label="Repeat">
                        <ValueSelect
                            label="Repeat"
                            value={repeat ?? ""}
                            onChange={(rule) => onRepeat(rule || null)}
                            options={REPEAT_CHOICES}
                        />
                    </ComposerRow>
                </>
            ) : null}
        </ComposerRows>
    );
}

function ListRow({
    projects,
    value,
    onChange,
}: {
    projects: { id: string; name: string; emoji?: string | null }[];
    value: string | null | undefined;
    onChange: (projectId: string | null) => void;
}) {
    return (
        <ComposerRows>
            <ComposerRow icon={FolderOpen} label="List">
                <ValueSelect
                    label="List"
                    value={value ?? ""}
                    onChange={(id) => onChange(id || null)}
                    options={[
                        { value: "", label: "None" },
                        ...projects.map((p) => ({ value: p.id, label: p.emoji ? `${p.emoji} ${p.name}` : p.name })),
                    ]}
                />
            </ComposerRow>
        </ComposerRows>
    );
}
