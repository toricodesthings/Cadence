import { useMemo, type ReactNode, type Ref, memo, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "framer-motion";
import { ArrowDown, Sunrise, AlarmClock, Inbox } from "lucide-react";
import * as ScrollArea from "../primitives/ScrollArea";
import { AssistantMessagesSkeleton } from "../shared/DetailPanelSkeleton";
import { ChatMessage, ChatAvatar, AssistantText } from "./MessageBubble";
import { AssistantSigil } from "./AssistantSigil";
import { ReadReceipt } from "./ReadReceipt";
import { ChatErrorBubble } from "./ChatErrorBubble";
import { ToolActivityChip } from "./ToolActivityChip";
import { ToolPart, buildSegments } from "./tool-registry";
import { fileRefsOf, messageStatus, describeThread } from "../../lib/ai/messages";
import { EASE_OUT_EXPO } from "../../lib/constants/motion";
import type { AssistantConversation } from "../../hooks/ai/use-assistant-conversation";

function TypingDots({ name }: { name: string }) {
    return (
        <span className="flex items-center gap-1 py-0.5" aria-label={`${name} is typing`}>
            {[0, 1, 2].map((i) => (
                <span
                    key={i}
                    className="h-1.5 w-1.5 rounded-full bg-twilight-text-muted animate-bounce"
                    style={{ animationDelay: `${i * 0.15}s`, animationDuration: "1s" }}
                />
            ))}
        </span>
    );
}

const STARTERS = [
    { prompt: "Plan my morning", icon: Sunrise },
    { prompt: "What’s overdue?", icon: AlarmClock },
    { prompt: "Tidy my inbox", icon: Inbox },
];

const IMAGE_BLOCKED_CODES = new Set(["AI_IMAGE_LIMITED", "IMAGE_NOT_FOUND"]);

function imageErrorFix(code: string | null | undefined): "drop" | "share" | null {
    if (!code || code === "AI_RATE_LIMITED" || code === "AI_SPEND_CAPPED") return null;
    return IMAGE_BLOCKED_CODES.has(code) ? "drop" : "share";
}

function EmptyThread({ assistantName }: { assistantName: string }) {
    return (
        <div className="flex flex-col items-center px-6 text-center">
            <div className="relative mb-5">
                <span
                    aria-hidden
                    className="pointer-events-none absolute -inset-10 rounded-full opacity-35 blur-2xl"
                    style={{ background: "radial-gradient(circle, var(--accent-primary) 0%, transparent 65%)" }}
                />
                <div className="relative flex h-16 w-16 min-w-16 items-center justify-center rounded-full bg-accent-primary/12 text-accent-primary ring-1 ring-accent-primary/20 glow-accent">
                    <AssistantSigil size={44} />
                </div>
            </div>
            <p className="font-display text-xl font-semibold tracking-tight text-twilight-text">
                Say hey to {assistantName}
            </p>
            <p className="mt-2 max-w-[260px] text-balance text-[13px] leading-relaxed text-twilight-text-muted">
                Drop a messy thought or ask about your day.
            </p>
        </div>
    );
}

export function StarterPrompts({ submitText }: { submitText: (text: string) => void }) {
    return (
        <div className="flex shrink-0 flex-col items-start px-3">
            {STARTERS.map(({ prompt, icon: Icon }) => (
                <button
                    key={prompt}
                    type="button"
                    onClick={() => submitText(prompt)}
                    className="flex min-h-11 items-center gap-3 rounded-full px-3 text-left text-[14px] text-twilight-text-soft press transition-colors hover:text-twilight-text cursor-pointer"
                >
                    <Icon size={16} className="shrink-0 text-accent-primary" aria-hidden />
                    {prompt}
                </button>
            ))}
        </div>
    );
}

function RestoringThread({ reduceMotion }: { reduceMotion: boolean | null }) {
    return (
        <motion.div
            role="status"
            aria-label="Loading your last conversation"
            initial={reduceMotion ? false : { opacity: 0.6 }}
            animate={{ opacity: 1 }}
            transition={{ duration: reduceMotion ? 0 : 0.2, ease: EASE_OUT_EXPO }}
            className="flex flex-col gap-6 pt-2"
        >
            <AssistantMessagesSkeleton />
        </motion.div>
    );
}

type Segment = ReturnType<typeof buildSegments>[number];

function MessageSegment({
    seg,
    stale,
    reply,
    answerApproval,
}: {
    seg: Segment;
    stale: boolean;
    reply: AssistantConversation["replyToQuestion"] | undefined;
    answerApproval: AssistantConversation["answerApproval"] | undefined;
}) {
    if (seg.kind === "text") return <AssistantText text={seg.text} />;
    if (seg.kind === "reads") return <ToolActivityChip calls={seg.calls} pending={seg.pending} />;
    const approvalId = seg.part.approval?.id;
    return (
        <div className="w-full">
            <ToolPart
                part={seg.part}
                stale={stale}
                reply={reply}
                answer={
                    answerApproval && approvalId
                        ? (approved, reason) => answerApproval(approvalId, approved, reason)
                        : undefined
                }
            />
        </div>
    );
}

function threadPosition(
    message: AssistantConversation["messages"][number],
    index: number,
    { messages, isStreaming }: AssistantConversation,
    lastUserIndex: number,
    lastAssistantIndex: number,
) {
    const isUser = message.role === "user";
    const isLastAssistant = index === lastAssistantIndex;
    const isLatestUser = isUser && index === lastUserIndex;
    const live = isLastAssistant && !isStreaming;
    return {
        grouped: index > 0 && messages[index - 1].role === message.role,
        isLastAssistant,
        isLatestUser,
        latest: isLatestUser || isLastAssistant,
        failed: isUser && messageStatus(message) === "failed",
        live,
        answerable: live && index === messages.length - 1,
        canEdit: isUser && !isStreaming,
    };
}

function StreamError({
    error,
    conversation,
}: {
    error: NonNullable<AssistantConversation["streamError"]>;
    conversation: AssistantConversation;
}) {
    const { handleRetry, imageError, sendWithoutImages, shareImages } = conversation;
    const imageFix = imageErrorFix(imageError);
    return (
        <ChatErrorBubble
            error={error}
            onRetry={error.isRetryable ? handleRetry : undefined}
            onSendWithoutImages={imageFix === "drop" ? sendWithoutImages : undefined}
            onShareImages={imageFix === "share" ? shareImages : undefined}
        />
    );
}

function AwaitingReply({
    awaiting,
    reduceMotion,
    assistantName,
}: {
    awaiting: boolean;
    reduceMotion: boolean | null;
    assistantName: string;
}) {
    return (
        <AnimatePresence>
            {awaiting ? (
                <motion.div
                    initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                    animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                    className="flex items-start gap-2.5"
                >
                    <ChatAvatar />
                    <div className="rounded-[20px] rounded-tl-md border border-wash/[0.06] bg-panel-raised/70 px-4 py-3.5">
                        <TypingDots name={assistantName} />
                    </div>
                </motion.div>
            ) : null}
        </AnimatePresence>
    );
}

type ThreadActions = Pick<
    AssistantConversation,
    "handleRetry" | "handleEdit" | "regenerateLocal" | "answerApproval" | "replyToQuestion"
>;

// The conversation object is new on every stream chunk; these keep their identity so memo holds.
function useThreadActions(conversation: AssistantConversation): ThreadActions {
    const current = useRef(conversation);
    useLayoutEffect(() => {
        current.current = conversation;
    });
    const [actions] = useState<ThreadActions>(() => ({
        handleRetry: () => current.current.handleRetry(),
        handleEdit: (index, text) => current.current.handleEdit(index, text),
        regenerateLocal: (options) => current.current.regenerateLocal(options),
        answerApproval: (id, approved, reason) => current.current.answerApproval(id, approved, reason),
        replyToQuestion: (text) => current.current.replyToQuestion(text),
    }));
    return actions;
}

function sameShallow<T extends object>(prev: T, next: T) {
    return (Object.keys(next) as (keyof T)[]).every((key) => prev[key] === next[key]);
}

type ThreadPosition = ReturnType<typeof threadPosition>;

const ThreadMessage = memo(
    function ThreadMessage({
        message,
        index,
        actions,
        position,
        receiptState,
        userImage,
        userInitial,
    }: {
        message: AssistantConversation["messages"][number];
        index: number;
        actions: ThreadActions;
        position: ThreadPosition;
        receiptState: ReturnType<typeof describeThread>["receiptState"];
        userImage?: string | null;
        userInitial: string;
    }) {
        const { handleRetry, handleEdit, regenerateLocal, answerApproval, replyToQuestion } = actions;
        const { grouped, isLastAssistant, isLatestUser, latest, failed, live, answerable, canEdit } = position;
        const isUser = message.role === "user";
        const segments = buildSegments(message.parts ?? []);
        if (!isUser && segments.length === 0) return null;
        const text = segments.flatMap((seg) => (seg.kind === "text" ? [seg.text] : [])).join("\n\n");
        const meta = failed ? (
            <span className="text-[11px] text-twilight-text-muted">
                Didn’t send ·{" "}
                <button
                    type="button"
                    onClick={handleRetry}
                    className="text-accent-primary hover:underline cursor-pointer"
                >
                    Retry
                </button>
            </span>
        ) : null;
        const receipt = isLatestUser && !failed ? <ReadReceipt state={receiptState} /> : null;

        return (
            <div className={grouped ? "-mt-3" : ""}>
                <ChatMessage
                    isUser={isUser}
                    text={text}
                    showAvatar={!grouped}
                    latest={latest}
                    canRegenerate={live}
                    canEdit={canEdit}
                    onRegenerate={() => regenerateLocal({ messageId: message.id })}
                    onSaveEdit={(next) => handleEdit(index, next)}
                    meta={meta}
                    receipt={receipt}
                    userImage={userImage}
                    userInitial={userInitial}
                    images={isUser ? fileRefsOf(message) : undefined}
                >
                    {segments.map((seg, i) => (
                        <MessageSegment
                            key={seg.kind === "card" ? seg.part.toolCallId || i : i}
                            seg={seg}
                            stale={!isLastAssistant}
                            reply={live ? replyToQuestion : undefined}
                            answerApproval={answerable ? answerApproval : undefined}
                        />
                    ))}
                </ChatMessage>
            </div>
        );
    },
    (prev, next) => {
        const { position: before, ...rest } = prev;
        const { position, ...others } = next;
        return sameShallow(before, position) && sameShallow(rest, others);
    },
);

export function AssistantThread({
    conversation,
    assistantName,
    userImage,
    userInitial,
    isTouch,
    scrollRef,
    contentRef,
    showJump,
    scrollToBottom,
    empty,
}: {
    conversation: AssistantConversation;
    assistantName: string;
    userImage?: string | null;
    userInitial: string;
    isTouch: boolean;
    scrollRef: Ref<HTMLDivElement>;
    contentRef: Ref<HTMLDivElement>;
    showJump: boolean;
    scrollToBottom: () => void;
    empty?: ReactNode;
}) {
    const { messages, status, streamError } = conversation;
    const reduceMotion = useReducedMotionConfig();
    const actions = useThreadActions(conversation);
    const { lastUserIndex, lastAssistantIndex, awaitingReply, receiptState } = useMemo(
        () => describeThread(messages, status),
        [messages, status],
    );
    return (
        <div className="relative flex min-h-0 flex-1 flex-col">
            <ScrollArea.Pane
                className="flex-1 min-h-0"
                viewportRef={scrollRef}
                viewportClassName={isTouch ? "px-3 py-5" : "px-4 py-6"}
            >
                <div ref={contentRef} className="flex flex-col gap-5">
                    {conversation.restoring ? (
                        <RestoringThread reduceMotion={reduceMotion} />
                    ) : messages.length === 0 ? (
                        empty
                    ) : null}

                    <AnimatePresence initial={false}>
                        {messages.map((message, index) => (
                            <ThreadMessage
                                key={message.id}
                                message={message}
                                index={index}
                                actions={actions}
                                position={threadPosition(
                                    message,
                                    index,
                                    conversation,
                                    lastUserIndex,
                                    lastAssistantIndex,
                                )}
                                receiptState={receiptState}
                                userImage={userImage}
                                userInitial={userInitial}
                            />
                        ))}
                    </AnimatePresence>

                    {streamError ? <StreamError error={streamError} conversation={conversation} /> : null}

                    <AwaitingReply awaiting={awaitingReply} reduceMotion={reduceMotion} assistantName={assistantName} />
                </div>
            </ScrollArea.Pane>

            {!conversation.restoring && messages.length === 0 && !empty ? (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
                    <EmptyThread assistantName={assistantName} />
                </div>
            ) : null}

            <AnimatePresence>
                {showJump ? (
                    <motion.button
                        type="button"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 6 }}
                        transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                        onClick={() => scrollToBottom()}
                        aria-label="Jump to latest"
                        className="glass-surface absolute bottom-3 left-1/2 flex h-9 w-9 -translate-x-1/2 items-center justify-center rounded-full text-twilight-text-soft shadow-lg transition-colors hover:text-twilight-text cursor-pointer"
                    >
                        <ArrowDown size={16} aria-hidden />
                    </motion.button>
                ) : null}
            </AnimatePresence>
        </div>
    );
}
