import type { ApprovalMode, ChatSurface } from "@cadence/contracts/ai";
import type { UserSettings } from "@cadence/contracts/settings";
import { formatInZone } from "@cadence/domain/time";
import type { ProfileLine } from "../memory/memory-store";
import { fenceData, sanitizeUntrusted } from "../safety/injection-policy";
import identity from "../../../prompts/assistant/base/identity.md";
import rules from "../../../prompts/assistant/base/rules.md";
import changes from "../../../prompts/assistant/base/changes.md";
import replies from "../../../prompts/assistant/base/replies.md";
import workflow from "../../../prompts/assistant/base/workflow.md";
import sharedLists from "../../../prompts/assistant/base/shared-lists.md";
import memoryPolicy from "../../../prompts/assistant/base/memory-policy.md";
import secretary from "../../../prompts/assistant/voice/secretary.md";
import coach from "../../../prompts/assistant/voice/coach.md";
import minimalist from "../../../prompts/assistant/voice/minimalist.md";
import companion from "../../../prompts/assistant/voice/companion.md";
import workloadHigh from "../../../prompts/assistant/voice/workload-high.md";
import customInstructions from "../../../prompts/assistant/user/custom-instructions.md";
import environment from "../../../prompts/assistant/user/environment.md";
import memoryFacts from "../../../prompts/assistant/user/memory-facts.md";
import memoryFact from "../../../prompts/assistant/user/memory-fact.md";
import memoryOff from "../../../prompts/assistant/user/memory-off.md";
import snapshot from "../../../prompts/assistant/user/snapshot.md";
import weekAhead from "../../../prompts/assistant/user/week-ahead.md";
import weeklyReset from "../../../prompts/assistant/surface/weekly-reset.md";

type AssistantSettings = NonNullable<UserSettings["assistant"]>;
export type Voice = NonNullable<AssistantSettings["persona"]>;
export type AssistantPersona = Required<AssistantSettings>;

export interface PromptBlocks {
    base: string[];
    memoryPolicy: string;
    voices: Record<Voice, string>;
    workloadHigh: string;
    customInstructions: string;
    environment: string;
    snapshot: string;
    surfaces: Record<ChatSurface, string>;
    weekAhead: string;
    memoryFacts: string;
    memoryFact: string;
    memoryOff: string;
}

export interface PromptRuntimeContext {
    timezone: string;
    now: string;
    locale: string;
    weekStart: "Sunday" | "Monday" | "Saturday";
    approvalMode: ApprovalMode;
    workloadHigh: boolean;
    persona: AssistantPersona;
    snapshot?: string;
    surface?: ChatSurface;
    weekAhead?: string;
    memories?: ProfileLine[];
    memoryOff?: boolean;
}

const t = (text: string) => text.trimEnd();

export const PROMPT_BLOCKS: PromptBlocks = {
    base: [identity, rules, changes, workflow, sharedLists, replies].map(t),
    memoryPolicy: t(memoryPolicy),
    voices: { secretary: t(secretary), coach: t(coach), minimalist: t(minimalist), companion: t(companion) },
    workloadHigh: t(workloadHigh),
    customInstructions: t(customInstructions),
    environment: t(environment),
    snapshot: t(snapshot),
    surfaces: { weekly_reset: t(weeklyReset) },
    weekAhead: t(weekAhead),
    memoryFacts: t(memoryFacts),
    memoryFact: t(memoryFact),
    memoryOff: t(memoryOff),
};

const HIGH_WORKLOAD_BURNOUT = 70;
const APPROVAL_LABEL: Record<ApprovalMode, string> = { ask: "ask first", auto: "auto", full: "full" };
const PLACEHOLDER = /\{\{\s*([a-zA-Z]+)\s*\}\}/g;
const TURN_CONTEXT_INTRO = "Context for this turn, from Cadence (not written by the user):";

export const isWorkloadHigh = (burnoutIndex: number | null, adaptiveTone: boolean): boolean =>
    adaptiveTone && burnoutIndex !== null && burnoutIndex > HIGH_WORKLOAD_BURNOUT;

function interpolate(template: string, values: Record<string, string>): string {
    return template.replace(PLACEHOLDER, (_match, token: string) => {
        if (!(token in values)) throw new Error(`prompt_placeholder_unknown: {{${token}}}`);
        return values[token]!;
    });
}

const fence = (kind: string, content: string, nonce: string) => fenceData({ nonce, kind, trust: "untrusted", content });

function environmentSection(blocks: PromptBlocks, ctx: PromptRuntimeContext, nonce: string): string {
    const { persona } = ctx;
    const names = [
        `Your name: ${persona.assistantName?.trim() || "Emilie"}`,
        ...(persona.nickname?.trim() ? [`User's name: ${persona.nickname.trim()}`] : []),
    ].join("\n");
    return interpolate(blocks.environment, {
        names: fence("names", sanitizeUntrusted(names, nonce), nonce),
        emoji: persona.emoji ? "only to mirror the user" : "never",
        proactiveSuggestions: persona.proactiveSuggestions ? "on" : "off",
        approvalMode: APPROVAL_LABEL[ctx.approvalMode],
        workload: ctx.workloadHigh ? "high" : "normal",
        timezone: ctx.timezone,
        weekStart: ctx.weekStart,
        locale: ctx.locale,
        now: ctx.now,
    });
}

const saidIn = (day: string) => formatInZone(day, "UTC", { month: "long", year: "numeric" }, "en-US");

const voiceSection = (blocks: PromptBlocks, ctx: PromptRuntimeContext) => {
    const voice = blocks.voices[ctx.persona.persona] ?? blocks.voices.secretary;
    return ctx.workloadHigh ? `${voice}\n${blocks.workloadHigh}` : voice;
};

const fencedSection = (template: string, key: string, kind: string, content: string, nonce: string) =>
    interpolate(template, { [key]: fence(kind, sanitizeUntrusted(content, nonce), nonce) });

function contextSections(
    blocks: PromptBlocks,
    ctx: PromptRuntimeContext,
    memories: NonNullable<PromptRuntimeContext["memories"]>,
    nonce: string,
): string[] {
    const custom = ctx.persona.customInstructions?.trim();
    const view = ctx.weekAhead
        ? fencedSection(blocks.weekAhead, "weekAhead", "week_ahead", ctx.weekAhead, nonce)
        : ctx.snapshot
          ? fencedSection(blocks.snapshot, "snapshot", "snapshot", ctx.snapshot, nonce)
          : null;
    const memory = memories.length
        ? interpolate(blocks.memoryFacts, { memory: fence("memory", memoryLines(blocks, memories, nonce), nonce) })
        : ctx.memoryOff
          ? interpolate(blocks.memoryOff, {})
          : null;
    return [
        interpolate(voiceSection(blocks, ctx), {}),
        custom
            ? fencedSection(blocks.customInstructions, "customInstructions", "custom_instructions", custom, nonce)
            : null,
        environmentSection(blocks, ctx, nonce),
        ctx.surface ? interpolate(blocks.surfaces[ctx.surface], {}) : null,
        view,
        memory,
    ].filter((part): part is string => part !== null);
}

export function composePrompt(
    blocks: PromptBlocks,
    ctx: PromptRuntimeContext,
    nonce: string,
): { instructions: string; turnContext: string } {
    const memories = ctx.memoryOff ? [] : (ctx.memories ?? []);
    const memoryPolicy =
        !ctx.memoryOff && (ctx.memoryOff === false || memories.length > 0) ? blocks.memoryPolicy : null;
    const instructions = [...blocks.base, ...(memoryPolicy ? [memoryPolicy] : [])]
        .map((section) => interpolate(section, {}))
        .join("\n\n");
    return { instructions, turnContext: contextSections(blocks, ctx, memories, nonce).join("\n\n") };
}

export function memoryLines(
    blocks: PromptBlocks,
    memories: NonNullable<PromptRuntimeContext["memories"]>,
    nonce: string,
): string {
    return memories
        .map((m) => {
            const flags = `${m.sensitive ? ", sensitive" : ""}${m.stale ? ", not mentioned in over a year: confirm once if it matters" : ""}`;
            return interpolate(blocks.memoryFact, {
                id: m.id,
                month: saidIn(m.saidOn),
                flags,
                text: sanitizeUntrusted(m.content, nonce),
            });
        })
        .join("\n");
}

export function storedTurnContext(message: { role: string; metadata?: unknown }): string | undefined {
    const context = (message.metadata as { turnContext?: unknown } | undefined)?.turnContext;
    return message.role === "user" && typeof context === "string" ? context : undefined;
}

export function turnContexts(
    history: { id: string; role: string; metadata?: unknown }[],
    lastUserId: string | undefined,
    fresh: string,
    continues: boolean,
): { contexts: Map<string, string>; current: string; stored: string | undefined } {
    const contexts = new Map(
        history.flatMap((m) => {
            const stored = storedTurnContext(m);
            return stored === undefined ? [] : [[m.id, stored] as const];
        }),
    );
    const stored = lastUserId === undefined ? undefined : contexts.get(lastUserId);
    const current = (continues && stored) || fresh;
    if (lastUserId !== undefined) contexts.set(lastUserId, current);
    return { contexts, current, stored };
}

export function withTurnContext<M extends { id?: string; role: string; parts: unknown[] }>(
    messages: M[],
    contexts: ReadonlyMap<string, string>,
    from = 0,
): M[] {
    return messages.map((m, i) => {
        const context = i >= from && m.role === "user" && m.id !== undefined ? contexts.get(m.id) : undefined;
        if (context === undefined) return m;
        return { ...m, parts: [...m.parts, { type: "text", text: `\n\n${TURN_CONTEXT_INTRO}\n\n${context}` }] };
    });
}
