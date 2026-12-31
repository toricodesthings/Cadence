import React from "react";
import { isAssistantToolPart, type AssistantToolPart } from "../../lib/ai/messages";
import type { UIMessage } from "ai";
import { ToolActivityChip, WriteConfirmChip, type ToolCall } from "./ToolActivityChip";
import { ProposalCard } from "./widgets/ProposalCard";
import { TaskBatchCard } from "./widgets/TaskBatchCard";
import { UpdateTasksCard } from "./widgets/UpdateTasksCard";
import { SubtaskEditCard } from "./widgets/SubtaskEditCard";
import {
    DeleteTasksCard,
    DuplicateTasksCard,
    ReorderTasksCard,
    RescheduleCard,
    SetStateCard,
} from "./widgets/TaskListCards";
import {
    CreateEventCard,
    CreateProjectCard,
    CreateSectionsCard,
    CreateTagCard,
    DeleteEventCard,
    DeleteHabitCard,
    DeleteSectionCard,
    CreateHabitCard,
    LogHabitCard,
    UpdateEventCard,
    UpdateHabitCard,
    UpdateSectionCard,
} from "./widgets/SmallCards";
import { DeleteCapturesCard, UpdateCapturesCard } from "./widgets/CaptureCards";
import {
    CreateFocusViewCard,
    DeleteFocusViewCard,
    DeleteProjectCard,
    DeleteTagCard,
    UpdateFocusViewCard,
    UpdateProjectCard,
    UpdateTagCard,
} from "./widgets/OrganizeCards";
import { outcomeOf, type ToolPartOf, type ToolRenderContext } from "./widgets/ApprovalCard";
import { SettingsCard } from "./widgets/SettingsCard";
import { RememberReceipt } from "./widgets/RememberReceipt";
import { FindTimeCard, FitDayCard } from "./widgets/PlanCards";
import { Sparkles } from "lucide-react";
import { TOOL_CATALOG, isToolName, type ToolKind, type ToolName } from "@cadence/contracts/ai-tools";

interface ToolDescriptor {
    class: ToolKind;
    label: string;
    render?: (ctx: ToolRenderContext<never>) => React.ReactNode;
}

const card =
    <N extends ToolName>(Card: React.ComponentType<{ ctx: ToolRenderContext<N> }>) =>
    (ctx: ToolRenderContext<N>) => <Card ctx={ctx} />;

const TOOL_REGISTRY: { [N in ToolName]: { label: string; render?: (ctx: ToolRenderContext<N>) => React.ReactNode } } = {
    get_tasks: { label: "Checked your tasks" },
    get_task_detail: { label: "Checked your tasks" },
    get_projects: { label: "Checked your lists" },
    get_tags: { label: "Checked your tags" },
    get_habits: { label: "Looked at your routines" },
    get_habit_status_today: { label: "Looked at your routines" },
    get_habit_history: { label: "Looked back at your routines" },
    get_inbox_items: { label: "Looked through Capture" },
    get_user_metrics: { label: "Took a look around" },
    get_schedule_window: { label: "Scanned your schedule" },
    get_events: { label: "Looked at your events" },
    get_focus_views: { label: "Looked at your focus views" },
    get_cadence_help: { label: "Checked the Cadence guide" },
    get_settings: { label: "Checked your settings" },
    find_time: { label: "Looked for a gap", render: card(FindTimeCard) },
    fit_day: { label: "Laid out your day", render: card(FitDayCard) },
    recall: { label: "Thought back to what you told me" },
    search_past_chats: { label: "Looked through your past chats" },

    create_tasks: { label: "Added tasks", render: card(TaskBatchCard) },
    duplicate_tasks: { label: "Copied tasks", render: card(DuplicateTasksCard) },
    update_tasks: { label: "Changed tasks", render: card(UpdateTasksCard) },
    reorder_tasks: { label: "Reordered tasks", render: card(ReorderTasksCard) },
    edit_subtasks: { label: "Changed a checklist", render: card(SubtaskEditCard) },
    set_task_state: { label: "Moved tasks", render: card(SetStateCard) },
    delete_tasks: { label: "Deleted tasks", render: card(DeleteTasksCard) },
    reschedule_tasks: { label: "Rescheduled tasks", render: card(RescheduleCard) },
    update_captures: { label: "Changed captures", render: card(UpdateCapturesCard) },
    delete_captures: { label: "Deleted captures", render: card(DeleteCapturesCard) },
    create_project: { label: "Made a list", render: card(CreateProjectCard) },
    update_project: { label: "Changed a list", render: card(UpdateProjectCard) },
    delete_project: { label: "Deleted a list", render: card(DeleteProjectCard) },
    create_sections: { label: "Added sections", render: card(CreateSectionsCard) },
    update_section: { label: "Changed a section", render: card(UpdateSectionCard) },
    delete_section: { label: "Deleted a section", render: card(DeleteSectionCard) },
    create_tag: { label: "Made a tag", render: card(CreateTagCard) },
    update_tag: { label: "Changed a tag", render: card(UpdateTagCard) },
    delete_tag: { label: "Deleted a tag", render: card(DeleteTagCard) },
    log_habit: { label: "Logged a routine", render: card(LogHabitCard) },
    create_habit: { label: "Added a routine", render: card(CreateHabitCard) },
    update_habit: { label: "Changed a routine", render: card(UpdateHabitCard) },
    delete_habit: { label: "Deleted a routine", render: card(DeleteHabitCard) },
    save_event: {
        label: "Saved an event",
        render: (ctx) => (ctx.part?.input?.eventId ? <UpdateEventCard ctx={ctx} /> : <CreateEventCard ctx={ctx} />),
    },
    delete_event: { label: "Deleted an event", render: card(DeleteEventCard) },
    save_focus_view: {
        label: "Saved a focus view",
        render: (ctx) =>
            ctx.part?.input?.focusViewId ? <UpdateFocusViewCard ctx={ctx} /> : <CreateFocusViewCard ctx={ctx} />,
    },
    delete_focus_view: { label: "Deleted a focus view", render: card(DeleteFocusViewCard) },

    update_settings: { label: "Changed settings", render: card(SettingsCard) },

    remember: { label: "Remembered", render: card(RememberReceipt) },

    capture_to_inbox: { label: "Saved to your inbox" },

    ask_user: { label: "Asked you" },
};

const RETIRED_CAPTURE_WRITES = new Set(["structure_inbox_item", "structure_captures"]);
const RETIRED_WRITES: Record<string, (ctx: ToolRenderContext<never>) => React.ReactNode> = {
    create_event: card(CreateEventCard),
    update_event: card(UpdateEventCard),
    create_focus_view: card(CreateFocusViewCard),
    update_focus_view: card(UpdateFocusViewCard),
};

function RetiredProposal({ applied }: { applied: boolean }) {
    const label = "Earlier suggestion";
    return (
        <ProposalCard
            state="output-available"
            eyebrow={label}
            eyebrowGlyph={Sparkles}
            ariaLabel={label}
            primaryLabel=""
            resolvedCommitted={applied}
            resolvedText={`${label} · ${applied ? "applied" : "not applied"}`}
        >
            {null}
        </ProposalCard>
    );
}

export function getToolDescriptor(toolName: string | undefined): ToolDescriptor | undefined {
    return toolName && isToolName(toolName)
        ? { class: TOOL_CATALOG[toolName].kind, ...TOOL_REGISTRY[toolName] }
        : undefined;
}

function hasDecisionCommit(output: unknown): boolean {
    return typeof output === "object" && output !== null && "decision" in output && output.decision === "commit";
}

function retiredProposalApplied(part: AssistantToolPart, toolName: string | undefined): boolean | undefined {
    if (toolName?.startsWith("propose_")) return hasDecisionCommit(part.output);
    if (toolName && RETIRED_CAPTURE_WRITES.has(toolName)) return outcomeOf(part, true) === "done";
    return undefined;
}

export function ToolPart({
    part,
    answer,
    stale,
    reply,
}: {
    part: AssistantToolPart;
    answer?: ToolRenderContext["answer"];
    stale?: boolean;
    reply?: ToolRenderContext["reply"];
}) {
    const toolName = safeToolName(part);
    const descriptor = getToolDescriptor(toolName);
    const applied = retiredProposalApplied(part, toolName);
    if (applied !== undefined) return <RetiredProposal applied={applied} />;
    const typedPart = part as ToolPartOf<never>;
    const retired = toolName ? RETIRED_WRITES[toolName] : undefined;
    if (retired) return <>{retired({ part: typedPart, toolName: toolName!, answer, stale })}</>;

    if (!descriptor) {
        return (
            <ToolActivityChip
                calls={[
                    {
                        label: "Working…",
                        tool: toolName,
                        input: part.input,
                        pending: isInFlight(part),
                        failed: isFailed(part),
                    },
                ]}
                pending={isInFlight(part)}
            />
        );
    }

    if (descriptor.class === "read" && !descriptor.render) {
        return null;
    }

    if (descriptor.class === "capture") {
        return <WriteConfirmChip label={descriptor.label} />;
    }

    return <>{descriptor.render?.({ part: typedPart, toolName: toolName!, answer, stale, reply })}</>;
}

export function isInFlight(part: { state?: string } | undefined): boolean {
    return part?.state === "input-streaming" || part?.state === "input-available";
}

export function isFailed(part: { state?: string; output?: unknown } | undefined): boolean {
    const output = part?.output;
    return (
        part?.state === "output-error" ||
        (part?.state === "output-available" &&
            !!output &&
            typeof output === "object" &&
            "ok" in output &&
            output.ok === false)
    );
}

export function safeToolName(part: { type?: string }): string | undefined {
    if (typeof part?.type !== "string" || !part.type.startsWith("tool-")) return undefined;
    return part.type.slice("tool-".length);
}

export function isReadToolPart(part: { type?: string }): boolean {
    const name = safeToolName(part);
    return !!name && isToolName(name) && TOOL_CATALOG[name].kind === "read";
}

export type ActivityItem = { kind: "read"; call: ToolCall } | { kind: "write"; part: AssistantToolPart };

export type MessageSegment =
    | { kind: "text"; text: string }
    | { kind: "activity"; items: ActivityItem[]; pending: boolean }
    | { kind: "card"; part: AssistantToolPart }
    | { kind: "ask"; parts: AssistantToolPart[] };

// Cards with their own settled view (Undo, setting rows, estimate pills) stay out of the fold.
const OWN_SETTLED_VIEW = new Set<string>(["update_settings", "remember"]);

function hasEffortGuess(part: AssistantToolPart): boolean {
    const created = (part.output as { created?: { effortGuess?: unknown }[] } | undefined)?.created;
    return !!created?.some((c) => c.effortGuess);
}

function foldable(part: AssistantToolPart, name: string | undefined, stale: boolean): "settled" | "running" | null {
    if (!name || !isToolName(name) || TOOL_CATALOG[name].kind !== "write" || OWN_SETTLED_VIEW.has(name)) return null;
    if (hasEffortGuess(part)) return null;
    if (outcomeOf(part, stale)) return "settled";
    return isInFlight(part) && !part.approval ? "running" : null;
}

function appendText(segments: MessageSegment[], text: string): void {
    const last = segments.at(-1);
    if (last?.kind === "text") last.text += `\n\n${text}`;
    else segments.push({ kind: "text", text });
}

function isCardPart(part: AssistantToolPart, name: string | undefined): boolean {
    if (!isReadToolPart(part)) return true;
    return !!(name && getToolDescriptor(name)?.render && part.state === "output-available");
}

function pushActivity(segments: MessageSegment[], item: ActivityItem, pending: boolean): void {
    const last = segments.at(-1);
    if (last?.kind === "activity") {
        last.items.push(item);
        last.pending ||= pending;
    } else {
        segments.push({ kind: "activity", items: [item], pending });
    }
}

const hasWrite = (segment: MessageSegment | undefined) =>
    segment?.kind === "activity" && segment.items.some((item) => item.kind === "write");

function appendTool(segments: MessageSegment[], part: AssistantToolPart, stale: boolean): void {
    const name = safeToolName(part);
    const fold = foldable(part, name, stale);
    // A running write joins a fold already making changes; a first one shows its card while it streams.
    if (fold === "settled" || (fold === "running" && hasWrite(segments.at(-1)))) {
        pushActivity(segments, { kind: "write", part }, fold === "running");
        return;
    }
    if (isCardPart(part, name)) {
        segments.push({ kind: "card", part });
        return;
    }
    const label = (name && getToolDescriptor(name)?.label) || "Looked something up";
    const pending = isInFlight(part);
    pushActivity(
        segments,
        { kind: "read", call: { label, tool: name, input: part.input, pending, failed: isFailed(part) } },
        pending,
    );
}

type AskInput = { question?: string };
const askKey = (part: AssistantToolPart) =>
    ((part.input as AskInput | undefined)?.question ?? "").trim().toLowerCase().replace(/\s+/g, " ");

// A call the server refused never asked anything, and the same question twice is asked once.
function askParts(parts: UIMessage["parts"]): AssistantToolPart[] {
    const asks = parts.filter(
        (part): part is AssistantToolPart =>
            isAssistantToolPart(part) &&
            safeToolName(part) === "ask_user" &&
            part.state !== "output-error" &&
            !!askKey(part),
    );
    return asks.filter((part, i) => !asks.slice(i + 1).some((later) => askKey(later) === askKey(part)));
}

export function buildSegments(parts: UIMessage["parts"], stale = false): MessageSegment[] {
    const segments: MessageSegment[] = [];
    const asks = askParts(parts);
    let askPlaced = false;
    for (const part of parts) {
        if (part.type === "text") {
            if (part.text) appendText(segments, part.text);
        } else if (isAssistantToolPart(part) && safeToolName(part) === "ask_user") {
            if (!askPlaced && asks.length > 0) segments.push({ kind: "ask", parts: asks });
            askPlaced = true;
        } else if (isAssistantToolPart(part)) {
            appendTool(segments, part, stale);
        }
    }
    return segments;
}
