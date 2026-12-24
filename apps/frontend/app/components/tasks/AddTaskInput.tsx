import { useRef, useState, type ComponentProps, type Dispatch, type SetStateAction } from "react";
import { Plus, CalendarHeart } from "lucide-react";
import { useCreateTask } from "../../hooks/tasks/use-create-task";
import { useEditableProjects } from "../../hooks/projects/use-own-projects";
import { useTags } from "../../hooks/tags/use-tags";
import { computeNextOrderIndex } from "../../lib/utils/order-index";
import { useSettings } from "../../hooks/core/use-settings";
import { mapPriorityNameToNumber } from "../../lib/utils/task/task-defaults";
import { buildTypedTaskInput } from "../../lib/utils/task/typed-task-input";
import type { EffortLevel, Task, TaskPriority } from "@cadence/contracts/task";
import { isFloatingFocus } from "../../lib/utils/dom";
import type { ScheduleUpdates } from "./QuickScheduleSurface";
import { QuickAddActionTray } from "./QuickAddActionTray";
import { DraftRow, useDraftChoices } from "./DraftRow";
import { AcceptedEffort, EffortSuggestionRow } from "./TaskWeightFields";
import { useEffortSuggestion } from "../../hooks/tasks/use-effort-suggestion";
import { TASK_FIELDS, useNlpParse, type NlpParseOutput } from "../../hooks/use-nlp-parse";
import type { DraftFields } from "@cadence/domain/nlp-draft";
import { trackUsageEvent } from "../../lib/api/track-event";
import * as ContextMenu from "../primitives/ContextMenu";
import { AddPersonalEventDialog } from "../calendar/AddPersonalEventDialog";

interface AddTaskInputProps {
    projectId?: string;
    sectionId?: string;
    compact?: boolean;
    placeholder?: string;
    tasks: Task[];
}

function wordsSettings(userSettings: ReturnType<typeof useSettings>["data"]) {
    const intelligence = userSettings?.tasks?.intelligence;
    return {
        parseOn: intelligence?.nlpEnabled !== false,
        dateStyle: userSettings?.dateTime?.dateStyle ?? "mdy",
    };
}

function manualFields(
    project: string | null | undefined,
    tags: string[] | undefined,
    deadline: ScheduleUpdates | null,
): Partial<DraftFields> {
    return {
        ...(project !== undefined && { projectId: project }),
        ...(tags && { tagIds: tags }),
        ...(deadline && {
            dueDate: deadline.dueDate,
            scheduledStart: deadline.scheduledStart,
            scheduledEnd: deadline.scheduledEnd,
            recurrenceRule: deadline.recurrenceRule,
        }),
    };
}

function formClass(compact: boolean, isFocused: boolean) {
    return `
                flex flex-wrap items-center border
                ${compact ? "gap-2 rounded-[10px] px-3 py-2 shadow-none" : "gap-4 rounded-[28px] px-5 py-[13px]"}
                transition-[color,background-color,border-color,box-shadow] duration-200
                ${compact && !isFocused ? "border-transparent bg-transparent hover:bg-wash/[0.02]" : ""}
                ${!compact && !isFocused ? "border-twilight-border bg-transparent hover:border-twilight-border-light" : ""}
                ${isFocused && !compact ? "border-accent-primary/20 bg-wash/[0.03] shadow-[0_0_0_1px_color-mix(in_srgb,var(--accent-primary)_8%,transparent),0_4px_24px_color-mix(in_srgb,var(--accent-primary)_4%,transparent)]" : ""}
                ${isFocused && compact ? "border-accent-primary/40 bg-wash/[0.04]" : ""}
            `;
}

function leadingMenu(compact: boolean, isFocused: boolean, onAddEvent: () => void) {
    return (
        <ContextMenu.Root>
            <ContextMenu.Trigger asChild>
                <span className="shrink-0 cursor-default">
                    <Plus
                        size={compact ? 14 : 18}
                        aria-hidden="true"
                        className={`transition-colors duration-200 ${isFocused ? "text-accent-primary" : "text-twilight-text-muted"}`}
                    />
                </span>
            </ContextMenu.Trigger>
            <ContextMenu.Content>
                <ContextMenu.Item onSelect={onAddEvent}>
                    <div className="flex items-center gap-2">
                        <CalendarHeart size={15} />
                        <span>Add personal event</span>
                    </div>
                </ContextMenu.Item>
            </ContextMenu.Content>
        </ContextMenu.Root>
    );
}

function titleInput({
    value,
    compact,
    placeholder,
    onType,
    onClear,
}: {
    value: string;
    compact: boolean;
    placeholder: string | undefined;
    onType: (value: string) => void;
    onClear: () => void;
}) {
    return (
        <input
            type="text"
            data-add-task-input
            value={value}
            onChange={(e) => onType(e.target.value)}
            placeholder={placeholder ?? (compact ? "Add task to section..." : "What needs to be done?")}
            aria-label="New task title"
            className={`flex-1 bg-transparent text-twilight-text placeholder:text-twilight-text-muted/60 ${compact ? "text-sm h-7" : "h-7 text-base"}`}
            onKeyDown={(e) => {
                if (e.key === "Escape") {
                    onClear();
                    (e.target as HTMLInputElement).blur();
                }
            }}
        />
    );
}

function trayVisible(
    isTrayOpen: boolean,
    parsed: NlpParseOutput,
    literal: unknown,
    effortSuggestion: unknown,
    effort: EffortLevel,
) {
    return Boolean(
        isTrayOpen ||
        parsed.applied.length > 0 ||
        parsed.suggestions.length > 0 ||
        literal ||
        effortSuggestion ||
        effort,
    );
}

function DraftTray({
    compact,
    quickAddSettings,
    projectId,
    preview,
    parsed,
    choiceRow,
    effort,
    effortSuggestion,
    onScheduleChange,
    onProjectChange,
    onTagsChange,
    onEffortChange,
    onEffortDismiss,
}: {
    compact: boolean;
    quickAddSettings: ComponentProps<typeof QuickAddActionTray>["quickAddSettings"];
    projectId: string | undefined;
    preview: ScheduleUpdates;
    parsed: NlpParseOutput;
    choiceRow: ReturnType<typeof useDraftChoices>["row"];
    effort: EffortLevel;
    effortSuggestion: ReturnType<typeof useEffortSuggestion>;
    onScheduleChange: (updates: ScheduleUpdates) => void;
    onProjectChange: ComponentProps<typeof QuickAddActionTray>["onProjectChange"];
    onTagsChange: Dispatch<SetStateAction<string[] | undefined>>;
    onEffortChange: (effort: EffortLevel) => void;
    onEffortDismiss: () => void;
}) {
    return (
        <div className={`flex w-full flex-col gap-2 empty:hidden ${compact ? "pl-6" : "pl-8"}`}>
            <QuickAddActionTray
                quickAddSettings={quickAddSettings}
                projectLocked={Boolean(projectId)}
                excludeActions={["priority"]}
                dueDate={preview.dueDate}
                scheduledStart={preview.scheduledStart}
                endDate={preview.endDate}
                scheduledEnd={preview.scheduledEnd}
                recurrenceRule={preview.recurrenceRule}
                priority={null}
                projectId={projectId ?? parsed.fields.projectId}
                tagIds={parsed.fields.tagIds}
                onScheduleChange={(updates) => onScheduleChange(updates)}
                onPriorityChange={() => undefined}
                onProjectChange={(value) => onProjectChange(value)}
                onToggleTag={(tagId) =>
                    onTagsChange((current) => {
                        const shown = current ?? parsed.fields.tagIds;
                        return shown.includes(tagId) ? shown.filter((item) => item !== tagId) : [...shown, tagId];
                    })
                }
            />
            <DraftRow
                applied={parsed.applied}
                suggestions={parsed.suggestions}
                shownElsewhere={["due_date", "scheduled_start", "project", "tag"]}
                {...choiceRow}
            />
            {effort ? (
                <AcceptedEffort level={effort} onUndo={() => onEffortChange(null)} />
            ) : effortSuggestion ? (
                <EffortSuggestionRow suggestion={effortSuggestion} onUse={onEffortChange} onDismiss={onEffortDismiss} />
            ) : null}
        </div>
    );
}

const hasDay = (schedule: ScheduleUpdates) => Boolean(schedule.dueDate || schedule.scheduledStart);

export function AddTaskInput({ projectId, sectionId, tasks, compact = false, placeholder }: AddTaskInputProps) {
    const [value, setValue] = useState("");
    const [isFocused, setIsFocused] = useState(false);
    const [isTrayOpen, setIsTrayOpen] = useState(false);
    const [showEventDialog, setShowEventDialog] = useState(false);
    const [manualProject, setManualProject] = useState<string | null | undefined>(undefined);
    const [manualTags, setManualTags] = useState<string[] | undefined>(undefined);
    const choices = useDraftChoices();
    const { dismissed, accepted, literal } = choices;
    const [deadline, setDeadline] = useState<ScheduleUpdates | null>(null);
    const [effort, setEffort] = useState<EffortLevel>(null);
    const [effortDismissed, setEffortDismissed] = useState(false);
    const submitting = useRef(false);

    const createTask = useCreateTask();
    const { data: projects = [] } = useEditableProjects();
    const { data: tags = [] } = useTags();
    const { data: userSettings } = useSettings();
    const taskDefaults = userSettings?.tasks;
    const { parseOn, dateStyle } = wordsSettings(userSettings);
    const manual = manualFields(manualProject, manualTags, deadline);
    const parsedInput = useNlpParse({
        input: value,
        projects: projectId ? [] : projects,
        tags,
        dismissedEntityIds: dismissed,
        acceptedEntityIds: accepted,
        manual,
        literal,
        capabilities: TASK_FIELDS,
        sourceSurface: "inline_add",
        dateStyle,
        enabled: parseOn,
    });

    const effortSuggestion = useEffortSuggestion({
        title: parsedInput.cleanedTitle,
        projectId: projectId ?? parsedInput.fields.projectId,
        chosen: effort ?? undefined,
        dismissed: effortDismissed,
        literal,
        open: Boolean(value.trim()),
    });

    const schedule = (draft: Pick<NlpParseOutput, "fields">): ScheduleUpdates => ({
        dueDate: draft.fields.dueDate,
        endDate: deadline?.endDate ?? null,
        scheduledStart: draft.fields.scheduledStart,
        scheduledEnd: draft.fields.scheduledEnd,
        recurrenceRule: draft.fields.recurrenceRule,
    });

    const save = (draft: NlpParseOutput) => {
        const rawTitle = value.trim();
        const placement = taskDefaults?.newTaskPlacement ?? "bottom";
        const orderIndex = placement === "top" ? 0 : computeNextOrderIndex(tasks);

        trackUsageEvent("task.create", { surface: "inline_add", object_type: "task" });
        createTask.mutate(
            buildTypedTaskInput({
                rawInput: value,
                title: draft.cleanedTitle || rawTitle,
                schedule: schedule(draft),
                priority: (draft.fields.priority ||
                    mapPriorityNameToNumber(taskDefaults?.defaultPriority)) as TaskPriority,
                projectId: projectId ?? draft.fields.projectId,
                tagIds: draft.fields.tagIds,
                waitingOn: draft.fields.waitingOn,
                durationMinutes: draft.fields.durationMinutes,
                notBefore: draft.fields.notBefore,
                reminderAt: draft.fields.reminderAt,
                surface: "inline_add",
                dateStyle,
                dismissedEntityIds: dismissed,
                extra: {
                    orderIndex,
                    ...(sectionId && { sectionId }),
                    ...(effort && { effort, effortOrigin: "accepted" as const }),
                },
            }),
        );

        setValue("");
        setIsTrayOpen(false);
        setManualProject(undefined);
        setManualTags(undefined);
        choices.reset();
        setDeadline(null);
        setEffort(null);
        setEffortDismissed(false);
    };

    const handleSubmit = async () => {
        if (!value.trim() || submitting.current) return;
        if (parsedInput.ready) return save(parsedInput);
        submitting.current = true;
        try {
            save(await parsedInput.finalize());
        } finally {
            submitting.current = false;
        }
    };

    const previewDeadline = schedule(parsedInput);
    const hasDeadlineSet = hasDay(previewDeadline);

    return (
        <form
            onSubmit={(e) => {
                e.preventDefault();
                void handleSubmit();
            }}
            onFocusCapture={() => {
                setIsFocused(true);
                setIsTrayOpen(true);
            }}
            onBlurCapture={(e) => {
                const nextFocused = e.relatedTarget as Node | null;
                if ((nextFocused && e.currentTarget.contains(nextFocused)) || isFloatingFocus(nextFocused)) {
                    return;
                }
                setIsFocused(false);
                setIsTrayOpen(Boolean(value.trim()) || hasDeadlineSet);
            }}
            className={formClass(compact, isFocused)}
            aria-label="Add new task"
            data-focus-container
        >
            {leadingMenu(compact, isFocused, () => setShowEventDialog(true))}
            {titleInput({
                value,
                compact,
                placeholder,
                onType: (next) => {
                    setValue(next);
                    setIsTrayOpen(true);
                },
                onClear: () => setValue(""),
            })}

            {trayVisible(isTrayOpen, parsedInput, literal, effortSuggestion, effort) ? (
                <DraftTray
                    compact={compact}
                    quickAddSettings={taskDefaults?.quickAdd}
                    projectId={projectId}
                    preview={previewDeadline}
                    parsed={parsedInput}
                    choiceRow={choices.row}
                    effort={effort}
                    effortSuggestion={effortSuggestion}
                    onScheduleChange={setDeadline}
                    onProjectChange={setManualProject}
                    onTagsChange={setManualTags}
                    onEffortChange={setEffort}
                    onEffortDismiss={() => setEffortDismissed(true)}
                />
            ) : null}
            <AddPersonalEventDialog open={showEventDialog} onClose={() => setShowEventDialog(false)} />
        </form>
    );
}
