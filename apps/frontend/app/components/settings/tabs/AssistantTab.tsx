import { radioProps } from "../../../lib/utils/radio-keys";
import { SettingsPage } from "../SettingsPage";
import {
    Brain,
    ClipboardList,
    Goal,
    Feather,
    Heart,
    Check,
    ShieldCheck,
    type LucideIcon,
    Sparkles,
} from "lucide-react";
import { CUSTOM_INSTRUCTIONS_MAX } from "@cadence/contracts/settings";
import { SettingsSection, SettingsRow } from "../layout/SettingsLayout";
import { Button, Input, Switch } from "../../primitives";
import { useSettings, useUpdateSettings } from "../../../hooks/core/use-settings";
import { SETTINGS_DEFAULTS, type UserSettings } from "../../../types/settings";
import { cn } from "../../../lib/utils";
import { useAiUsage } from "../../../hooks/ai/use-ai-usage";
import { UsageMeters } from "../../assistant/UsageMeters";
import { ClearArchiveButton } from "../../assistant/ClearArchiveButton";
import { useMemoryPage, useSetMemoryMode } from "../../../hooks/ai/use-memory";
import { useAssistantStore } from "../../../stores/assistant-store";
import { useUtilityNavigation } from "../../../hooks/ui/use-utility-navigation";

type Persona = UserSettings["assistant"]["persona"];

type PersonaOption = {
    value: Persona;
    label: string;
    description: string;
    icon: LucideIcon;
};

const personaOptions: ReadonlyArray<PersonaOption> = [
    { value: "secretary", label: "Secretary", description: "Friendly and to the point", icon: ClipboardList },
    { value: "coach", label: "Coach", description: "Keeps you moving", icon: Goal },
    { value: "minimalist", label: "Minimalist", description: "The fewest words", icon: Feather },
    { value: "companion", label: "Companion", description: "Gentle when things feel heavy", icon: Heart },
];

type BehaviorSwitch = { key: "adaptiveTone" | "proactiveSuggestions" | "emoji"; title: string; description: string };

const BEHAVIOR_SWITCHES: ReadonlyArray<BehaviorSwitch> = [
    {
        key: "adaptiveTone",
        title: "Adaptive tone",
        description: "Let the assistant soften or tighten its tone based on workload and burnout signals.",
    },
    {
        key: "proactiveSuggestions",
        title: "Proactive suggestions",
        description: "Allow the assistant to suggest useful next steps without waiting for an explicit request.",
    },
    {
        key: "emoji",
        title: "Emoji",
        description:
            "Let the assistant mirror emoji when you use them. It never leads with them. Interface icons are unaffected.",
    },
];

export function AssistantTab() {
    const { data: settings } = useSettings();
    const updateSettings = useUpdateSettings();
    const assistant = settings?.assistant ?? SETTINGS_DEFAULTS.assistant;
    const customInstructions = assistant.customInstructions ?? "";
    const assistantName = assistant.assistantName?.trim() || SETTINGS_DEFAULTS.assistant.assistantName;
    const { data: usage, isLoading: usageLoading } = useAiUsage(true);

    const updateAssistant = (patch: Partial<UserSettings["assistant"]>) => {
        updateSettings.mutate({ assistant: patch });
    };

    const selectPersona = (value: Persona) => updateAssistant({ persona: value });

    return (
        <SettingsPage>
            <div>
                <h2 className="mb-2 flex items-center gap-2 text-2xl font-bold text-twilight-text [.mobile-settings-content_&]:hidden">
                    <Sparkles className="h-6 w-6 text-accent-primary" aria-hidden="true" />
                    Cadence Assistant
                </h2>
                <p className="max-w-3xl text-sm leading-relaxed text-twilight-text-soft">
                    Tune how {assistantName} talks, how much initiative {assistantName} takes, and what personal
                    guidance should stay in mind while helping you plan.
                </p>
            </div>

            <SettingsSection title="Identity">
                <SettingsRow
                    title="Assistant name"
                    description="The name the assistant uses for itself in conversations."
                >
                    <Input
                        value={assistant.assistantName ?? SETTINGS_DEFAULTS.assistant.assistantName}
                        maxLength={40}
                        onChange={(event) => updateAssistant({ assistantName: event.target.value })}
                        placeholder="Emilie"
                    />
                </SettingsRow>

                <SettingsRow
                    title="Your nickname"
                    description="Optional name the assistant can use when addressing you."
                >
                    <Input
                        value={assistant.nickname ?? ""}
                        maxLength={40}
                        onChange={(event) =>
                            updateAssistant({ nickname: event.target.value.trim() ? event.target.value : null })
                        }
                        placeholder="Not set"
                    />
                </SettingsRow>
            </SettingsSection>

            <SettingsSection title="Personality">
                <fieldset className="flex flex-col gap-3">
                    <legend className="sr-only">Assistant persona</legend>
                    <p className="text-sm leading-relaxed text-twilight-text-soft">
                        Pick a voice. It sets how {assistantName} speaks and how much it says — adaptive tone gently
                        softens it when your workload spikes.
                    </p>
                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                        {personaOptions.map((option) => (
                            <PersonaCard
                                key={option.value}
                                option={option}
                                active={assistant.persona === option.value}
                                onSelect={selectPersona}
                            />
                        ))}
                    </div>
                </fieldset>
            </SettingsSection>

            <SettingsSection title="Behavior">
                {BEHAVIOR_SWITCHES.map(({ key, title, description }) => (
                    <SettingsRow inline key={key} title={title} description={description}>
                        <Switch
                            aria-label={title}
                            checked={assistant[key]}
                            onCheckedChange={(value) => updateAssistant({ [key]: value })}
                        />
                    </SettingsRow>
                ))}
            </SettingsSection>

            <MemorySection />

            <GuidanceSection
                assistantName={assistantName}
                value={customInstructions}
                onChange={(customInstructions) => updateAssistant({ customInstructions })}
            />

            <SettingsSection title="Conversations">
                <SettingsRow
                    inline
                    title="Continue last conversation"
                    description="When you first open the assistant after starting Cadence, pick up where you left off. Off starts a new chat; past ones stay in history."
                >
                    <Switch
                        aria-label="Continue last conversation"
                        checked={assistant.resumeLastChat}
                        onCheckedChange={(value) => updateAssistant({ resumeLastChat: value })}
                    />
                </SettingsRow>

                <SettingsRow
                    title="Archived conversations"
                    description="Archive a conversation from its row in the assistant's history. Clearing the archive deletes every archived conversation for good, with its messages and photos."
                >
                    <ClearArchiveButton className="w-full sm:w-auto" />
                </SettingsRow>
            </SettingsSection>

            <SettingsSection title="Usage">
                <UsageMeters usage={usage} isLoading={usageLoading} />
                <p className="text-xs text-twilight-text-soft">
                    Photos are kept 30 days after you last send them. Type /usage in the assistant to check anytime.
                </p>
            </SettingsSection>
        </SettingsPage>
    );
}

type PersonaCardProps = {
    option: PersonaOption;
    active: boolean;
    onSelect: (persona: Persona) => void;
};

const MEMORY_MODES = ["off", "basic", "full"] as const;

function PersonaCard({ option, active, onSelect }: PersonaCardProps) {
    const Icon = option.icon;
    return (
        <button
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(option.value)}
            className={cn(
                "relative flex min-h-[7.5rem] cursor-pointer flex-col justify-between rounded-[1.4rem] border p-4 text-left press",
                active
                    ? "border-accent-primary/40 bg-accent-primary/12 text-twilight-text shadow-[0_0_0_1px_var(--color-accent-primary-soft)]"
                    : "border-twilight-border bg-twilight-surface/40 text-twilight-text-soft hover:border-twilight-border-interactive hover:bg-twilight-surface-hover/60 hover:text-twilight-text",
            )}
        >
            {active ? (
                <span
                    aria-hidden="true"
                    className="absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full bg-accent-primary text-[var(--accent-on-primary)]"
                >
                    <Check className="h-3 w-3" strokeWidth={3} />
                </span>
            ) : null}
            <span
                className={cn(
                    "flex h-9 w-9 items-center justify-center rounded-full border transition-colors",
                    active
                        ? "border-accent-primary/30 bg-accent-primary/15 text-accent-primary"
                        : "border-twilight-border bg-twilight-elevated text-twilight-text-soft",
                )}
            >
                <Icon aria-hidden="true" className="h-4 w-4" />
            </span>
            <span>
                <span className="block text-sm font-semibold">{option.label}</span>
                <span className="mt-1 block text-xs leading-relaxed text-twilight-text-muted">
                    {option.description}
                </span>
            </span>
        </button>
    );
}

function MemorySection() {
    const { data: memory } = useMemoryPage();
    const setMemoryMode = useSetMemoryMode();
    const saveMode = (mode: (typeof MEMORY_MODES)[number]) => {
        if (!setMemoryMode.isPending) setMemoryMode.mutate(mode);
    };
    const setMemoryOpen = useAssistantStore((s) => s.setMemoryOpen);
    const { close: closeSettings } = useUtilityNavigation();
    if (!memory) return null;
    return (
        <SettingsSection title="Memory">
            <SettingsRow
                title="How much to remember"
                description="Basic remembers what you tell the assistant. Full is everything that helps: I’ll also learn from how you actually work: what you finish, what you move, how long things take, when you like to do things, which suggestions you use, your task notes, and our past chats."
            >
                <div
                    role="radiogroup"
                    aria-label="How much to remember"
                    className="flex gap-1 rounded-full border border-twilight-border bg-twilight-surface/40 p-1"
                >
                    {MEMORY_MODES.map((mode, index) => (
                        <button
                            aria-checked={(memory.mode ?? "basic") === mode}
                            key={mode}
                            type="button"
                            role="radio"
                            aria-disabled={setMemoryMode.isPending}
                            onClick={() => (memory.mode ?? "basic") !== mode && saveMode(mode)}
                            {...radioProps({
                                values: MEMORY_MODES,
                                value: memory.mode ?? "basic",
                                index,
                                onChange: saveMode,
                            })}
                            className={cn(
                                "min-h-9 flex-1 cursor-pointer rounded-full px-4 text-sm font-medium capitalize transition-colors",
                                (memory.mode ?? "basic") === mode
                                    ? "bg-accent-primary/15 text-twilight-text"
                                    : "text-twilight-text-soft hover:text-twilight-text",
                            )}
                        >
                            {mode === "basic" && memory.mode === null ? "Basic (default)" : mode}
                        </button>
                    ))}
                </div>
            </SettingsRow>
            <SettingsRow
                title="What Cadence knows"
                description="See everything remembered, forget anything with one tap, or ask for a change in chat."
            >
                <Button
                    variant="ghost"
                    size="sm"
                    className="gap-1.5"
                    onClick={() => {
                        closeSettings();
                        setMemoryOpen(true);
                    }}
                >
                    <Brain aria-hidden size={14} />
                    Open
                </Button>
            </SettingsRow>
        </SettingsSection>
    );
}

type GuidanceSectionProps = { assistantName: string; value: string; onChange: (value: string | null) => void };

function GuidanceSection({ assistantName, value, onChange }: GuidanceSectionProps) {
    const charsNearLimit = value.length > CUSTOM_INSTRUCTIONS_MAX * 0.9;
    return (
        <SettingsSection title="Custom Guidance">
            <div className="flex w-full flex-col gap-4 rounded-[1.4rem] border border-twilight-border bg-twilight-surface/40 p-4">
                <div className="flex flex-col gap-1">
                    <h4 className="text-base font-medium text-twilight-text">Personal instructions</h4>
                    <p className="text-sm leading-relaxed text-twilight-text-soft">
                        Added to {assistantName}&rsquo;s context at the start of every conversation to shape its voice,
                        your defaults, and how it breaks work down. It&rsquo;s read as a preference, not a command
                        &mdash; it can&rsquo;t change Cadence&rsquo;s core behavior or override its safety rules.
                    </p>
                </div>

                <textarea
                    value={value}
                    maxLength={CUSTOM_INSTRUCTIONS_MAX}
                    onChange={(event) => onChange(event.target.value.trim() ? event.target.value : null)}
                    rows={6}
                    placeholder="Example: Be direct when I'm overcommitted, and help me break vague tasks into calendar-sized steps."
                    className="min-h-[10rem] w-full resize-y rounded-xl border border-twilight-border-light bg-twilight-surface/50 px-3.5 py-3 text-sm leading-relaxed text-twilight-text shadow-sm transition-colors placeholder:text-twilight-text-muted focus-visible:border-accent-primary/40"
                />

                <div className="flex items-center justify-between gap-3 text-xs text-twilight-text-muted">
                    <span className="inline-flex items-center gap-1.5">
                        <ShieldCheck className="h-3.5 w-3.5 text-accent-primary" aria-hidden="true" />
                        Guides style only &mdash; safety always wins.
                    </span>
                    <span className={cn("tabular-nums", charsNearLimit && "text-feedback-error")}>
                        {value.length}/{CUSTOM_INSTRUCTIONS_MAX}
                    </span>
                </div>
            </div>
        </SettingsSection>
    );
}
