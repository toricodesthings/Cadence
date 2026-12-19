import type { MemoryMode } from "@cadence/contracts/memory";
import { PROMPT_BLOCKS } from "../prompt/prompt-blocks";
import { memoryLines, storedTurnContext } from "../prompt/prompt-composer";
import { isLearning } from "./memory-mode";
import type { loadContextFacts } from "./memory-store";

type Part = { type?: unknown; state?: unknown; output?: unknown };
type Message = { role: string; parts: unknown[] };

const isRead = (part: Part, tool: string) =>
    part?.type === `tool-${tool}` &&
    part.state === "output-available" &&
    !!part.output &&
    typeof part.output === "object";

export function citedFactIds(messages: readonly Message[]): string[] {
    const ids = new Set<string>();
    for (const message of messages) {
        if (message.role !== "assistant") continue;
        for (const part of message.parts as Part[]) {
            if (!isRead(part, "recall")) continue;
            for (const fact of (part.output as { facts?: { id?: unknown }[] }).facts ?? [])
                if (typeof fact.id === "string") ids.add(fact.id);
        }
    }
    return [...ids];
}

export function redactMemoryReads<T extends Message>(
    messages: readonly T[],
    mode: MemoryMode,
    allowed: ReadonlySet<string>,
): T[] {
    const redacted = { redacted: true };
    return messages.map((message) => {
        if (message.role !== "assistant") return message;
        let changed = false;
        const parts = (message.parts as Part[]).map((part) => {
            if (isRead(part, "search_past_chats") && mode === "off") {
                changed = true;
                return { ...part, output: redacted };
            }
            if (isRead(part, "recall")) {
                const facts = (part.output as { facts?: { id?: unknown }[] }).facts ?? [];
                if (mode === "off" || facts.some((fact) => typeof fact.id !== "string" || !allowed.has(fact.id))) {
                    changed = true;
                    return { ...part, output: redacted };
                }
            }
            return part;
        });
        return changed ? { ...message, parts } : message;
    });
}

const MEMORY_FENCE =
    /<<<CADENCE_DATA_([a-zA-Z0-9]+) kind="memory" trust="untrusted">>>\n([\s\S]*?)\n<<<END_CADENCE_DATA_\1>>>/;
const FACT_ID = /^- (?:\(said [^\n]*\) )?\[([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\]/gm;

export async function validateStoredContexts<M extends { role: string; metadata?: unknown }>(
    history: M[],
    mode: MemoryMode | null,
    readFacts: (ids: string[]) => ReturnType<typeof loadContextFacts>,
): Promise<M[]> {
    const memoryOn = isLearning(mode);
    const parsed = history.map((message) => {
        const context = storedTurnContext(message);
        const fence = context?.match(MEMORY_FENCE);
        return { context, fence, ids: fence ? [...fence[2].matchAll(FACT_ID)].map((m) => m[1]) : [] };
    });
    const ids = [...new Set(parsed.flatMap((p) => p.ids))];
    const facts = memoryOn && ids.length > 0 && ids.length <= 500 ? await readFacts(ids) : [];
    const byId = new Map(facts.map((fact) => [fact.id, fact]));
    return history.map((message, i) => {
        const { context, fence, ids } = parsed[i];
        if (context === undefined) return message;
        const current = fence ? ids.flatMap((id) => byId.get(id) ?? []) : [];
        const valid = !memoryOn
            ? !fence && (!context.includes("## Memory") || context.endsWith(PROMPT_BLOCKS.memoryOff))
            : fence
              ? ids.length > 0 &&
                current.length === ids.length &&
                memoryLines(PROMPT_BLOCKS, current, fence[1]) === fence[2]
              : !context.includes("## Memory");
        if (valid) return message;
        const { turnContext: _removed, ...metadata } = message.metadata as Record<string, unknown>;
        return { ...message, metadata };
    });
}
