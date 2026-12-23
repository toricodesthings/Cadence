import { useEffect, useEffectEvent, useRef } from "react";
import { CalendarRange, Flag, Gauge, MoveRight, Sunrise, Target } from "lucide-react";
import { AssistantThread } from "../assistant/AssistantThread";
import { AssistantComposer } from "../assistant/AssistantComposer";
import { AssistantSigil } from "../assistant/AssistantSigil";
import { useAssistantStore } from "../../stores/assistant-store";
import { useAssistantChat } from "../../hooks/ai/use-assistant-chat";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import { useUtilityNavigation } from "../../hooks/ui/use-utility-navigation";
import { useDeviceValue } from "../../hooks/ui/use-device-flag";
import type { SlashCommand } from "../../lib/ai/slash-commands";

export const RESET_CHAT_KEY = "cadence-weekly-reset-chat";

const STARTERS = [
    { label: "Spread my week", icon: CalendarRange, text: "Spread this week's tasks into my free time" },
    { label: "What's due?", icon: Flag, text: "What's due this week?" },
    { label: "Lighten a day", icon: MoveRight, text: "My busiest day is too full, what can move?" },
    { label: "Plan tomorrow", icon: Sunrise, text: "Plan tomorrow for me" },
    { label: "Am I overbooked?", icon: Gauge, text: "Is any day this week overbooked?" },
    { label: "Find focus time", icon: Target, text: "Find me a 90-minute focus block this week" },
] as const;

export function ResetChat() {
    const [savedId, saveId] = useDeviceValue(RESET_CHAT_KEY);
    const { setSurface, setAssistantPanelOpen, setHistoryOpen, setMemoryOpen } = useAssistantStore();
    const { isCompact } = useShellMode();
    const { activeConversationId, assistantName, conversation, submitText, threadProps, composerProps } =
        useAssistantChat({ usageEnabled: true, open: true });
    const { openSettings } = useUtilityNavigation();

    useEffect(() => {
        setAssistantPanelOpen(false);
        setSurface("weekly_reset");
        return () => setSurface(null);
    }, [setAssistantPanelOpen, setSurface]);

    const started = useRef(false);
    const startInitialConversation = useEffectEvent(() => {
        if (started.current) return;
        started.current = true;
        if (savedId && savedId !== activeConversationId) conversation.handleSelectConversation(savedId);
        else if (!savedId) conversation.handleNewChat();
    });
    useEffect(() => {
        startInitialConversation();
    }, []);
    useEffect(() => {
        if (started.current && activeConversationId) saveId(activeConversationId);
    }, [activeConversationId, saveId]);

    const runSlashCommand = (command: SlashCommand) => {
        if (command.id === "clear") conversation.handleNewChat();
        else if (command.id === "settings") openSettings("assistant");
        else {
            if (command.id === "memory") setMemoryOpen(true);
            if (command.id === "history") setHistoryOpen(true);
            setAssistantPanelOpen(true);
        }
    };

    const greeting = (
        <div className="flex flex-col gap-4 px-1 py-2">
            <div className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-full bg-accent-primary/12 text-accent-primary">
                    <AssistantSigil size={26} />
                </span>
                <div className="min-w-0">
                    <p className="text-sm font-medium text-twilight-text-soft">{assistantName}</p>
                    <p className="text-[0.9375rem] text-twilight-text">Anything to shuffle before the week starts?</p>
                </div>
            </div>
            <div className="flex flex-wrap gap-2">
                {STARTERS.map(({ label, icon: Icon, text }) => (
                    <button
                        key={label}
                        type="button"
                        onClick={() => submitText(text)}
                        className="surface-control inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full px-4 text-sm font-medium text-twilight-text-soft hover:text-twilight-text"
                    >
                        <Icon size={15} aria-hidden="true" className="text-accent-primary" /> {label}
                    </button>
                ))}
            </div>
        </div>
    );

    return (
        <div
            className="surface-card flex h-[max(24rem,calc(100dvh-16rem))] flex-col overflow-hidden rounded-3xl"
            role="region"
            aria-label={`${assistantName}, Weekly Reset chat`}
        >
            <div className="sr-only" role="status" aria-live="polite">
                {conversation.isStreaming ? `${assistantName} is responding` : ""}
            </div>
            <AssistantThread {...threadProps} empty={greeting} />
            <AssistantComposer {...composerProps} isMobile={isCompact} onCommand={runSlashCommand} />
        </div>
    );
}
