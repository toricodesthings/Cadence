import { useCallback, useMemo, useRef, useState } from "react";
import { useStickToBottom } from "use-stick-to-bottom";
import { CHAT_IMAGE_LIMITS } from "@cadence/contracts/ai";
import { useAssistantStore } from "../../stores/assistant-store";
import { useAssistantConversation } from "./use-assistant-conversation";
import { useChatAttachments } from "./use-chat-attachments";
import { useAiUsage } from "./use-ai-usage";
import { useAuthState } from "../auth/use-auth-state";
import { useSettings } from "../core/use-settings";
import { useOnlineStatus } from "../core/use-online-status";
import { useShellMode } from "../ui/use-shell-mode";
import { useReducedMotionSetting } from "../ui/use-reduced-motion";
import { SETTINGS_DEFAULTS } from "../../types/settings";
import { describeImageAllowance, describeUsage } from "../../lib/ai/usage";

function initialOf(
    chosen: string | null | undefined,
    user: { name?: string | null; email?: string | null } | undefined,
) {
    return (chosen?.trim() || user?.name || user?.email || "U")[0]!.toUpperCase();
}

/** What each side of the thread is called and shown as. */
function useChatNames() {
    const { session } = useAuthState();
    const { data: settings } = useSettings();
    const assistantName = settings?.assistant?.assistantName?.trim() || SETTINGS_DEFAULTS.assistant.assistantName;
    const userInitial = initialOf(settings?.profile?.name, session?.user);
    return { assistantName, userImage: session?.user?.image, userInitial };
}

function useChatScroll() {
    const reducedMotion = useReducedMotionSetting();
    const stick = useStickToBottom({ initial: "instant", resize: reducedMotion ? "instant" : "smooth" });
    const { scrollToBottom: stickToBottom } = stick;
    const scrollToBottom = useCallback(
        () => void stickToBottom(reducedMotion ? "instant" : "smooth"),
        [stickToBottom, reducedMotion],
    );
    return { stick, scrollToBottom };
}

/** The chat shared by the side panel and Weekly Reset: who is talking, the draft, the scroll and the turns. */
export function useAssistantChat({ usageEnabled, open }: { usageEnabled: boolean; open?: boolean }) {
    const activeConversationId = useAssistantStore((s) => s.activeConversationId);
    const { isTouch } = useShellMode();
    const { assistantName, userImage, userInitial } = useChatNames();
    const online = useOnlineStatus();
    const usageQuery = useAiUsage(usageEnabled);
    const { data: usage } = usageQuery;
    const usageNotice = useMemo(() => describeUsage(usage, Date.now()), [usage]);
    const imageAllowance = useMemo(() => describeImageAllowance(usage, Date.now()), [usage]);
    const perMessage = usage?.images?.perMessage ?? CHAT_IMAGE_LIMITS.perMessage;
    const [input, setInput] = useState("");
    const [inputNotice, setInputNotice] = useState<string | null>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const { stick, scrollToBottom } = useChatScroll();
    const images = useChatAttachments({
        conversationId: activeConversationId,
        imageAllowance,
        perMessage,
        onNotice: setInputNotice,
    });
    const conversation = useAssistantConversation({
        online,
        onNotice: setInputNotice,
        clearAttachments: images.clearAttachments,
        onTurnSubmitted: scrollToBottom,
        open,
    });
    const submitText = (text: string) => {
        const sent = conversation.submitText(text, images.readyImages, images.uploading);
        if (sent) setInput("");
        return sent;
    };

    const threadProps = {
        conversation,
        assistantName,
        userImage,
        userInitial,
        isTouch,
        scrollRef: stick.scrollRef,
        contentRef: stick.contentRef,
        showJump: !stick.isAtBottom,
        scrollToBottom,
    };
    const composerProps = {
        assistantName,
        isTouch,
        isStreaming: conversation.isStreaming,
        online,
        input,
        onInputChange: setInput,
        inputNotice,
        setInputNotice,
        imageAllowance,
        perMessage,
        usageNotice,
        images,
        textareaRef,
        onSend: submitText,
        onStop: conversation.handleStop,
    };

    return {
        activeConversationId,
        assistantName,
        online,
        usageQuery,
        conversation,
        submitText,
        setInputNotice,
        textareaRef,
        threadProps,
        composerProps,
    };
}
