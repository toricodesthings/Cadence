import { generateText, NoObjectGeneratedError, Output } from "ai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { z } from "zod";
import { logger } from "../../../platform/log";
import { getModelId } from "../model-router";
import { addStepSpend } from "../safety/rate-limit";
import { addDailySpend } from "../../../platform/daily-budget";
import type { Env } from "../../../types/env";
import type { NearFact } from "./memory-store";
import consolidatePrompt from "../../../prompts/memory/consolidate.md";

const TIMEOUT_MS = 15_000;
const CONSOLIDATE_INSTRUCTIONS = consolidatePrompt.trimEnd();
const replySchema = z.object({ matches: z.array(z.object({ new: z.number().int(), known: z.string().nullable() })) });

export async function callStructured<T>(
    env: Env,
    opts: {
        userHash: string;
        event: string;
        instructions: string;
        prompt: string;
        schema: z.ZodType<T>;
        maxOutputTokens: number;
        timeoutMs: number;
        extra?: Record<string, unknown>;
        tolerateNoObject?: boolean;
    },
): Promise<T | null> {
    if (!env.OPENROUTER_API_KEY) throw new Error("no model");
    const modelId = getModelId(env);
    const startedAt = Date.now();
    const log = async (
        usage: { inputTokens?: number; outputTokens?: number } | undefined,
        step: { providerMetadata?: unknown; response?: { modelId?: string } },
    ) => {
        const spend = addStepSpend({}, step);
        logger.info("ai", opts.event, {
            userHash: opts.userHash,
            model: modelId,
            ...opts.extra,
            inputTokens: usage?.inputTokens,
            outputTokens: usage?.outputTokens,
            ms: Date.now() - startedAt,
            ...spend,
        });
        await addDailySpend(env, spend.costUsd);
    };
    try {
        const { output, usage, providerMetadata, response } = await generateText({
            model: createOpenRouter({ apiKey: env.OPENROUTER_API_KEY })(modelId, { user: opts.userHash }),
            instructions: opts.instructions,
            prompt: opts.prompt,
            output: Output.object({ schema: opts.schema }),
            temperature: 0,
            maxOutputTokens: opts.maxOutputTokens,
            maxRetries: 1,
            abortSignal: AbortSignal.timeout(opts.timeoutMs),
        });
        await log(usage, { providerMetadata, response });
        return output;
    } catch (error) {
        if (!opts.tolerateNoObject || !NoObjectGeneratedError.isInstance(error)) throw error;
        await log(error.usage, { response: error.response });
        return null;
    }
}

export interface ConsolidationItem {
    content: string;
    near: NearFact[];
}

function matchedIds(
    matches: z.infer<typeof replySchema>["matches"],
    withNear: { item: ConsolidationItem; i: number }[],
    byKey: Map<string, string>,
    none: (string | null)[],
): (string | null)[] {
    const out = [...none];
    for (const m of matches) {
        const target = withNear[m.new - 1];
        const id = m.known ? byKey.get(m.known) : undefined;
        if (target && id && target.item.near.some((k) => k.id === id)) out[target.i] = id;
    }
    return out;
}

export async function consolidate(env: Env, userHash: string, items: ConsolidationItem[]): Promise<(string | null)[]> {
    const none: (string | null)[] = items.map(() => null);
    const withNear = items.map((item, i) => ({ item, i })).filter(({ item }) => item.near.length > 0);
    if (withNear.length === 0 || !env.OPENROUTER_API_KEY) return none;

    const keys = new Map<string, string>();
    const byKey = new Map<string, string>();
    const keyOf = (id: string) => {
        let key = keys.get(id);
        if (!key) {
            key = `k${keys.size + 1}`;
            keys.set(id, key);
            byKey.set(key, id);
        }
        return key;
    };
    const prompt = withNear
        .map(
            ({ item }, n) =>
                `NEW ${n + 1}: ${item.content}\nKNOWN for it:\n${item.near.map((k) => `  ${keyOf(k.id)}: ${k.content}`).join("\n")}`,
        )
        .join("\n\n");

    try {
        const output = await callStructured(env, {
            userHash,
            event: "ai_memory_match",
            instructions: CONSOLIDATE_INSTRUCTIONS,
            prompt,
            schema: replySchema,
            maxOutputTokens: 400,
            timeoutMs: TIMEOUT_MS,
            extra: { items: withNear.length },
        });
        return matchedIds(output?.matches ?? [], withNear, byKey, none);
    } catch (error) {
        logger.warn("ai", "memory_match_failed", { userHash, reason: error instanceof Error ? error.name : "unknown" });
        return none;
    }
}
