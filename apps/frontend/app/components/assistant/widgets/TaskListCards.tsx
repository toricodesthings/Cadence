import { useState } from "react";
import {
    ArrowUpDown,
    CalendarClock,
    Check,
    CheckCircle2,
    Copy,
    Trash2,
    RotateCcw,
    type LucideIcon,
    UserCheck,
} from "lucide-react";
import {
    ApprovalCard,
    DeleteApprovalCard,
    TickRow,
    simpleCard,
    useUnticked,
    type ToolRenderContext,
} from "./ApprovalCard";
import { formatWhen, useTaskTitleLookup } from "./card-lookups";
import { useAssistantPersona } from "../../../hooks/ai/use-assistant-persona";
import { formatInZone } from "@cadence/domain/time";
import { toDay } from "../../../lib/utils/date-format";
import { getUserZone } from "../../../lib/utils/user-zone";
import type { TaskState } from "@cadence/contracts/task";

type TaskRowsProps = {
    rows: string[];
    off: ReadonlySet<number>;
    onToggle: (i: number) => (() => void) | undefined;
    countOnly?: boolean;
};

function TaskRows({ rows, off, onToggle, countOnly }: TaskRowsProps) {
    const [expanded, setExpanded] = useState(false);
    const visible = expanded ? rows : rows.slice(0, 4);
    if (countOnly) return <p className="text-xs text-twilight-text-soft">{rows.length} tasks</p>;
    return (
        <>
            <div className="rounded-lg bg-twilight-deep/40 px-2.5 py-1.5">
                {visible.map((title, i) => (
                    <TickRow key={i} on={!off.has(i)} onToggle={onToggle(i)} label={title}>
                        <span className="text-truncate-safe">{title}</span>
                    </TickRow>
                ))}
            </div>
            {rows.length > visible.length ? (
                <button
                    type="button"
                    onClick={() => setExpanded(true)}
                    className="text-[11px] text-twilight-text-muted transition-colors hover:text-twilight-text-soft cursor-pointer"
                >
                    + {rows.length - visible.length} more
                </button>
            ) : null}
        </>
    );
}

const STATE_COPY: Record<
    TaskState,
    {
        eyebrow: string;
        glyph: LucideIcon;
        primary: (n: number) => string;
        done: (n: number, waitingOn?: string) => string;
        tone?: "success";
    }
> = {
    COMPLETE: {
        eyebrow: "MARK DONE",
        glyph: CheckCircle2,
        primary: (n) => `Mark ${n} done`,
        done: (n) => `Marked ${n} done. Nice.`,
        tone: "success",
    },
    ARCHIVED: {
        eyebrow: "MOVE TO TRASH",
        glyph: Trash2,
        primary: () => "Move to Trash",
        done: (n) => `Moved ${n} to Trash.`,
    },
    ACTIVE: { eyebrow: "REOPEN", glyph: RotateCcw, primary: () => "Reopen", done: (n) => `Reopened ${n}.` },
    WAITING: {
        eyebrow: "ON HOLD",
        glyph: UserCheck,
        primary: () => "Put on hold",
        done: (n, on) => (on ? `On hold, waiting on ${on}.` : `Put ${n} on hold.`),
    },
};

const copyFor = (state: string | undefined) => STATE_COPY[(state ?? "COMPLETE") as TaskState] ?? STATE_COPY.COMPLETE;

function waitingLine(input: { state?: string; waitingOn?: string; checkInAt?: string | null }) {
    if (input.state !== "WAITING") return null;
    return (
        [
            input.waitingOn ? `Waiting on ${input.waitingOn}` : null,
            input.checkInAt ? `check in ${formatWhen(input.checkInAt)}` : null,
        ]
            .filter(Boolean)
            .join(" · ") || null
    );
}

const countsOnly = (terse: boolean, count: number) => terse && count > 3;

function WaitingNote({ line }: { line: string | null }) {
    return line ? <p className="text-xs text-twilight-text-soft">{line}</p> : null;
}

export function SetStateCard({ ctx }: { ctx: ToolRenderContext<"set_task_state"> }) {
    const persona = useAssistantPersona();
    const lookupTitle = useTaskTitleLookup();
    const { off, onToggle, removed } = useUnticked(ctx);
    const input = ctx.part?.input ?? {};
    const taskIds: string[] = input.taskIds ?? [];
    const copy = copyFor(input.state);
    const titles = taskIds.map(lookupTitle);
    const kept = titles.length - off.size;
    const waiting = waitingLine(input);
    const output = ctx.part?.output;
    const doneCount = output?.updated ?? titles.length;
    if (output?.sameTitle) return null;

    return (
        <ApprovalCard
            ctx={ctx}
            tone={copy.tone}
            eyebrow={copy.eyebrow}
            eyebrowGlyph={copy.glyph}
            ariaLabel={`${copy.eyebrow}: ${titles.join(", ")}`}
            primaryLabel={copy.primary(kept)}
            primaryGlyph={Check}
            declineLabel="Not yet"
            removed={removed(titles)}
            doneText={copy.done(doneCount, input.waitingOn)}
            declinedText="Left them as they were."
        >
            <WaitingNote line={waiting} />
            <TaskRows
                rows={titles}
                off={off}
                onToggle={onToggle}
                countOnly={countsOnly(persona.terse, titles.length)}
            />
        </ApprovalCard>
    );
}

function deletedText(titles: string[], deleted: number | undefined): string {
    return titles.length > 1 ? `Deleted ${deleted ?? titles.length}.` : `Deleted “${titles[0]}”.`;
}

export function DeleteTasksCard({ ctx }: { ctx: ToolRenderContext<"delete_tasks"> }) {
    const persona = useAssistantPersona();
    const { off, onToggle, removed } = useUnticked(ctx);
    const targets: { taskId: string; title: string }[] = ctx.part?.input?.tasks ?? [];
    const titles = targets.map((t) => t.title);
    const kept = titles.length - off.size;

    return (
        <DeleteApprovalCard
            ctx={ctx}
            eyebrow={titles.length > 1 ? `DELETE ${titles.length} TASKS` : "DELETE TASK"}
            ariaLabel={`Delete: ${titles.join(", ")}`}
            primaryLabel={titles.length > 1 ? `Delete ${kept}` : "Delete it"}
            removed={removed(titles)}
            doneText={deletedText(titles, ctx.part?.output?.deleted)}
        >
            <TaskRows rows={titles} off={off} onToggle={onToggle} />
            {persona.terse ? null : <p className="text-xs text-twilight-text-soft">These won’t come back.</p>}
        </DeleteApprovalCard>
    );
}

function dayLabel(iso?: string): string {
    if (!iso) return "later";
    if (Number.isNaN(Date.parse(iso))) return "later";
    return formatInZone(toDay(iso), getUserZone(), { weekday: "long" });
}

function moveLabel(kept: number, total: number, day: string): string {
    return kept === total ? `Move ${total > 1 ? "all " : ""}to ${day}` : `Move ${kept} to ${day}`;
}

export function RescheduleCard({ ctx }: { ctx: ToolRenderContext<"reschedule_tasks"> }) {
    const persona = useAssistantPersona();
    const lookupTitle = useTaskTitleLookup();
    const { off, onToggle, removed } = useUnticked(ctx);
    const input = ctx.part?.input ?? {};
    const titles = ((input.taskIds ?? []) as string[]).map(lookupTitle);
    const day = dayLabel(input.targetDate);
    const kept = titles.length - off.size;

    return (
        <ApprovalCard
            ctx={ctx}
            eyebrow={`RESCHEDULE ${titles.length} ${titles.length === 1 ? "ITEM" : "ITEMS"}`}
            eyebrowGlyph={CalendarClock}
            ariaLabel={`Move to ${day}: ${titles.join(", ")}`}
            primaryLabel={moveLabel(kept, titles.length, day)}
            primaryGlyph={Check}
            removed={removed(titles)}
            doneText={`Moved ${ctx.part?.output?.moved ?? titles.length} to ${day}.`}
            declinedText="Left them where they were."
        >
            {persona.terse ? null : (
                <p className="text-xs text-twilight-text-soft">Want me to push these to {day} so today’s lighter?</p>
            )}
            <TaskRows rows={titles.map((title) => `${title} → ${day}`)} off={off} onToggle={onToggle} />
        </ApprovalCard>
    );
}

function copiedText(rows: string[], created: number | undefined): string {
    return rows.length > 1 ? `Copied ${created ?? rows.length} tasks.` : `Copied as “${rows[0]}”.`;
}

export function DuplicateTasksCard({ ctx }: { ctx: ToolRenderContext<"duplicate_tasks"> }) {
    const lookupTitle = useTaskTitleLookup();
    const { off, onToggle, removed } = useUnticked(ctx);
    const sources: { taskId: string; title?: string; targetDate?: string }[] = ctx.part?.input?.tasks ?? [];
    const rows = sources.map((source) => {
        const title = source.title ?? `${lookupTitle(source.taskId)} (copy)`;
        return source.targetDate ? `${title} → ${dayLabel(source.targetDate)}` : title;
    });
    const kept = rows.length - off.size;
    return (
        <ApprovalCard
            ctx={ctx}
            eyebrow={rows.length > 1 ? `COPY ${rows.length} TASKS` : "COPY TASK"}
            eyebrowGlyph={Copy}
            ariaLabel={`Copy: ${rows.join(", ")}`}
            primaryLabel={rows.length > 1 ? `Copy ${kept}` : "Copy it"}
            primaryGlyph={Check}
            removed={removed(rows)}
            doneText={copiedText(rows, ctx.part?.output?.created?.length)}
        >
            <TaskRows rows={rows} off={off} onToggle={onToggle} />
        </ApprovalCard>
    );
}

export const ReorderTasksCard = simpleCard<"reorder_tasks">((ctx) => {
    const lookupTitle = useTaskTitleLookup();
    const input = ctx.part?.input ?? {};
    const titles = ((input.taskIds ?? []) as string[]).map(lookupTitle);
    const where =
        input.to === "top"
            ? "To the top of the list"
            : input.to === "bottom"
              ? "To the bottom of the list"
              : input.beforeTaskId
                ? `Before “${lookupTitle(input.beforeTaskId)}”`
                : input.afterTaskId
                  ? `After “${lookupTitle(input.afterTaskId)}”`
                  : "New order";
    return {
        eyebrow: "REORDER",
        glyph: ArrowUpDown,
        aria: `${where}: ${titles.join(", ")}`,
        primary: "Move",
        done: `Moved ${titles.length === 1 ? `“${titles[0]}”` : `${titles.length} tasks`}.`,
        declined: "Left the order as it was.",
        children: (
            <>
                <p className="text-xs text-twilight-text-soft">{where}</p>
                <div className="rounded-lg bg-twilight-deep/40 px-2.5 py-1.5 text-[11px] text-twilight-text-soft">
                    {titles.map((title, i) => (
                        <p key={i} className="text-truncate-safe py-0.5">
                            {i + 1}. {title}
                        </p>
                    ))}
                </div>
            </>
        ),
    };
});
