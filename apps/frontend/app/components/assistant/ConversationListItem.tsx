import { useState } from "react";
import { formatInZone } from "@cadence/domain/time";
import { formatShortDate, shortSpan } from "../../lib/utils/date-format";
import { getUserZone } from "../../lib/utils/user-zone";
import { EllipsisVertical, Pencil, Archive, ArchiveRestore, Trash2, Check, X, EyeOff, Brain } from "lucide-react";
import * as DropdownMenu from "../primitives/DropdownMenu";
import { Tip } from "../primitives";
import type { ConversationListItem } from "@cadence/contracts/ai";

function relativeTime(iso: string | null): string {
    if (!iso) return "";
    const then = new Date(iso).getTime();
    if (Number.isNaN(then)) return "";
    const diffMs = Date.now() - then;
    const min = Math.round(diffMs / 60_000);
    if (min < 1) return "Just now";
    if (min < 60) return `${shortSpan(min)} ago`;
    const hr = Math.round(min / 60);
    if (hr < 24) return `${shortSpan(hr * 60)} ago`;
    const day = Math.round(hr / 24);
    if (day === 1) return "Yesterday";
    if (day < 7) {
        return formatInZone(iso, getUserZone(), { weekday: "short" });
    }
    return formatShortDate(iso);
}

function ArchiveButton({
    archived,
    title,
    onArchive,
}: {
    archived: ConversationListItem["archived"];
    title: string;
    onArchive: (archived: boolean) => void;
}) {
    return (
        <Tip label={archived ? "Unarchive" : "Archive"} side="top">
            <button
                type="button"
                onClick={() => onArchive(!archived)}
                className="ml-1.5 flex h-7 w-7 min-w-7 pointer-coarse:hidden items-center justify-center rounded-lg text-twilight-text-muted opacity-0 transition-opacity hover:bg-twilight-surface-hover hover:text-twilight-text group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
                aria-label={`${archived ? "Unarchive" : "Archive"} “${title}”`}
            >
                {archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}
            </button>
        </Tip>
    );
}

function ConversationMenu({
    learn,
    archived,
    onRename,
    onArchive,
    onToggleLearn,
    onDelete,
}: {
    learn: ConversationListItem["learn"];
    archived: ConversationListItem["archived"];
    onRename: () => void;
    onArchive: (archived: boolean) => void;
    onToggleLearn?: (learn: boolean) => void;
    onDelete: () => void;
}) {
    return (
        <DropdownMenu.Root>
            <Tip label="Conversation options" side="top">
                <DropdownMenu.Trigger asChild>
                    <button
                        type="button"
                        className="ml-0.5 flex h-7 w-7 min-w-7 pointer-coarse:h-11 pointer-coarse:w-11 items-center justify-center rounded-lg text-twilight-text-muted opacity-0 transition-opacity hover:bg-twilight-surface-hover hover:text-twilight-text group-hover:opacity-100 focus-visible:opacity-100 touch-reveal cursor-pointer"
                        aria-label="Conversation options"
                    >
                        <EllipsisVertical size={16} />
                    </button>
                </DropdownMenu.Trigger>
            </Tip>
            <DropdownMenu.Content align="end" className="min-w-[160px]">
                <DropdownMenu.Item onSelect={onRename} className="text-[14px]">
                    <Pencil size={14} />
                    Rename
                </DropdownMenu.Item>
                <DropdownMenu.Item onSelect={() => onArchive(!archived)} className="text-[14px]">
                    {archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
                    {archived ? "Unarchive" : "Archive"}
                </DropdownMenu.Item>
                {onToggleLearn ? (
                    <DropdownMenu.Item onSelect={() => onToggleLearn(!learn)} className="text-[14px]">
                        {learn ? <EyeOff size={14} /> : <Brain size={14} />}
                        {learn ? "Don’t learn from this chat" : "Learn from this chat"}
                    </DropdownMenu.Item>
                ) : null}
                <DropdownMenu.Separator />
                <DropdownMenu.Item variant="danger" onSelect={() => onDelete()} className="text-[14px]">
                    <Trash2 size={14} />
                    Delete
                </DropdownMenu.Item>
            </DropdownMenu.Content>
        </DropdownMenu.Root>
    );
}

function focusOnMount(input: HTMLInputElement | null) {
    if (!input) return;
    const frame = requestAnimationFrame(() => input.focus());
    return () => cancelAnimationFrame(frame);
}

const isNewTitle = (next: string, current: string | null) => next !== "" && next !== current;

function RenameField({
    initial,
    onSave,
    onCancel,
}: {
    initial: string;
    onSave: (title: string) => void;
    onCancel: () => void;
}) {
    const [draft, setDraft] = useState(initial);
    return (
        <div className="flex items-center gap-2 rounded-xl border-l-2 border-accent-primary bg-accent-primary/8 px-3 py-2">
            <input
                ref={focusOnMount}
                data-escape-owner
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    if (e.key === "Enter") {
                        e.preventDefault();
                        onSave(draft.trim());
                    } else if (e.key === "Escape") {
                        e.preventDefault();
                        onCancel();
                    }
                }}
                className="min-w-0 flex-1 rounded-lg border border-accent-primary/40 bg-twilight-surface px-2 py-1 text-sm text-twilight-text"
                aria-label="Rename conversation"
            />
            <Tip label="Save name" side="top">
                <button
                    type="button"
                    onClick={() => onSave(draft.trim())}
                    className="flex h-7 w-7 min-w-7 items-center justify-center rounded-lg text-accent-primary hover:bg-twilight-surface-hover cursor-pointer"
                    aria-label="Save name"
                >
                    <Check size={14} />
                </button>
            </Tip>
            <Tip label="Cancel" side="top">
                <button
                    type="button"
                    onClick={onCancel}
                    className="flex h-7 w-7 min-w-7 items-center justify-center rounded-lg text-twilight-text-muted hover:bg-twilight-surface-hover cursor-pointer"
                    aria-label="Cancel rename"
                >
                    <X size={14} />
                </button>
            </Tip>
        </div>
    );
}

export function ConversationListItem({
    conversation,
    active,
    fallbackTitle,
    onSelect,
    onRename,
    onArchive,
    onDelete,
    onToggleLearn,
}: {
    conversation: ConversationListItem;
    active: boolean;
    fallbackTitle?: string;
    onSelect: () => void;
    onRename: (title: string) => void;
    onArchive: (archived: boolean) => void;
    onDelete: () => void;
    onToggleLearn?: (learn: boolean) => void;
}) {
    const [editing, setEditing] = useState(false);
    const named = conversation.title?.trim() || fallbackTitle || "";
    const title = named || "New conversation";

    if (editing) {
        return (
            <RenameField
                initial={named}
                onSave={(next) => {
                    if (isNewTitle(next, conversation.title)) onRename(next);
                    setEditing(false);
                }}
                onCancel={() => setEditing(false)}
            />
        );
    }

    return (
        <div
            className={`group flex items-center justify-between rounded-xl border-l-2 px-3 py-2.5 text-sm transition-colors ${
                active
                    ? "border-accent-primary bg-accent-primary/8 text-twilight-text"
                    : "border-transparent text-twilight-text-soft hover:bg-twilight-surface-hover"
            }`}
        >
            <button
                type="button"
                onClick={onSelect}
                className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                aria-current={active ? "true" : undefined}
            >
                <span className="text-truncate-safe min-w-0 flex-1 font-medium">{title}</span>
                {onToggleLearn && !conversation.learn ? (
                    <EyeOff
                        size={12}
                        aria-label="Memory doesn’t learn from this chat"
                        className="shrink-0 text-twilight-text-muted"
                    />
                ) : null}
                <span className="shrink-0 text-[11px] text-twilight-text-muted">
                    {relativeTime(conversation.lastMessageAt)}
                </span>
            </button>

            <ArchiveButton archived={conversation.archived} title={title} onArchive={onArchive} />

            <ConversationMenu
                learn={conversation.learn}
                archived={conversation.archived}
                onRename={() => setEditing(true)}
                onArchive={onArchive}
                onToggleLearn={onToggleLearn}
                onDelete={onDelete}
            />
        </div>
    );
}
