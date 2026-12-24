import { storedSettings } from "../../platform/user-settings";
import { eq } from "drizzle-orm";
import { projects } from "../../db/schema";
import { addDailySpend, spendWithinCap, withinDailyBudget } from "../../platform/daily-budget";
import { logger } from "../../platform/log";
import type { Tx } from "../../types/db";
import type { Env } from "../../types/env";

export type DecisionKind =
    | "placement"
    | "search"
    | "assistant_search"
    | "effort"
    | "priority_said"
    | "reset_disposition";
export type DecisionOutcome = "chose" | "abstained" | "below_threshold" | "timeout" | "error";

const UNCALIBRATED_THRESHOLD = 0.9;

export const DECISION_THRESHOLDS: Record<string, Partial<Record<DecisionKind, number>>> = {
    "microsoft/microsoft-decision-1-20261009": {
        placement: 0.8,
        search: 0.6,
        assistant_search: 0.6,
        priority_said: 0.85,
        effort: 0.9,
    },
};

const ENDPOINT = "https://openrouter.ai/api/alpha/decisions";
const MAX_OPTIONS = 255;
const TIMEOUT_MS = 6_000;
export const DAILY_DECISIONS = 200;

export function decisionModel(env: Env): string | null {
    if (!env.OPENROUTER_API_KEY) return null;
    return env.AI_DECISION_MODEL?.trim() || null;
}

export async function intelligenceOf(tx: Tx, userId: string) {
    return (await storedSettings(tx, userId, "none"))?.tasks?.intelligence;
}

export async function projectNames(tx: Tx, userId: string): Promise<Map<string, string>> {
    const rows = await tx
        .select({ id: projects.id, name: projects.name })
        .from(projects)
        .where(eq(projects.userId, userId));
    return new Map(rows.map((p) => [p.id, p.name]));
}

export async function safeDecision(event: string, fn: () => Promise<void>): Promise<void> {
    try {
        await fn();
    } catch (error) {
        logger.warn("ai", event, { reason: error instanceof Error ? error.message.slice(0, 117) : "unknown_error" });
    }
}

export async function smartPlacementOn(tx: Tx, userId: string): Promise<boolean> {
    return (await intelligenceOf(tx, userId))?.smartPlacement !== false;
}

export interface DecisionCandidate {
    id: string;
    label: string;
}

export interface DecisionResult {
    id: string | null;
    top?: string | null;
    probability: number;
    model: string;
    costUsd?: number;
    ms: number;
    outcome: DecisionOutcome;
}

function scoreLevel(best: string | null, levels: string[]) {
    const level = best !== null ? Number(best) : NaN;
    return Number.isInteger(level) && level >= 0 && level < levels.length ? String(level) : undefined;
}

// undefined when the model abstained, null when it named an option that was never offered.
function chosenId(q: DecisionQuestion, best: string | null): string | null | undefined {
    if (q.type === "score") return scoreLevel(best, q.levels);
    if (!best || best === "none") return undefined;
    return q.candidates.slice(0, MAX_OPTIONS)[Number(/^o(\d+)$/.exec(best)?.[1]) - 1]?.id ?? null;
}

export type DecisionQuestion =
    | { type: "choice"; instructions: string; candidates: DecisionCandidate[] }
    | { type: "score"; instructions: string; levels: string[] };

type Answer = { choice?: unknown; probabilities?: Record<string, number> };

function statedChoice(answer: Answer | undefined) {
    const best = typeof answer?.choice === "string" ? answer.choice : null;
    const probability = best && answer?.probabilities ? (answer.probabilities[best] ?? 0) : 0;
    return { best, probability };
}

function winner(answer: Answer | undefined) {
    let { best, probability } = statedChoice(answer);
    for (const [key, p] of Object.entries(answer?.probabilities ?? {})) {
        if (typeof p === "number" && p > probability) [best, probability] = [key, p];
    }
    return { best, probability };
}

type DecisionBody = {
    model?: string;
    answers?: Record<string, Answer>;
    usage?: { input_tokens?: number; cost?: number };
};

const metaOf = (body: DecisionBody) => ({
    servedModel: body.model,
    inputTokens: body.usage?.input_tokens,
    costUsd: body.usage?.cost,
});

async function mayAsk(env: Env, userHash: string | undefined): Promise<boolean> {
    if (!(await spendWithinCap(env))) return false;
    return !userHash || (await withinDailyBudget(env, "decision", userHash, DAILY_DECISIONS));
}

export async function decide(
    env: Env,
    input: {
        kinds: Record<string, DecisionKind>;
        state: string | object;
        questions: Record<string, DecisionQuestion>;
        userHash?: string;
    },
): Promise<Record<string, DecisionResult | null>> {
    const model = decisionModel(env);
    const names = Object.keys(input.questions).filter((name) => {
        const q = input.questions[name];
        return q.type === "score" ? q.levels.length > 0 : q.candidates.length > 0;
    });
    const out: Record<string, DecisionResult | null> = Object.fromEntries(
        Object.keys(input.questions).map((name) => [name, null]),
    );
    if (!model || names.length === 0) return out;
    if (!(await mayAsk(env, input.userHash))) return out;

    const startedAt = Date.now();
    const outcomes: Record<string, DecisionOutcome> = {};
    const finish = (
        name: string,
        outcome: DecisionOutcome,
        meta: { servedModel?: string; inputTokens?: number; costUsd?: number },
        extra: { id?: string | null; top?: string | null; probability?: number } = {},
    ) => {
        outcomes[name] = outcome;
        out[name] = {
            id: extra.id ?? null,
            top: extra.top ?? null,
            probability: extra.probability ?? 0,
            model,
            costUsd: meta.costUsd,
            ms: Date.now() - startedAt,
            outcome,
        };
    };
    const log = (meta: { servedModel?: string; inputTokens?: number; costUsd?: number } = {}) =>
        logger.info("ai", "ai_decision", {
            kind: names.map((n) => input.kinds[n]).join(","),
            model,
            ...meta,
            ms: Date.now() - startedAt,
            outcome: names.map((n) => outcomes[n]).join(","),
            outcomes,
            userHash: input.userHash,
        });
    const failAll = (outcome: DecisionOutcome) => {
        for (const name of names) finish(name, outcome, {});
        log();
        return out;
    };

    const settleAnswer = (
        name: string,
        answer: Answer | undefined,
        meta: { servedModel?: string; inputTokens?: number; costUsd?: number },
    ) => {
        const q = input.questions[name];
        const { best, probability } = winner(answer);
        const threshold = DECISION_THRESHOLDS[model]?.[input.kinds[name]] ?? UNCALIBRATED_THRESHOLD;
        const settle = (id: string) =>
            probability < threshold
                ? finish(name, "below_threshold", meta, { probability, top: id })
                : finish(name, "chose", meta, { id, top: id, probability });
        const id = chosenId(q, best);
        if (id === undefined) finish(name, "abstained", meta, { probability });
        else if (id === null) finish(name, "error", meta);
        else settle(id);
    };

    const asked = Object.fromEntries(
        names.map((name) => {
            const q = input.questions[name];
            if (q.type === "score") return [name, { type: "score", instructions: q.instructions, criteria: q.levels }];
            const criteria: Record<string, string> = { none: "None of the options clearly fits." };
            q.candidates.slice(0, MAX_OPTIONS).forEach((candidate, i) => (criteria[`o${i + 1}`] = candidate.label));
            return [name, { type: "choice", instructions: q.instructions, criteria }];
        }),
    );

    try {
        const response = await fetch(ENDPOINT, {
            method: "POST",
            headers: { Authorization: `Bearer ${env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
            body: JSON.stringify({
                model,
                provider: { allow_fallbacks: false },
                state: input.state,
                questions: asked,
            }),
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!response.ok) return failAll("error");
        const body = (await response.json()) as DecisionBody;
        const meta = metaOf(body);
        await addDailySpend(env, meta.costUsd);
        for (const name of names) settleAnswer(name, body.answers?.[name], meta);
        log(meta);
        return out;
    } catch (error) {
        return failAll(error instanceof Error && error.name === "TimeoutError" ? "timeout" : "error");
    }
}

export async function decideChoice(
    env: Env,
    input: {
        kind: DecisionKind;
        state: string;
        instructions: string;
        candidates: DecisionCandidate[];
        userHash?: string;
    },
): Promise<DecisionResult | null> {
    const { kind, candidates, instructions, state, userHash } = input;
    return (
        await decide(env, {
            kinds: { pick: kind },
            state,
            questions: { pick: { type: "choice", instructions, candidates } },
            userHash,
        })
    ).pick;
}
