import React, { useEffect, useRef, useState } from "react";
import { Copy, Pencil, RotateCcw } from "lucide-react";
import { motion, useReducedMotionConfig } from "framer-motion";
import { toast } from "sonner";
import * as ContextMenu from "../primitives/ContextMenu";
import { Markdown } from "./Markdown";
import { MessageActions } from "./MessageActions";
import { AssistantSigil } from "./AssistantSigil";
import { ChatImages } from "./ChatImage";
import type { ChatFileRef } from "../../lib/ai/messages";
import { bubbleIn } from "../../lib/constants/motion";
import { useShellMode } from "../../hooks/ui/use-shell-mode";

export function ChatAvatar({ userImage, userInitial }: { userImage?: string | null; userInitial?: string } = {}) {
    if (userInitial !== undefined) {
        return (
            <div className="flex h-8 w-8 min-w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent-primary/15 ring-1 ring-wash/10">
                {userImage ? (
                    <img src={userImage} alt="" className="block h-full w-full object-cover" />
                ) : (
                    <span className="font-display text-[12px] font-semibold text-accent-primary">{userInitial}</span>
                )}
            </div>
        );
    }
    return (
        <div className="flex h-8 w-8 min-w-8 shrink-0 items-center justify-center rounded-full bg-accent-primary/12 text-accent-primary ring-1 ring-accent-primary/20 glow-accent">
            <AssistantSigil size={20} />
        </div>
    );
}

export function AssistantText({ text }: { text: string }) {
    return (
        <div className="w-fit max-w-full rounded-[20px] rounded-tl-md border border-wash/[0.06] bg-panel-raised/70 px-4 py-3 text-[14px] leading-relaxed text-twilight-text-soft shadow-[0_10px_30px_-18px_rgba(0,0,0,0.6)]">
            <Markdown>{text}</Markdown>
        </div>
    );
}

async function copyText(text: string) {
    try {
        await navigator.clipboard.writeText(text);
        toast.success("Copied to clipboard");
    } catch {
        toast.error("Couldn’t copy message");
    }
}

function useBubbleEdit(text: string, onSaveEdit: ((next: string) => void) | undefined) {
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState(text);
    const editRef = useRef<HTMLTextAreaElement>(null);

    useEffect(() => {
        if (!editing) return;
        setDraft(text);
        const el = editRef.current;
        if (el) {
            el.focus();
            el.setSelectionRange(el.value.length, el.value.length);
        }
    }, [editing, text]);

    useEffect(() => {
        const el = editRef.current;
        if (!el || !editing) return;
        el.style.height = "auto";
        el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
    }, [draft, editing]);

    const commitEdit = () => {
        const next = draft.trim();
        if (next && next !== text) onSaveEdit?.(next);
        setEditing(false);
    };

    return { editing, setEditing, draft, setDraft, editRef, commitEdit };
}

function BubbleEditor({
    editRef,
    draft,
    onDraft,
    onCancel,
    onCommit,
    isTouch,
}: {
    editRef: React.RefObject<HTMLTextAreaElement | null>;
    draft: string;
    onDraft: (draft: string) => void;
    onCancel: () => void;
    onCommit: () => void;
    isTouch: boolean;
}) {
    return (
        <div className="w-full rounded-[20px] border border-accent-primary/40 bg-panel-raised px-3.5 py-2.5 shadow-sm">
            <textarea
                ref={editRef}
                data-escape-owner
                value={draft}
                onChange={(e) => onDraft(e.target.value)}
                onKeyDown={(e) => {
                    if (e.key === "Escape") {
                        e.preventDefault();
                        onCancel();
                    } else if (e.key === "Enter" && !e.shiftKey && !isTouch) {
                        e.preventDefault();
                        onCommit();
                    }
                }}
                rows={1}
                className={`max-h-[200px] w-full resize-none bg-transparent leading-relaxed text-twilight-text ${isTouch ? "text-base" : "text-[14px]"}`}
                aria-label="Edit your message"
            />
            <div className="mt-2 flex items-center justify-end gap-2">
                <button
                    type="button"
                    onClick={onCancel}
                    className="min-h-8 rounded-full px-3 text-[12px] font-medium text-twilight-text-muted transition-colors hover:bg-twilight-surface-hover hover:text-twilight-text cursor-pointer"
                >
                    Cancel
                </button>
                <button
                    type="button"
                    onClick={onCommit}
                    className="min-h-8 rounded-full bg-accent-primary/20 px-3 text-[12px] font-semibold text-accent-primary transition-colors hover:bg-accent-primary/30 cursor-pointer"
                >
                    Save &amp; send
                </button>
            </div>
        </div>
    );
}

function BubbleBody({
    isUser,
    text,
    images,
    children,
}: {
    isUser: boolean;
    text: string;
    images: ChatFileRef[];
    children?: React.ReactNode;
}) {
    if (!isUser) return <div className="flex w-full min-w-0 flex-col items-start gap-2">{children}</div>;
    return (
        <div className="flex max-w-[85%] flex-col items-end gap-1.5">
            {images.length > 0 ? <ChatImages files={images} /> : null}
            {text ? (
                <div className="max-w-full whitespace-pre-wrap break-words rounded-[20px] rounded-br-md border border-accent-primary/20 bg-accent-primary/18 px-4 py-2.5 text-[14px] leading-relaxed text-twilight-text shadow-[0_10px_30px_-18px_color-mix(in_srgb,var(--accent-primary)_60%,transparent)]">
                    {text}
                </div>
            ) : null}
        </div>
    );
}

function BubbleMenu({
    isUser,
    isTouch,
    text,
    edit,
    regenerate,
    children,
}: {
    isUser: boolean;
    isTouch: boolean;
    text: string;
    edit: (() => void) | undefined;
    regenerate: (() => void) | undefined;
    children: React.ReactNode;
}) {
    return (
        <ContextMenu.Root
            onOpenChange={(open) => {
                if (open) navigator.vibrate?.(8);
            }}
        >
            <ContextMenu.Trigger
                disabled={!isTouch || !text}
                className={`flex w-full min-w-0 transition-transform duration-200 ${isUser ? "justify-end" : "justify-start"} ${
                    isTouch ? "select-none [-webkit-touch-callout:none] data-[state=open]:scale-[0.97]" : ""
                }`}
            >
                {children}
            </ContextMenu.Trigger>
            <ContextMenu.Content className="min-w-[13rem]">
                <ContextMenu.Item onSelect={() => void copyText(text)} className="gap-3">
                    <Copy size={16} aria-hidden /> Copy
                </ContextMenu.Item>
                {edit ? (
                    <ContextMenu.Item onSelect={edit} className="gap-3">
                        <Pencil size={16} aria-hidden /> Edit message
                    </ContextMenu.Item>
                ) : null}
                {regenerate ? (
                    <ContextMenu.Item onSelect={regenerate} className="gap-3">
                        <RotateCcw size={16} aria-hidden /> Regenerate
                    </ContextMenu.Item>
                ) : null}
            </ContextMenu.Content>
        </ContextMenu.Root>
    );
}

function BubbleFooter({
    showRow,
    isUser,
    text,
    latest,
    regenerate,
    edit,
    meta,
}: {
    showRow: unknown;
    isUser: boolean;
    text: string;
    latest: boolean;
    regenerate: (() => void) | undefined;
    edit: (() => void) | undefined;
    meta: React.ReactNode;
}) {
    if (!showRow) return meta ? <div className="flex justify-end">{meta}</div> : null;
    return (
        <div className={`flex min-h-7 items-center gap-2 ${isUser ? "flex-row-reverse" : ""}`}>
            {text ? (
                <MessageActions
                    isUser={isUser}
                    text={text}
                    pinned={latest && !isUser}
                    onRegenerate={regenerate}
                    onEdit={edit}
                />
            ) : null}
            {meta}
        </div>
    );
}

function hasActionRow({
    isTouch,
    latest,
    isUser,
    text,
    meta,
}: {
    isTouch: boolean;
    latest: boolean;
    isUser: boolean;
    text: string;
    meta: React.ReactNode;
}) {
    return (!isTouch || (latest && !isUser)) && (text.length > 0 || meta);
}

function AssistantGutter({ isUser, showAvatar }: { isUser: boolean; showAvatar: boolean }) {
    if (isUser) return null;
    return showAvatar ? <ChatAvatar /> : <div className="w-8 min-w-8 shrink-0" aria-hidden />;
}

function UserGutter({
    isUser,
    showAvatar,
    userImage,
    userInitial = "U",
    receipt,
}: {
    isUser: boolean;
    showAvatar: boolean;
    userImage?: string | null;
    userInitial?: string;
    receipt: React.ReactNode;
}) {
    if (!isUser) return null;
    return (
        <div className="flex w-8 min-w-8 shrink-0 flex-col items-center gap-1.5">
            {showAvatar ? <ChatAvatar userImage={userImage} userInitial={userInitial} /> : null}
            {receipt}
        </div>
    );
}

export function ChatMessage({
    isUser,
    text,
    children,
    showAvatar = true,
    latest = false,
    canRegenerate,
    canEdit,
    onRegenerate,
    onSaveEdit,
    meta,
    receipt,
    userImage,
    userInitial,
    images = [],
}: {
    isUser: boolean;
    text: string;
    children?: React.ReactNode;
    showAvatar?: boolean;
    latest?: boolean;
    canRegenerate?: boolean;
    canEdit?: boolean;
    onRegenerate?: () => void;
    onSaveEdit?: (next: string) => void;
    meta?: React.ReactNode;
    receipt?: React.ReactNode;
    userImage?: string | null;
    userInitial?: string;
    images?: ChatFileRef[];
}) {
    const reduceMotion = useReducedMotionConfig();
    const { isTouch } = useShellMode();
    const { editing, setEditing, draft, setDraft, editRef, commitEdit } = useBubbleEdit(text, onSaveEdit);

    const regenerate = canRegenerate ? onRegenerate : undefined;
    const edit = canEdit ? () => setEditing(true) : undefined;
    const showRow = !editing && hasActionRow({ isTouch, latest, isUser, text, meta });

    return (
        <motion.div
            {...bubbleIn(reduceMotion)}
            className={`group/msg flex gap-2.5 ${isUser ? "justify-end" : "justify-start"}`}
        >
            <AssistantGutter isUser={isUser} showAvatar={showAvatar} />

            <div className={`flex min-w-0 flex-col gap-1.5 ${isUser ? "flex-1 items-end" : "flex-1 items-start"}`}>
                {editing ? (
                    <BubbleEditor
                        editRef={editRef}
                        draft={draft}
                        onDraft={setDraft}
                        onCancel={() => setEditing(false)}
                        onCommit={commitEdit}
                        isTouch={isTouch}
                    />
                ) : (
                    <BubbleMenu isUser={isUser} isTouch={isTouch} text={text} edit={edit} regenerate={regenerate}>
                        <BubbleBody isUser={isUser} text={text} images={images}>
                            {children}
                        </BubbleBody>
                    </BubbleMenu>
                )}

                <BubbleFooter
                    showRow={showRow}
                    isUser={isUser}
                    text={text}
                    latest={latest}
                    regenerate={regenerate}
                    edit={edit}
                    meta={meta}
                />
            </div>

            <UserGutter
                isUser={isUser}
                showAvatar={showAvatar}
                userImage={userImage}
                userInitial={userInitial}
                receipt={receipt}
            />
        </motion.div>
    );
}
