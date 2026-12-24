import { useState } from "react";
import { CalendarDays, FolderOpen, MessageSquare, EllipsisVertical, Tag } from "lucide-react";
import type { InboxItem } from "@cadence/contracts/inbox";
import { useThoughtParse } from "../../hooks/inbox/use-thought-parse";
import { useProcessInboxToTask } from "../../hooks/inbox/use-process-inbox-to-task";
import { useUpdateInboxItem } from "../../hooks/inbox/use-update-inbox-item";
import { useCaptureActions } from "../../hooks/inbox/use-capture-actions";
import { useSettings } from "../../hooks/core/use-settings";
import { useEditableProjects } from "../../hooks/projects/use-own-projects";
import { useMoveToSharedGuard } from "../sharing/MoveToSharedConfirm";
import { useSections } from "../../hooks/sections/use-sections";
import { PRIORITY_ICON, PRIORITY_OPTIONS } from "../tasks/task-choice-options";
import {
    overridesOf,
    placementFor,
    priorityFromWords,
    storedSuggestion,
    type ThoughtOverrides,
} from "../../lib/utils/task/suggested-placement";
import { DetailPanelLayout } from "../shared/DetailPanelLayout";
import { DetailTitle } from "../shared/DetailTitle";
import { CARD, DetailGroup, FieldBlock, FieldRow, ValueSelect } from "../shared/DetailPanelSections";
import { Button } from "../primitives/Button";
import { Tip } from "../primitives/Tooltip";
import * as Menu from "../primitives/DropdownMenu";
import { TagField } from "../tasks/TagField";
import { resolvedNlp } from "../../lib/utils/task/resolved-nlp";
import { DismissButton, DraftRow } from "../tasks/DraftRow";
import { QuickScheduleSurface, type ScheduleUpdates } from "../tasks/QuickScheduleSurface";
import type { Instant, LocalDate } from "@cadence/domain/time";
import { today } from "../../lib/utils/user-zone";
import { CaptureDayChips, placeFields } from "./CaptureDayChips";
import { useWeekLoad } from "./PlaceSheet";

interface ClarifySheetProps {
    item: InboxItem;
    onClose: () => void;
    onOpenFullEditor?: (id: string) => void;
    detailMode?: "peek" | "focus";
    onDetailModeChange?: (mode: "peek" | "focus") => void;
}
function dismissedIdsOf(item: InboxItem) {
    return (item.analysis?.dismissedEntityIds ?? []) as string[];
}

function useThoughtPlacement(item: InboxItem) {
    const stored = overridesOf(item);
    const [suggestion] = useState(() => storedSuggestion(item));
    const [wordsPriority, setWordsPriority] = useState(() => priorityFromWords(item));
    const dismissed = dismissedIdsOf(item);
    const parse = useThoughtParse(item.rawText, dismissed);
    const title = stored.title ?? (parse.cleanedTitle || item.rawText);
    const placement = placementFor(item, { cue: parse.projectId, suggestion });
    const projectId = placement?.projectId ?? null;
    const suggested = stored.projectId === undefined && !parse.projectId && suggestion !== null;
    const { data: sections = [] } = useSections(projectId);
    const sectionId = sections.some((section) => section.id === placement?.sectionId) ? placement!.sectionId : null;
    const tagIds = stored.tagIds ?? parse.tagIds;
    return {
        stored,
        parse,
        dismissed,
        title,
        projectId,
        suggested,
        sections,
        sectionId,
        tagIds,
        wordsPriority,
        setWordsPriority,
    };
}

function priorityOf<T>(parsed: T, fromWords: number) {
    return parsed ?? (fromWords || undefined);
}

function placementTiming(useCustom: boolean, when: LocalDate | Instant | undefined, schedule: ScheduleUpdates) {
    if (useCustom) {
        return {
            scheduledDay: schedule.scheduledStart ? undefined : schedule.dueDate,
            scheduledStart: schedule.scheduledStart,
            scheduledEnd: schedule.scheduledEnd,
            recurrenceRule: schedule.recurrenceRule,
        };
    }
    return when ? placeFields(when) : { dueDate: null, scheduledStart: null, scheduledEnd: null };
}

function titleNotes({
    item,
    title,
    parse,
    wordsPriority,
    setWordsPriority,
}: {
    item: InboxItem;
    title: string;
    parse: ReturnType<typeof useThoughtParse>;
    wordsPriority: number;
    setWordsPriority: (priority: 0) => void;
}) {
    return (
        <>
            {parse.priority == null && wordsPriority > 0 && (
                <p className="mt-2 flex items-center gap-1.5 text-xs text-twilight-text-muted">
                    <PRIORITY_ICON size={12} aria-hidden="true" />
                    Priority: {PRIORITY_OPTIONS.find((o) => o.value === wordsPriority)?.label} · from your words
                    <DismissButton label="Don't set this priority" onClick={() => setWordsPriority(0)} />
                </p>
            )}
            {title.trim() !== item.rawText.trim() && (
                <p className="mt-2 text-xs text-twilight-text-muted">From: {item.rawText}</p>
            )}
        </>
    );
}

function organizeFields({
    projects,
    projectId,
    sections,
    sectionId,
    suggested,
    tagIds,
    save,
}: {
    projects: { id: string; name: string }[];
    projectId: string | null;
    sections: { id: string; name: string }[];
    sectionId: string | null;
    suggested: boolean;
    tagIds: string[];
    save: (patch: ThoughtOverrides) => void;
}) {
    return (
        <DetailGroup title="Organize">
            <FieldRow icon={FolderOpen} label="List">
                <ValueSelect
                    label="List"
                    value={projectId ?? ""}
                    onChange={(id) => save({ projectId: id || null, sectionId: null })}
                    options={[{ value: "", label: "None" }, ...projects.map((p) => ({ value: p.id, label: p.name }))]}
                />
            </FieldRow>
            {projectId && sections.length > 0 && (
                <FieldRow icon={FolderOpen} label="Section">
                    <ValueSelect
                        label="Section"
                        value={sectionId ?? ""}
                        onChange={(id) => save({ sectionId: id || null })}
                        options={[
                            { value: "", label: "None" },
                            ...sections.map((section) => ({ value: section.id, label: section.name })),
                        ]}
                    />
                </FieldRow>
            )}
            {suggested && <p className="px-1 text-xs text-twilight-text-muted">Suggested from your lists</p>}
            <FieldBlock icon={Tag} label="Tags">
                <TagField
                    tagIds={tagIds}
                    onAdd={(id) => save({ tagIds: [...tagIds, id] })}
                    onRemove={(id) => save({ tagIds: tagIds.filter((t) => t !== id) })}
                />
            </FieldBlock>
        </DetailGroup>
    );
}

function moreActions({
    item,
    onClose,
    onOpenFullEditor,
    disabled,
    runPlace,
    status,
}: {
    item: InboxItem;
    onClose: () => void;
    onOpenFullEditor: ((id: string) => void) | undefined;
    disabled: boolean;
    runPlace: (when?: LocalDate | Instant, openEditor?: boolean) => void;
    status: ReturnType<typeof useCaptureActions>;
}) {
    return (
        <Menu.Root>
            <Tip label="More actions">
                <Menu.Trigger asChild>
                    <Button variant="ghost" size="icon" aria-label="More thought actions">
                        <EllipsisVertical size={18} />
                    </Button>
                </Menu.Trigger>
            </Tip>
            <Menu.Content align="end">
                {onOpenFullEditor && (
                    <Menu.Item disabled={disabled} onSelect={() => runPlace(undefined, true)}>
                        <span>
                            Make it a task
                            <span className="block text-xs text-twilight-text-muted">
                                No day yet · opens it for details
                            </span>
                        </span>
                    </Menu.Item>
                )}
                <Menu.Item
                    disabled={disabled}
                    onSelect={() => {
                        void status
                            .setStatus(item, "kept")
                            .then(onClose)
                            .catch(() => {});
                    }}
                >
                    Keep as a note
                </Menu.Item>
                <Menu.Item
                    disabled={disabled}
                    variant="danger"
                    onSelect={() => {
                        void status
                            .setStatus(item, "discarded")
                            .then(onClose)
                            .catch(() => {});
                    }}
                >
                    Discard
                </Menu.Item>
            </Menu.Content>
        </Menu.Root>
    );
}

export function ClarifySheet({
    item,
    onClose,
    onOpenFullEditor,
    detailMode = "peek",
    onDetailModeChange,
}: ClarifySheetProps) {
    const { data: settings } = useSettings();
    const update = useUpdateInboxItem();
    const process = useProcessInboxToTask();
    const status = useCaptureActions();
    const { data: projects = [] } = useEditableProjects();
    const { guard: guardSharedMove, dialog: sharedMoveDialog } = useMoveToSharedGuard("capture");
    const {
        stored,
        parse,
        dismissed,
        title,
        projectId,
        suggested,
        sections,
        sectionId,
        tagIds,
        wordsPriority,
        setWordsPriority,
    } = useThoughtPlacement(item);
    const { lightest } = useWeekLoad(today());
    const [custom, setCustom] = useState(false);
    const [schedule, setSchedule] = useState<ScheduleUpdates>({
        dueDate: null,
        endDate: null,
        scheduledStart: null,
        scheduledEnd: null,
        recurrenceRule: null,
    });
    const save = (patch: ThoughtOverrides) =>
        update.mutate({ id: item.id, analysis: { ...item.analysis, userOverrides: { ...stored, ...patch } } });
    const place = async (when?: LocalDate | Instant, openEditor = false, useCustom = false) => {
        const task = await process.mutateAsync({
            inboxItemId: item.id,
            rawText: item.rawText,
            title,
            projectId,
            sectionId,
            tagIds,
            priority: priorityOf(parse.priority, wordsPriority),
            durationEstimate: parse.durationMinutes,
            ...placementTiming(useCustom, when, schedule),
            waitingOn: parse.waitingOn,
            reminderAt: parse.fields.reminderAt,
            notBefore: parse.fields.notBefore,
            nlp: resolvedNlp(item.rawText, "clarify_sheet", settings?.dateTime.dateStyle ?? "mdy", dismissed, {
                title,
                projectId,
                tagIds,
            }),
            skipOptimisticRemoval: openEditor,
            successLabel: openEditor ? "Made a task" : undefined,
        });
        if (task && openEditor) onOpenFullEditor?.(task.id);
        else onClose();
    };
    const runPlace = (when?: LocalDate | Instant, openEditor = false, useCustom = false) => {
        const dest = projects.find((p) => p.id === projectId);
        guardSharedMove(dest, false, () => {
            void place(when, openEditor, useCustom).catch(() => {});
        });
    };
    const openCustom = () => {
        const detected = parse.scheduledStart ?? parse.dueDate;
        setSchedule({
            dueDate: parse.scheduledStart ? null : detected,
            endDate: null,
            scheduledStart: parse.scheduledStart,
            scheduledEnd: null,
            recurrenceRule: parse.recurrenceRule,
        });
        setCustom(true);
    };
    const disabled = process.isPending || update.isPending;

    return (
        <>
            {sharedMoveDialog}
            <DetailPanelLayout
                title={title}
                leading={<MessageSquare size={20} aria-hidden />}
                onClose={onClose}
                closeLabel="Close thought details"
                mode={detailMode}
                onModeChange={onDetailModeChange}
            >
                <DetailTitle value={title} label="Edit thought title" onSave={(next) => save({ title: next })}>
                    <DraftRow
                        applied={parse.applied}
                        suggestions={[]}
                        shownElsewhere={["due_date", "scheduled_start", "project", "tag"]}
                        literal={false}
                        onDismiss={(id) =>
                            update.mutate({
                                id: item.id,
                                analysis: { ...item.analysis, dismissedEntityIds: [...dismissed, id] },
                            })
                        }
                        onAccept={() => {}}
                        onLiteral={() => {}}
                    />
                    {titleNotes({ item, title, parse, wordsPriority, setWordsPriority })}
                </DetailTitle>
                <div className={`${CARD} flex shrink-0 flex-col`}>
                    <DetailGroup title="When">
                        <FieldBlock icon={CalendarDays} label="Place on">
                            <CaptureDayChips
                                detected={parse.scheduledStart ?? parse.dueDate}
                                lightest={lightest}
                                onPlace={runPlace}
                                onPick={openCustom}
                                disabled={disabled}
                            />
                        </FieldBlock>
                        {custom && (
                            <div className="flex flex-col gap-3 pt-2">
                                <QuickScheduleSurface
                                    {...schedule}
                                    onChange={(patch) => setSchedule((old) => ({ ...old, ...patch }))}
                                    onRequestClose={() => setCustom(false)}
                                />
                                <Button
                                    disabled={disabled || (!schedule.dueDate && !schedule.scheduledStart)}
                                    onClick={() => runPlace(undefined, false, true)}
                                >
                                    Place with this schedule
                                </Button>
                            </div>
                        )}
                    </DetailGroup>
                    {organizeFields({ projects, projectId, sections, sectionId, suggested, tagIds, save })}
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="secondary" className="flex-1" disabled={disabled} onClick={() => runPlace()}>
                        Keep with no day
                    </Button>
                    {moreActions({ item, onClose, onOpenFullEditor, disabled, runPlace, status })}
                </div>
            </DetailPanelLayout>
        </>
    );
}
