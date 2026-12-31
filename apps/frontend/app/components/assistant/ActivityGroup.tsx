import { useState } from "react";
import { Check, ChevronRight, LoaderCircle, X } from "lucide-react";
import { useReducedMotionConfig } from "framer-motion";
import { Reveal } from "../shared/Reveal";
import { ChipStatus, ToolActivityChip } from "./ToolActivityChip";
import { ToolPart, type ActivityItem } from "./tool-registry";
import { outcomeOf } from "./widgets/ApprovalCard";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function headOf(pending: boolean, done: number, lookups: number): string | null {
    if (pending) return "Making changes…";
    if (done) return `Made ${plural(done, "change")}`;
    return lookups ? `Looked ${lookups === 1 ? "something" : "a few things"} up` : null;
}

function summaryOf(items: ActivityItem[], pending: boolean, stale: boolean): { text: string; failed: boolean } {
    const writes = items.flatMap((item) => (item.kind === "write" ? [outcomeOf(item.part, stale)] : []));
    const done = writes.filter((outcome) => outcome === "done").length;
    const missed = writes.filter((outcome) => outcome && outcome !== "done");
    const head = headOf(pending, done, items.length - writes.length);
    if (head)
        return {
            text: missed.length ? `${head} · ${missed.length} didn’t go through` : head,
            failed: missed.length > 0,
        };
    if (missed.every((outcome) => outcome === "unanswered")) return { text: "Not answered", failed: false };
    return { text: `${plural(missed.length, "change")} didn’t go through`, failed: true };
}

function ActivityRow({ item, stale }: { item: ActivityItem; stale: boolean }) {
    if (item.kind === "write" && outcomeOf(item.part, stale)) return <ToolPart part={item.part} stale={stale} />;
    const pending = item.kind === "write" || item.call.pending;
    const failed = item.kind === "read" && item.call.failed;
    const Icon = pending ? LoaderCircle : failed ? X : Check;
    return (
        <div className="flex items-start gap-2 py-1 text-[13px] leading-snug text-twilight-text-muted">
            <Icon
                size={14}
                aria-hidden="true"
                className={`mt-0.5 shrink-0 ${pending ? "animate-spin text-accent-primary" : failed ? "text-feedback-error" : "text-feedback-success"}`}
            />
            <span>{item.kind === "read" ? item.call.label : "Working on it…"}</span>
        </div>
    );
}

// Many tool calls in a row read as one line, opened on demand, like other chat apps.
export function ActivityGroup({ items, pending, stale }: { items: ActivityItem[]; pending: boolean; stale: boolean }) {
    const reduceMotion = useReducedMotionConfig();
    const [open, setOpen] = useState(false);
    const writes = items.filter((item) => item.kind === "write");
    if (writes.length === 0) {
        return (
            <ToolActivityChip
                calls={items.flatMap((item) => (item.kind === "read" ? [item.call] : []))}
                pending={pending}
            />
        );
    }
    if (items.length === 1 && writes[0]?.kind === "write") return <ToolPart part={writes[0].part} stale={stale} />;
    const { text, failed } = summaryOf(items, pending, stale);
    return (
        <div className="flex w-full flex-col items-start">
            <button
                type="button"
                onClick={() => setOpen((o) => !o)}
                aria-expanded={open}
                className="hit-area inline-flex cursor-pointer items-center gap-1.5 py-0.5 text-[13px] text-twilight-text-muted transition-colors hover:text-twilight-text"
            >
                <ChipStatus pending={pending} failed={failed} still={reduceMotion} />
                <span role="status" aria-live="polite">
                    {text}
                </span>
                <ChevronRight
                    size={14}
                    aria-hidden="true"
                    className={`opacity-60 transition-transform ${open ? "rotate-90" : ""}`}
                />
            </button>
            <Reveal open={open} className="w-full">
                <div className="mt-1 ml-1.5 border-l border-twilight-border pl-3">
                    {items.map((item, i) => (
                        <ActivityRow
                            key={item.kind === "write" ? item.part.toolCallId || i : i}
                            item={item}
                            stale={stale}
                        />
                    ))}
                </div>
            </Reveal>
        </div>
    );
}
