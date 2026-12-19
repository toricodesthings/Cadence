import { embedMany } from "ai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { logger } from "../../../platform/log";
import { addStepSpend, type TurnSpend } from "../safety/rate-limit";
import { addDailySpend, spendWithinCap } from "../../../platform/daily-budget";
import { AppError } from "../../../platform/errors";
import type { Env } from "../../../types/env";

const EMBEDDING_DIMENSIONS = 512;
const EMBED_TIMEOUT_MS = 5_000;
const BATCH_TIMEOUT_MS = 30_000;
const DEFAULT_EMBEDDING_MODEL = "qwen/qwen3-embedding-8b";

export const getEmbeddingModelId = (env: Env): string => env.AI_EMBEDDING_MODEL?.trim() || DEFAULT_EMBEDDING_MODEL;

function assertDimensions(vector: number[]): number[] {
    if (vector.length !== EMBEDDING_DIMENSIONS) {
        throw new Error(`embedding dimension mismatch: expected ${EMBEDDING_DIMENSIONS}, got ${vector.length}`);
    }
    return vector;
}

export type EmbeddingSpend = TurnSpend & { model: string; inputTokens?: number };

async function embedBatch(
    env: Env,
    values: string[],
    timeoutMs: number,
    ctx: { requestId?: string; userHash?: string; texts?: number },
): Promise<{ embeddings: number[][]; spend: EmbeddingSpend }> {
    if (!(await spendWithinCap(env))) throw new AppError(503, "AI_SPEND_CAPPED", "Daily assistant spend cap reached");
    const openrouter = createOpenRouter({ apiKey: env.OPENROUTER_API_KEY || "dummy" });
    const model = getEmbeddingModelId(env);
    const { embeddings, usage, providerMetadata, responses } = await embedMany({
        model: openrouter.textEmbeddingModel(model, {
            user: ctx.userHash,
            provider: { require_parameters: true },
            extraBody: { dimensions: EMBEDDING_DIMENSIONS },
        }),
        values,
        abortSignal: AbortSignal.timeout(timeoutMs),
    });
    const spend: EmbeddingSpend = {
        model,
        inputTokens: usage?.tokens,
        ...addStepSpend(
            {},
            {
                providerMetadata,
                response: { modelId: (responses?.[0]?.body as { model?: string } | undefined)?.model },
            },
        ),
    };
    logger.info("ai", "ai_embedding", { ...ctx, ...spend });
    await addDailySpend(env, spend.costUsd);
    return { embeddings: embeddings.map(assertDimensions), spend };
}

export async function embedText(
    env: Env,
    text: string,
    ctx: { requestId?: string; userHash?: string } = {},
): Promise<{ embedding: number[]; spend: EmbeddingSpend }> {
    const { embeddings, spend } = await embedBatch(env, [text], EMBED_TIMEOUT_MS, ctx);
    return { embedding: embeddings[0], spend };
}

export async function embedTexts(
    env: Env,
    texts: string[],
    ctx: { userHash?: string; inTurn?: boolean } = {},
): Promise<number[][]> {
    if (texts.length === 0) return [];
    const { embeddings } = await embedBatch(env, texts, ctx.inTurn ? EMBED_TIMEOUT_MS : BATCH_TIMEOUT_MS, {
        userHash: ctx.userHash,
        texts: texts.length,
    });
    return embeddings;
}
