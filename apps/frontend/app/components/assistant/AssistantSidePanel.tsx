import { useLatest } from "../../hooks/core/use-latest";
import { useOnChange } from "../../hooks/core/use-on-change";
import { useShallow } from "zustand/react/shallow";
import { useEffect, useState, type ComponentProps, type RefObject } from "react";
import { AnimatePresence } from "framer-motion";
import { ResizableSidePanel } from "../shared/ResizableSidePanel";
import { AssistantHeader, type AssistantChrome } from "./AssistantHeader";
import { AssistantThread } from "./AssistantThread";
import { AssistantComposer } from "./AssistantComposer";
import { ConversationList, ConversationDrawer } from "./ConversationList";
import { UsageOverlay } from "./UsageOverlay";
import { MemoryOverlay } from "./MemoryOverlay";
import { MemoryCard } from "./MemoryCard";
import { StarterPrompts } from "./AssistantThread";
import { useAssistantStore, useAssistantDrawerStore } from "../../stores/assistant-store";
import { useDrawerSwipeOpen } from "../../hooks/ui/use-drawer-swipe-open";
import { useAssistantChat } from "../../hooks/ai/use-assistant-chat";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import { useStepOutOfAssistant } from "../../hooks/ai/use-step-out-of-assistant";
import { useUtilityNavigation } from "../../hooks/ui/use-utility-navigation";
import { describeAssistantLink } from "../../lib/ai/usage";
import type { SlashCommand } from "../../lib/ai/slash-commands";

function PanelOverlays({
    historyOpen,
    usageOpen,
    memoryOpen,
    activeConversationId,
    onCloseHistory,
    onNewChat,
    onSelect,
    onCloseUsage,
    onOpenSettings,
    onCloseMemory,
    onAsk,
}: {
    historyOpen: boolean;
    usageOpen: boolean;
    memoryOpen: boolean;
    activeConversationId: ComponentProps<typeof ConversationList>["activeConversationId"];
    onCloseHistory: () => void;
    onNewChat: ComponentProps<typeof ConversationList>["onNewChat"];
    onSelect: ComponentProps<typeof ConversationList>["onSelect"];
    onCloseUsage: () => void;
    onOpenSettings: () => void;
    onCloseMemory: () => void;
    onAsk: (text: string) => void;
}) {
    return (
        <>
            <AnimatePresence>
                {historyOpen ? (
                    <ConversationList
                        activeConversationId={activeConversationId}
                        onClose={onCloseHistory}
                        onNewChat={onNewChat}
                        onSelect={onSelect}
                    />
                ) : null}
            </AnimatePresence>
            <AnimatePresence>
                {usageOpen ? <UsageOverlay onClose={onCloseUsage} onOpenSettings={onOpenSettings} /> : null}
            </AnimatePresence>
            <AnimatePresence>
                {memoryOpen ? <MemoryOverlay onClose={onCloseMemory} onAsk={onAsk} /> : null}
            </AnimatePresence>
        </>
    );
}

// The phone page swipes its conversation drawer open from the left edge; leaving the page closes it.
type EscapeState = {
    isMobile: boolean;
    assistantPanelOpen: boolean;
    toggleAssistantPanel: () => void;
    historyOpen: boolean;
    setHistoryOpen: (open: boolean) => void;
    usageOpen: boolean;
    setUsageOpen: (open: boolean) => void;
    memoryOpen: boolean;
    setMemoryOpen: (open: boolean) => void;
    textareaRef: RefObject<HTMLTextAreaElement | null>;
};

// Escape closes the topmost overlay first, then the panel.
function useAssistantEscape(state: EscapeState) {
    const latest = useLatest(state);
    const { isMobile, memoryOpen, usageOpen, historyOpen } = state;
    const overlayOpen = memoryOpen || usageOpen || historyOpen;
    useEffect(() => {
        // On the touch sheet, the dialog around the panel closes it; an open overlay goes first.
        if (isMobile && !overlayOpen) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return;
            const s = latest.current;
            if (s.memoryOpen) s.setMemoryOpen(false);
            else if (s.usageOpen) s.setUsageOpen(false);
            else if (s.historyOpen) s.setHistoryOpen(false);
            else if (s.assistantPanelOpen && !s.isMobile) s.toggleAssistantPanel();
            if (s.memoryOpen || s.usageOpen) s.textareaRef.current?.focus();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [isMobile, overlayOpen, latest]);
    return overlayOpen;
}

function useAssistantChrome(isMobile: boolean, fullscreen: boolean) {
    const { isTouch, isCompact } = useShellMode();
    const phone = isMobile && isCompact && isTouch;
    const chrome: AssistantChrome = phone ? (fullscreen ? "page" : "sheet") : "panel";
    const [panelElement, setPanelElement] = useState<HTMLDivElement | null>(null);
    useDrawerSwipeOpen(chrome === "page", useAssistantDrawerStore, panelElement);
    useEffect(() => {
        if (chrome !== "page") return;
        return () => useAssistantDrawerStore.getState().setOpen(false);
    }, [chrome]);
    return { chrome, setPanelElement };
}

function titleFor({ restoring, messages, threadTitle }: ReturnType<typeof useAssistantChat>["conversation"]) {
    return restoring || messages.length > 0 ? (threadTitle ?? "New chat") : null;
}

export function AssistantSidePanel({
    width,
    onWidthChange,
    isMobile = false,
}: {
    width: number;
    onWidthChange?: (width: number) => void;
    isMobile?: boolean;
}) {
    const {
        toggleAssistantPanel,
        assistantPanelOpen,
        historyOpen,
        setHistoryOpen,
        memoryOpen,
        setMemoryOpen,
        assistantFullscreen,
        setAssistantFullscreen,
    } = useAssistantStore(
        useShallow((state) => ({
            toggleAssistantPanel: state.toggleAssistantPanel,
            assistantPanelOpen: state.assistantPanelOpen,
            historyOpen: state.historyOpen,
            setHistoryOpen: state.setHistoryOpen,
            memoryOpen: state.memoryOpen,
            setMemoryOpen: state.setMemoryOpen,
            assistantFullscreen: state.assistantFullscreen,
            setAssistantFullscreen: state.setAssistantFullscreen,
        })),
    );
    const { chrome, setPanelElement } = useAssistantChrome(isMobile, assistantFullscreen);
    const {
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
    } = useAssistantChat({ usageEnabled: assistantPanelOpen });
    const link = describeAssistantLink(online, usageQuery);
    const [usageOpen, setUsageOpen] = useState(false);
    const { isStreaming, handleNewChat, handleSelectConversation } = conversation;
    const headerTitle = titleFor(conversation);
    const stepOutOfAssistant = useStepOutOfAssistant();
    const { openSettings } = useUtilityNavigation();
    const openAssistantSettings = () => {
        stepOutOfAssistant();
        openSettings("assistant");
    };

    const closeUsage = () => {
        setUsageOpen(false);
        textareaRef.current?.focus();
    };

    const openHistory = () => {
        setUsageOpen(false);
        if (chrome === "page") useAssistantDrawerStore.getState().setOpen(true);
        else setHistoryOpen(true);
    };

    const runSlashCommand = (command: SlashCommand) => {
        if (command.id === "usage") {
            setHistoryOpen(false);
            setUsageOpen(true);
        } else if (command.id === "memory") {
            setHistoryOpen(false);
            setUsageOpen(false);
            setMemoryOpen(true);
        } else if (command.id === "clear") {
            setUsageOpen(false);
            handleNewChat();
        } else if (command.id === "history") {
            openHistory();
        } else {
            openAssistantSettings();
        }
    };
    useOnChange(online, () => {
        if (online) setInputNotice((n) => (n?.startsWith("You’re offline") ? null : n));
    });

    useEffect(() => {
        const opener = document.activeElement as HTMLElement | null;
        let t: number | undefined;
        if (!isMobile) {
            t = window.setTimeout(() => textareaRef.current?.focus(), 140);
        }
        return () => {
            if (t) clearTimeout(t);
            opener?.focus?.();
        };
    }, [isMobile, textareaRef]);

    const overlayOpen = useAssistantEscape({
        isMobile,
        assistantPanelOpen,
        toggleAssistantPanel,
        historyOpen,
        setHistoryOpen,
        usageOpen,
        setUsageOpen,
        memoryOpen,
        setMemoryOpen,
        textareaRef,
    });

    const panelContent = (
        <div
            ref={setPanelElement}
            data-assistant-panel
            data-escape-owner={overlayOpen ? "" : undefined}
            className={`surface-shell flex h-full flex-col ${isMobile ? "" : "photo-shell-surface"}`}
            role="dialog"
            aria-label={`${assistantName} assistant conversation`}
        >
            <AssistantHeader
                assistantName={assistantName}
                threadTitle={headerTitle}
                link={link}
                chrome={chrome}
                onNewChat={handleNewChat}
                onClose={toggleAssistantPanel}
                onHistory={openHistory}
                onOpenPage={() => setAssistantFullscreen(true)}
            />
            <div className="sr-only" role="status" aria-live="polite">
                {isStreaming ? `${assistantName} is responding` : ""}
            </div>
            <MemoryCard />
            <AssistantThread {...threadProps} />
            {!conversation.restoring && conversation.messages.length === 0 ? (
                <StarterPrompts submitText={submitText} />
            ) : null}
            <AssistantComposer {...composerProps} isMobile={isMobile} onCommand={runSlashCommand} />
            <PanelOverlays
                historyOpen={historyOpen}
                usageOpen={usageOpen}
                memoryOpen={memoryOpen}
                activeConversationId={activeConversationId}
                onCloseHistory={() => setHistoryOpen(false)}
                onNewChat={handleNewChat}
                onSelect={handleSelectConversation}
                onCloseUsage={closeUsage}
                onOpenSettings={openAssistantSettings}
                onCloseMemory={() => {
                    setMemoryOpen(false);
                    textareaRef.current?.focus();
                }}
                onAsk={(text) => {
                    setMemoryOpen(false);
                    submitText(text);
                }}
            />
            {chrome === "page" ? (
                <ConversationDrawer
                    activeConversationId={activeConversationId}
                    onNewChat={handleNewChat}
                    onSelect={handleSelectConversation}
                />
            ) : null}
        </div>
    );

    if (isMobile) {
        return panelContent;
    }

    return (
        <ResizableSidePanel
            ariaLabel="Resize Assistant Panel"
            width={width}
            onWidthChange={onWidthChange}
            defaultWidth={360}
            minWidth={300}
            maxWidth={520}
        >
            {panelContent}
        </ResizableSidePanel>
    );
}
