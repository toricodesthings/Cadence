import { useState } from "react";
import { Bell, CalendarClock, Flame, FolderOpen, ListChecks, StickyNote, Tag } from "lucide-react";
import { toast } from "sonner";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import { useCreateHabit } from "../../hooks/habits/use-create-habit";
import { useOwnProjects } from "../../hooks/projects/use-own-projects";
import { useTags } from "../../hooks/tags/use-tags";
import { useSettings } from "../../hooks/core/use-settings";
import { useNlpParse, type NlpParseOutput } from "../../hooks/use-nlp-parse";
import type { DraftField } from "@cadence/domain/nlp-draft";
import { DraftRow, useDraftChoices } from "../tasks/DraftRow";
import { CadencePicker } from "./CadencePicker";
import { DayTimes } from "./DayTimes";
import { ColourDot } from "../shared/ColourDot";
import { FieldBlock, FieldRow, ValueSelect } from "../shared/DetailPanelSections";
import { TagField } from "../tasks/TagField";
import { ROUTINE_DEFAULT_ACCENT, ROUTINE_SWATCHES, chosen, routineTone } from "../../lib/utils/habits";
import { EmojiMarkButton } from "../shared/EmojiMarkButton";
import {
    Composer,
    type ComposerDraft,
    ComposerMore,
    ComposerTabs,
    ComposerTitle,
    ComposerToggle,
    COMPOSER_FIELD,
} from "../shared/Composer";
import { CHIP_BASE, CHIP_IDLE, FIELD_LABEL } from "../tasks/task-choice-options";
import { getTaskRecurrenceSummary } from "../../lib/utils/task/task-scheduling";
import { fromTimeValue } from "../../lib/utils/date-format";
import { today } from "../../lib/utils/user-zone";
import type { Habit, RoutineStep } from "@cadence/contracts/habit";
import { RoutineStepsEditor } from "./RoutineSteps";
import { RoutineTimes } from "./RoutineTimes";
import { createHabitSchema } from "../../lib/validations/habit-schemas";

const IDEAS = [
    {
        emoji: "🌅",
        colorAccent: "luminous-amber",
        title: "Morning review",
        description: "Check Today, clear Capture, and start with intention.",
        recurrenceRule: "FREQ=DAILY",
    },
    {
        emoji: "🏋️",
        colorAccent: "ember-red",
        title: "Workout",
        description: "Keep a steady training rhythm across the week.",
        recurrenceRule: "FREQ=WEEKLY;BYDAY=MO,WE,FR",
    },
    {
        emoji: "💧",
        colorAccent: "sky",
        title: "Hydration",
        description: "A small daily reset that keeps the baseline healthy.",
        recurrenceRule: "FREQ=DAILY",
    },
    {
        emoji: "📚",
        colorAccent: "violet",
        title: "Reading",
        description: "A calm evening reading routine.",
        recurrenceRule: "FREQ=DAILY",
    },
] as const;

const DEFAULT_TIME = "09:00";

const ROUTINE_FIELDS: ReadonlySet<DraftField> = new Set<DraftField>([
    "recurrenceRule",
    "timeOfDay",
    "projectId",
    "tagIds",
]);

export function CreateHabitDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
    const { reset, ...draft } = useRoutineComposer({ onSaved: () => onOpenChange(false) });
    return (
        <Composer
            open={open}
            onClose={() => {
                reset();
                onOpenChange(false);
            }}
            {...draft}
        />
    );
}

type RoutineChoices = {
    title: string;
    description: string;
    recurrenceRule: string;
    colorAccent: string;
    time: string | null;
    targetTimes: Record<string, string> | null;
    manyTimes: string[] | null;
    emoji: string | null;
    reminderEnabled: boolean;
    projectId: string | null;
    tagIds: string[];
    steps: RoutineStep[] | null;
};

function routineInput(choice: RoutineChoices) {
    const many = choice.manyTimes;
    return {
        title: choice.title,
        description: choice.description.trim() || undefined,
        recurrenceRule: choice.recurrenceRule,
        colorAccent: choice.colorAccent,
        targetTime: many ? null : choice.time,
        targetTimes: many ? undefined : choice.targetTimes,
        times: many ?? undefined,
        emoji: choice.emoji,
        reminderEnabled: Boolean(choice.time) && choice.reminderEnabled,
        projectId: choice.projectId,
        tagIds: choice.tagIds.length ? choice.tagIds : undefined,
        steps: many ? undefined : (choice.steps ?? undefined),
    };
}

function manualFields(
    touched: ReadonlySet<DraftField>,
    values: { recurrenceRule: string; timeOfDay: string | null; projectId: string | null; tagIds: string[] },
) {
    return {
        ...(touched.has("recurrenceRule") && { recurrenceRule: values.recurrenceRule }),
        ...(touched.has("timeOfDay") && { timeOfDay: values.timeOfDay }),
        ...(touched.has("projectId") && { projectId: values.projectId }),
        ...(touched.has("tagIds") && { tagIds: values.tagIds }),
    };
}

function useRoutineDraft(projects: { id: string; name: string }[], allTags: { id: string; name: string }[]) {
    const [title, setTitle] = useState("");
    const [emoji, setEmoji] = useState<string | null>(null);
    const [colorAccent, setColorAccent] = useState<string>(ROUTINE_DEFAULT_ACCENT);
    const [targetTimes, setTargetTimes] = useState<Record<string, string> | null>(null);
    const [ruleState, setRuleState] = useState("FREQ=DAILY");
    const [timeState, setTimeState] = useState<string | null>(null);
    const [reminderEnabled, setReminderEnabled] = useState(false);
    const [description, setDescription] = useState("");
    const [projectState, setProjectState] = useState<string | null>(null);
    const [tagState, setTagState] = useState<string[]>([]);
    const [touched, setTouched] = useState<ReadonlySet<DraftField>>(new Set());
    const choices = useDraftChoices();
    const { dismissed, accepted, literal } = choices;
    const [steps, setSteps] = useState<RoutineStep[] | null>(null);
    const [manyTimes, setManyTimes] = useState<string[] | null>(null);
    const [reminderTouched, setReminderTouched] = useState(false);

    const touch = (field: DraftField) => setTouched((current) => new Set(current).add(field));
    const { data: settings } = useSettings();
    const intelligence = settings?.tasks?.intelligence;
    const nlp = useNlpParse({
        input: title,
        projects: projects.map((p) => ({ id: p.id, name: p.name })),
        tags: allTags.map((t) => ({ id: t.id, name: t.name })),
        dismissedEntityIds: dismissed,
        acceptedEntityIds: accepted,
        literal,
        manual: manualFields(touched, {
            recurrenceRule: ruleState,
            timeOfDay: timeState,
            projectId: projectState,
            tagIds: tagState,
        }),
        capabilities: ROUTINE_FIELDS,
        sourceSurface: "quick_add",
        dateStyle: settings?.dateTime?.dateStyle ?? "mdy",
        enabled: intelligence?.nlpEnabled !== false,
    });
    const recurrenceRule = chosen(touched.has("recurrenceRule"), ruleState, nlp.fields.recurrenceRule);
    const targetTime = chosen(touched.has("timeOfDay"), timeState, nlp.fields.timeOfDay);
    const projectId = chosen(touched.has("projectId"), projectState, nlp.fields.projectId);
    const tagIds = chosen(touched.has("tagIds"), tagState, nlp.fields.tagIds.length ? nlp.fields.tagIds : null);
    const setRecurrenceRule = (rule: string) => {
        setRuleState(rule);
        touch("recurrenceRule");
    };
    const setTargetTime = (time: string | null) => {
        setTimeState(time);
        setManyTimes(null);
        touch("timeOfDay");
    };
    const timeList = manyTimes ?? (targetTime ? [targetTime] : []);
    const setTimeList = (list: string[]) => {
        if (list.length < 2) return setTargetTime(list[0] ?? null);
        setTimeState(list[0]);
        setManyTimes(list);
        touch("timeOfDay");
        if (!reminderTouched) setReminderEnabled(true);
    };
    const setProjectId = (id: string | null) => {
        setProjectState(id);
        touch("projectId");
    };
    const setTagIds = (update: string[] | ((prev: string[]) => string[])) => {
        setTagState(typeof update === "function" ? update(tagIds) : update);
        touch("tagIds");
    };

    const reset = () => {
        setTitle("");
        setEmoji(null);
        setColorAccent(ROUTINE_DEFAULT_ACCENT);
        setTargetTimes(null);
        setRuleState("FREQ=DAILY");
        setTimeState(null);
        setReminderEnabled(false);
        setDescription("");
        setProjectState(null);
        setTagState([]);
        setSteps(null);
        setManyTimes(null);
        setReminderTouched(false);
        setTouched(new Set());
        choices.reset();
    };

    return {
        title,
        setTitle,
        emoji,
        setEmoji,
        colorAccent,
        setColorAccent,
        targetTimes,
        setTargetTimes,
        ruleState,
        timeState,
        reminderEnabled,
        setReminderEnabled,
        setReminderTouched,
        description,
        setDescription,
        projectState,
        tagState,
        touched,
        choices,
        nlp,
        recurrenceRule,
        targetTime,
        projectId,
        tagIds,
        setRecurrenceRule,
        setTargetTime,
        timeList,
        setTimeList,
        setProjectId,
        setTagIds,
        steps,
        setSteps,
        manyTimes,
        reset,
    };
}

type RoutineDraft = ReturnType<typeof useRoutineDraft>;

function hasScheduleChoice({ recurrenceRule, targetTime, manyTimes, targetTimes }: RoutineDraft) {
    return Boolean(recurrenceRule !== "FREQ=DAILY" || targetTime || manyTimes || targetTimes);
}

function hasRoutineContent(draft: RoutineDraft) {
    return Boolean(
        draft.title.trim() ||
        draft.emoji ||
        draft.colorAccent !== ROUTINE_DEFAULT_ACCENT ||
        hasScheduleChoice(draft) ||
        draft.description.trim() ||
        draft.projectId ||
        draft.tagIds.length ||
        draft.steps,
    );
}

function cadenceText(recurrenceRule: string, targetTime: string | null) {
    const summary = getTaskRecurrenceSummary({
        recurrenceRule,
        scheduledStart: targetTime ? fromTimeValue(today(), targetTime) : null,
        scheduledEnd: null,
    });
    const label = summary?.label ?? "Repeats";
    return {
        subtitle: `${label}${targetTime ? "" : ", any time"}`,
        cadence: recurrenceRule === "FREQ=DAILY" ? "Every day" : label,
    };
}

function extrasSummary({ steps, tagIds, description }: RoutineDraft, projectName: string | undefined) {
    return [
        steps ? `${steps.length} step${steps.length > 1 ? "s" : ""}` : null,
        projectName,
        tagIds.length ? `${tagIds.length} tag${tagIds.length > 1 ? "s" : ""}` : null,
        description.trim() ? "purpose" : null,
    ]
        .filter(Boolean)
        .join(" · ");
}

function whenFields(draft: RoutineDraft, cadence: string) {
    const { targetTime, setTargetTime, timeList, setTimeList, manyTimes, targetTimes, setTargetTimes } = draft;
    const { reminderEnabled, setReminderEnabled, setReminderTouched } = draft;
    return (
        <>
            <div className="space-y-3">
                <span className={FIELD_LABEL}>When</span>
                <ComposerTabs
                    ariaLabel="When"
                    options={[
                        { id: "any", label: "Any time" },
                        { id: "set", label: "At set times" },
                    ]}
                    value={targetTime ? "set" : "any"}
                    onChange={(next) => setTargetTime(next === "set" ? (targetTime ?? DEFAULT_TIME) : null)}
                />
                {targetTime ? (
                    <>
                        <RoutineTimes times={timeList} onChange={setTimeList} cadence={cadence} />
                        <ComposerToggle
                            icon={Bell}
                            label="Remind me"
                            description={timeList.length > 1 ? "At each time." : "A nudge at this time."}
                            checked={reminderEnabled}
                            onCheckedChange={(on) => {
                                setReminderTouched(true);
                                setReminderEnabled(on);
                            }}
                            ariaLabel={timeList.length > 1 ? "Remind me at each time" : "Remind me at this time"}
                        />
                    </>
                ) : null}
            </div>

            {manyTimes || !targetTime ? null : (
                <div role="group" aria-label="Times by day">
                    <span className={`mb-2 flex items-center gap-1.5 ${FIELD_LABEL}`}>
                        <CalendarClock size={12} aria-hidden="true" />
                        Times by day
                    </span>
                    <DayTimes value={targetTimes} usualTime={targetTime} onChange={setTargetTimes} />
                </div>
            )}
        </>
    );
}

function extraFields(draft: RoutineDraft, projects: { id: string; name: string }[]) {
    const { manyTimes, steps, setSteps, description, setDescription, projectId, setProjectId, tagIds, setTagIds } =
        draft;
    return (
        <ComposerMore summary={extrasSummary(draft, projects.find((project) => project.id === projectId)?.name)}>
            {manyTimes ? null : (
                <div role="group" aria-label="Steps">
                    <span className={`mb-1 flex items-center gap-1.5 ${FIELD_LABEL}`}>
                        <ListChecks size={12} aria-hidden="true" />
                        Steps
                    </span>
                    <RoutineStepsEditor steps={steps ?? []} onChange={setSteps} />
                </div>
            )}

            <label className="block">
                <span className={`mb-2 flex items-center gap-1.5 ${FIELD_LABEL}`}>
                    <StickyNote size={12} aria-hidden="true" />
                    Purpose
                </span>
                <textarea
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    rows={2}
                    placeholder="Why this routine matters to you…"
                    className={`${COMPOSER_FIELD} resize-y`}
                />
            </label>

            <div>
                {projects.length > 0 ? (
                    <FieldRow icon={FolderOpen} label="List">
                        <ValueSelect
                            label="List"
                            value={projectId ?? ""}
                            onChange={(id) => setProjectId(id || null)}
                            options={[
                                { value: "", label: "None" },
                                ...projects.map((project) => ({ value: project.id, label: project.name })),
                            ]}
                        />
                    </FieldRow>
                ) : null}
                <FieldBlock icon={Tag} label="Tags">
                    <TagField
                        tagIds={tagIds}
                        onAdd={(id) => setTagIds((prev) => [...prev, id])}
                        onRemove={(id) => setTagIds((prev) => prev.filter((tagId) => tagId !== id))}
                    />
                </FieldBlock>
            </div>
        </ComposerMore>
    );
}

function routineFields({
    draft,
    projects,
    cadence,
    autoFocus,
    submit,
}: {
    draft: RoutineDraft;
    projects: { id: string; name: string }[];
    cadence: string;
    autoFocus: boolean;
    submit: () => Promise<void>;
}) {
    const { title, setTitle, emoji, setEmoji, colorAccent, setColorAccent, setDescription, setRecurrenceRule } = draft;
    const { nlp, choices, recurrenceRule } = draft;
    return (
        <>
            <div className="space-y-3">
                <ComposerTitle
                    autoFocus={autoFocus}
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.nativeEvent.isComposing && title.trim()) void submit();
                    }}
                    placeholder="Name this routine…"
                    maxLength={200}
                    aria-label="Routine name"
                    leading={
                        <span className="flex items-center" style={{ color: routineTone(colorAccent) }}>
                            <EmojiMarkButton emoji={emoji} onChange={setEmoji} />
                            <ColourDot
                                options={ROUTINE_SWATCHES}
                                value={colorAccent}
                                onChange={setColorAccent}
                                label="Routine colour"
                            />
                        </span>
                    }
                />
                <DraftRow
                    applied={nlp.applied}
                    suggestions={nlp.suggestions}
                    shownElsewhere={["recurrence", "scheduled_start", "project", "tag"]}
                    {...choices.row}
                />
                {title.trim() ? null : (
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Ideas">
                        {IDEAS.map((idea) => (
                            <button
                                key={idea.title}
                                type="button"
                                onClick={() => {
                                    setTitle(idea.title);
                                    setEmoji(idea.emoji);
                                    setColorAccent(idea.colorAccent);
                                    setDescription(idea.description);
                                    setRecurrenceRule(idea.recurrenceRule);
                                }}
                                className={`${CHIP_BASE} ${CHIP_IDLE} px-3`}
                            >
                                <span aria-hidden="true">{idea.emoji}</span>
                                {idea.title}
                            </button>
                        ))}
                    </div>
                )}
            </div>

            <div className="space-y-2">
                <span className={FIELD_LABEL}>Repeats</span>
                <CadencePicker value={recurrenceRule} onChange={setRecurrenceRule} />
            </div>

            {whenFields(draft, cadence)}

            {extraFields(draft, projects)}
        </>
    );
}

export function useRoutineComposer({
    onSaved,
}: {
    onSaved: (created: Habit | null | undefined) => void;
}): ComposerDraft {
    const shell = useShellMode();
    const { mutate: createHabit, isPending } = useCreateHabit();
    const { data: projects = [] } = useOwnProjects();
    const { data: allTags = [] } = useTags();
    const draft = useRoutineDraft(projects, allTags);
    const { title, emoji, colorAccent, targetTimes, ruleState, timeState, reminderEnabled, description } = draft;
    const { projectState, tagState, touched, nlp, recurrenceRule, targetTime, steps, manyTimes, reset } = draft;

    const submit = async () => {
        if (!title.trim() || isPending) return;
        send(nlp.ready ? nlp : await nlp.finalize());
    };

    const send = (draft: NlpParseOutput) => {
        const { fields } = draft;
        const time = chosen(touched.has("timeOfDay"), timeState, fields.timeOfDay);
        const parsed = createHabitSchema.safeParse(
            routineInput({
                title: (draft.cleanedTitle || title).trim(),
                description,
                recurrenceRule: chosen(touched.has("recurrenceRule"), ruleState, fields.recurrenceRule),
                colorAccent,
                time,
                targetTimes: time ? targetTimes : null,
                manyTimes,
                emoji,
                reminderEnabled,
                projectId: chosen(touched.has("projectId"), projectState, fields.projectId),
                tagIds: chosen(touched.has("tagIds"), tagState, fields.tagIds.length ? fields.tagIds : null),
                steps,
            }),
        );
        if (!parsed.success) {
            toast.error(parsed.error.issues[0]?.message ?? "Couldn't create routine");
            return;
        }
        createHabit(parsed.data, {
            onSuccess: (created) => {
                reset();
                onSaved(created);
            },
        });
    };

    const { subtitle, cadence } = cadenceText(recurrenceRule, targetTime);

    return {
        title: "New routine",
        icon: Flame,
        tone: "habits",
        subtitle,
        isDirty: hasRoutineContent(draft),
        discardTitle: "Discard this routine?",
        submit: {
            onSubmit: () => void submit(),
            submitLabel: isPending ? "Creating…" : "Create routine",
            icon: Flame,
            tone: "habits",
            disabled: !title.trim() || isPending,
        },
        reset,
        children: routineFields({ draft, projects, cadence, autoFocus: !shell.isCompact, submit }),
    };
}
