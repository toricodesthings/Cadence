import { expect, it } from "vitest";
import { generateText, type ModelMessage } from "ai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CACHE_VARIANTS, chatInstructions, chatModelSettings, type CacheVariant } from "../../src/domains/ai/agent";
import { getModelId } from "../../src/domains/ai/model-router";
import { addStepSpend } from "../../src/domains/ai/safety/rate-limit";
import type { Env } from "../../src/types/env";
import { evaluationVars } from "./run-options";
import { summarizeCacheTrials, type CacheTrial } from "./cache-economics";
import { cacheFixture, waitForCacheDeadline } from "./cache-fixture";

const vars = evaluationVars();
const env = { OPENROUTER_API_KEY: vars.OPENROUTER_API_KEY, AI_CHAT_MODEL: vars.AI_CHAT_MODEL } as Env;
const profile = vars.AI_EVAL_CACHE_PROFILE ?? "probe";
if (profile !== "probe" && profile !== "matched") throw new Error("Invalid AI_EVAL_CACHE_PROFILE");
const repetitions = profile === "matched" ? 3 : 1;
const modelId = getModelId(env);
const mainStages = ["cold", "warm", "other-conversation", "6-minute-return"];
const stages =
    profile === "matched" ? mainStages : [...mainStages, "memory-off", "over-20-blocks", "deployment-change"];
const countPerVariant = stages.length * repetitions;

type Observation = CacheTrial & {
    at: string;
    generationId: string | null;
    gapMs: number | null;
    elapsedMs: number;
    input: number | null;
    cached: number | null;
    written: number | null;
    output: number | null;
    write5m: number | null;
    write1h: number | null;
};
const numeric = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

type ProbeResult = Awaited<ReturnType<typeof generateText>>;
type ProbeBody =
    | {
          provider?: string;
          usage?: { cache_creation?: { ephemeral_5m_input_tokens?: number; ephemeral_1h_input_tokens?: number } };
      }
    | undefined;

function probeRequest(
    variant: CacheVariant,
    stage: string,
    messages: ModelMessage[],
    f: ReturnType<typeof cacheFixture>,
    short: boolean,
    run: string,
) {
    return {
        model: createOpenRouter({ apiKey: env.OPENROUTER_API_KEY })(
            modelId,
            chatModelSettings(env, modelId, stage === "other-conversation" ? "synthetic-b" : "synthetic-a", variant),
        ),
        instructions: chatInstructions(short ? `Short control ${run}. Reply Ready.` : f.instructions, modelId, variant),
        tools: short ? undefined : f.tools,
        toolChoice: "none" as const,
        messages,
        include: { responseBody: true },
        maxOutputTokens: 64,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(30_000),
    };
}

function recordRoute(row: Observation, result: ProbeResult) {
    const body = result.finalStep.response.body as ProbeBody;
    row.generationId = result.finalStep.response.id ?? null;
    row.servedModel = result.finalStep.response.modelId ?? null;
    const metadataProvider = result.finalStep.providerMetadata?.openrouter?.provider;
    row.provider =
        body?.provider ?? (typeof metadataProvider === "string" && metadataProvider ? metadataProvider : null);
    row.costUsd = numeric(addStepSpend({}, result).costUsd);
}

function recordUsage(row: Observation, result: ProbeResult) {
    const body = result.finalStep.response.body as ProbeBody;
    row.input = numeric(result.usage.inputTokens);
    row.cached = numeric(result.usage.inputTokenDetails?.cacheReadTokens);
    row.written = numeric(result.usage.inputTokenDetails?.cacheWriteTokens);
    row.output = numeric(result.usage.outputTokens);
    row.write5m = numeric(body?.usage?.cache_creation?.ephemeral_5m_input_tokens);
    row.write1h = numeric(body?.usage?.cache_creation?.ephemeral_1h_input_tokens);
}

it.skipIf(!env.OPENROUTER_API_KEY)(
    "compares isolated cache TTL variants across real gaps and prefix changes",
    async () => {
        if (!modelId.startsWith("anthropic/"))
            throw new Error(
                "Cache TTL probes require the configured Anthropic chat model; no model substitution is made",
            );
        const run = crypto.randomUUID();
        const namespaces = Array.from({ length: repetitions }, (_, i) => (i === 0 ? run : crypto.randomUUID()));
        const personas = [
            {},
            { emoji: true, assistantName: "Fixture B" },
            { customInstructions: "Use short sentences.", nickname: "Fixture C" },
        ];
        const observations: Observation[] = [];
        const controls: Observation[] = [];
        const conversations = new Map<string, ModelMessage[]>();
        const lastRequest = new Map<string, number>();
        const prefixes = new Map<string, string>();
        const started = new Date().toISOString();
        const directory = join(__dirname, "../../../../output/evals");
        mkdirSync(directory, { recursive: true });
        const report = () =>
            writeFileSync(
                join(directory, `cache-${run}.json`),
                JSON.stringify(
                    {
                        evidence:
                            "isolated synthetic wire probe; actual waits and exact observed charges; not weighted production savings or browser latency",
                        started,
                        at: new Date().toISOString(),
                        modelId,
                        profile,
                        repetitions,
                        expectedPerVariant: countPerVariant,
                        limitations: [
                            "Production weights are applied by eval:cache:report",
                            ">60-minute returns are measured separately by eval:cache:resume",
                            "No outage induced; fallback provider/model observations stay separate",
                            "No browser receipt/render measurements",
                            "Unknown TTL-specific write counters remain null; aggregate writes are never split by inference",
                        ],
                        totalKnownCostUsd: [...observations, ...controls].reduce((sum, r) => sum + (r.costUsd ?? 0), 0),
                        unknownCostCalls: [...observations, ...controls].filter((r) => r.costUsd === null).length,
                        mainCorpus: summarizeCacheTrials(
                            observations.filter((r) => mainStages.includes(r.stage)),
                            mainStages.length * repetitions,
                        ),
                        variants: summarizeCacheTrials(observations, countPerVariant),
                        observations,
                        controls,
                    },
                    null,
                    2,
                ),
            );

        async function call(
            variant: CacheVariant,
            stage: string,
            messages: ModelMessage[],
            memoryOn = true,
            epoch = "a",
            short = false,
            repetition = 0,
        ) {
            const namespace = namespaces[repetition];
            const key = `${namespace}:${variant}`;
            const f = cacheFixture(env, namespace, variant, memoryOn, epoch, personas[repetition]);
            const prefixKey = `${key}:${memoryOn}:${epoch}`;
            expect(prefixes.get(prefixKey) ?? f.instructions).toBe(f.instructions);
            prefixes.set(prefixKey, f.instructions);
            const requestAt = Date.now();
            const before = performance.now();
            const previous = lastRequest.get(key);
            const row: Observation = {
                variant,
                stage,
                repetition,
                at: new Date(requestAt).toISOString(),
                gapMs: previous === undefined ? null : requestAt - previous,
                elapsedMs: 0,
                generationId: null,
                provider: null,
                servedModel: null,
                costUsd: null,
                complete: false,
                input: null,
                cached: null,
                written: null,
                output: null,
                write5m: null,
                write1h: null,
            };
            (short ? controls : observations).push(row);
            try {
                const result = await generateText(probeRequest(variant, stage, messages, f, short, run));
                recordRoute(row, result);
                recordUsage(row, result);
                expect(result.toolCalls).toHaveLength(0);
                row.complete = true;
                return result.finalStep.response.messages;
            } finally {
                row.elapsedMs = performance.now() - before;
                if (!short) lastRequest.set(key, requestAt);
                report();
                console.log(
                    JSON.stringify({
                        variant,
                        stage,
                        costUsd: row.costUsd,
                        cached: row.cached,
                        written: row.written,
                        complete: row.complete,
                    }),
                );
            }
        }

        async function runStage(stage: string, repetition: number, variant: CacheVariant) {
            const key = `${namespaces[repetition]}:${variant}`;
            const primary = ["cold", "warm", "6-minute-return", "over-20-blocks"].includes(stage);
            const memoryOn = stage !== "memory-off";
            const epoch = stage === "deployment-change" ? "b" : "a";
            const f = cacheFixture(env, namespaces[repetition], variant, memoryOn, epoch, personas[repetition]);
            const history = primary ? (conversations.get(key) ?? []) : [];
            if (stage === "over-20-blocks")
                history.push(
                    ...Array.from({ length: 11 }, (_, i) => [
                        { role: "user" as const, content: `Synthetic exchange ${i}` },
                        { role: "assistant" as const, content: "Ready." },
                    ]).flat(),
                );
            history.push({
                role: "user",
                content: `Reply with exactly Ready. Do not call tools. Synthetic ${stage}.\n\n${f.context}`,
            });
            const response = await call(variant, stage, history, memoryOn, epoch, false, repetition);
            if (primary) conversations.set(key, [...history, ...response]);
        }

        for (const stage of stages) {
            if (stage === "6-minute-return") {
                console.log("Waiting six actual minutes without cache keepalives");
                await waitForCacheDeadline(Date.now() + 360_000);
            }
            const runs = Array.from({ length: repetitions }, (_, repetition) =>
                [...CACHE_VARIANTS.slice(repetition), ...CACHE_VARIANTS.slice(0, repetition)].map((variant) => ({
                    repetition,
                    variant,
                })),
            ).flat();
            for (const { repetition, variant } of runs) await runStage(stage, repetition, variant);
        }
        if (profile === "probe")
            for (let i = 0; i < 2; i++)
                await call("5m-5m", "short-prompt", [{ role: "user", content: "Reply Ready." }], false, "a", true);
        expect(observations.every((r) => r.complete)).toBe(true);
        expect(observations).toHaveLength(countPerVariant * CACHE_VARIANTS.length);
    },
    720_000,
);
