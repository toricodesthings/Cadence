import type { Tx } from "../../types/db";
import { and, eq } from "drizzle-orm";
import { inboxItems, inboxItemSuggestions, projects, taskSections } from "../../db/schema";
import { getDbClient } from "../../platform/db";
import { withRls } from "../../platform/rls";
import { hashIdentifier } from "../../platform/log";
import { pingLive } from "../push/reminder-clock";
import type { Env } from "../../types/env";
import { parsePriority } from "@cadence/nlp/parse";
import {
    decide,
    decisionModel,
    intelligenceOf,
    safeDecision,
    type DecisionCandidate,
    type DecisionKind,
    type DecisionQuestion,
} from "./decision";
import { effortQuestion, levelOf } from "./effort-guess";
import instructions from "../../prompts/decisions/placement.md";
import prioritySaid from "../../prompts/decisions/priority-said.md";

const MAX_TEXT = 1_000;
const MAX_PAIRS = 255;

const INSTRUCTIONS = instructions.trimEnd();
const PRIORITY_INSTRUCTIONS = prioritySaid.trimEnd();
const PRIORITY_LEVELS: DecisionCandidate[] = [
    { id: "1", label: "The writer says it is low priority or can wait." },
    { id: "2", label: "The writer says it is of medium importance." },
    { id: "3", label: "The writer says it is important." },
    { id: "4", label: "The writer says it is urgent or needed right away." },
];

const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);

function shortlist(pairs: DecisionCandidate[], text: string): DecisionCandidate[] {
    if (pairs.length <= MAX_PAIRS) return pairs;
    const have = words(text);
    const overlap = (label: string) => [...words(label)].filter((word) => have.has(word)).length;
    return pairs
        .map((pair, index) => ({ pair, index, score: overlap(pair.label) }))
        .sort((a, b) => b.score - a.score || a.index - b.index)
        .slice(0, MAX_PAIRS)
        .map(({ pair }) => pair);
}

export const placementQuestion = (pairs: DecisionCandidate[], text: string): DecisionQuestion => ({
    type: "choice",
    instructions: INSTRUCTIONS,
    candidates: shortlist(pairs, text),
});

export const priorityQuestion = (text: string): DecisionQuestion | null =>
    parsePriority(text).entities.length === 0
        ? { type: "choice", instructions: PRIORITY_INSTRUCTIONS, candidates: PRIORITY_LEVELS }
        : null;

const clarifyingCapture = (tx: Tx, userId: string, captureId: string) =>
    tx
        .select({ id: inboxItems.id, rawText: inboxItems.rawText })
        .from(inboxItems)
        .where(
            and(
                eq(inboxItems.id, captureId),
                eq(inboxItems.userId, userId),
                eq(inboxItems.captureStatus, "clarifying"),
            ),
        );

type Loaded = {
    lists: { id: string; name: string }[];
    sections: { id: string; name: string; projectId: string | null }[];
    effort: Awaited<ReturnType<typeof effortQuestion>>;
    readWords: boolean;
    text: string;
};

function placementQuestions(loaded: Loaded, text: string) {
    const questions: Record<string, DecisionQuestion> = {};
    const kinds: Record<string, DecisionKind> = {};
    if (loaded.lists.length > 0) {
        const pairs: DecisionCandidate[] = loaded.lists.flatMap((list) => [
            { id: `${list.id}|`, label: list.name },
            ...loaded.sections
                .filter((section) => section.projectId === list.id)
                .map((section) => ({ id: `${list.id}|${section.id}`, label: `${list.name} › ${section.name}` })),
        ]);
        questions.pick = placementQuestion(pairs, text);
        kinds.pick = "placement";
    }
    const priority = loaded.readWords ? priorityQuestion(loaded.text) : null;
    if (priority) {
        questions.priority = priority;
        kinds.priority = "priority_said";
    }
    if (loaded.effort) {
        questions.effort = loaded.effort.question;
        kinds.effort = "effort";
    }
    return { questions, kinds };
}

type SuggestionPatch = Partial<typeof inboxItemSuggestions.$inferInsert>;

function answerPatch(answers: Awaited<ReturnType<typeof decide>>): SuggestionPatch {
    const patch: SuggestionPatch = {};
    const said = answers.priority;
    if (said?.id) {
        patch.priority = Number(said.id);
        patch.priorityModel = said.model;
        patch.priorityProbability = said.probability;
    }
    const level = levelOf(answers.effort);
    if (level) {
        patch.effort = level;
        patch.effortModel = answers.effort!.model;
        patch.effortProbability = answers.effort!.probability;
    }
    return patch;
}

async function chosenPlacement(
    tx: Tx,
    userId: string,
    decision: Awaited<ReturnType<typeof decide>>[string] | undefined,
): Promise<SuggestionPatch> {
    if (!decision?.id) return {};
    const [projectId, sectionId = ""] = decision.id.split("|");
    const resolvedSectionId = sectionId || null;
    const [list] = await tx
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
    const [section] =
        !list || !resolvedSectionId
            ? [{ id: "" }]
            : await tx
                  .select({ id: taskSections.id })
                  .from(taskSections)
                  .where(
                      and(
                          eq(taskSections.id, resolvedSectionId),
                          eq(taskSections.userId, userId),
                          eq(taskSections.projectId, projectId),
                      ),
                  );
    if (!list || !section) return {};
    const patch: SuggestionPatch = {
        projectId,
        sectionId: resolvedSectionId,
        placementModel: decision.model,
        placementProbability: decision.probability,
    };
    if (decision.costUsd !== undefined) patch.placementCostUsd = String(decision.costUsd);
    patch.placementMs = decision.ms;
    return patch;
}

export const suggestPlacement = (env: Env, userId: string, captureId: string): Promise<void> =>
    safeDecision("placement_suggestion_failed", async () => {
        if (!decisionModel(env)) return;
        const db = getDbClient(env);

        const loaded = await withRls(db, userId, async (tx) => {
            const intelligence = await intelligenceOf(tx, userId);
            if (intelligence?.smartPlacement === false) return null;
            const [capture] = await clarifyingCapture(tx, userId, captureId);
            if (!capture) return null;
            const [lists, sections] = await Promise.all([
                tx.select({ id: projects.id, name: projects.name }).from(projects).where(eq(projects.userId, userId)),
                tx
                    .select({ id: taskSections.id, name: taskSections.name, projectId: taskSections.projectId })
                    .from(taskSections)
                    .where(eq(taskSections.userId, userId)),
            ]);
            const names = new Map(lists.map((list) => [list.id, list.name]));
            const effort = await effortQuestion(
                tx,
                userId,
                { title: capture.rawText.slice(0, MAX_TEXT), projectId: null },
                intelligence,
                names,
            );
            return { text: capture.rawText, lists, sections, effort, readWords: intelligence?.nlpEnabled !== false };
        });
        if (!loaded) return;

        const text = loaded.text.slice(0, MAX_TEXT);
        const { questions, kinds } = placementQuestions(loaded, text);
        if (!Object.keys(questions).length) return;

        const state = loaded.effort ? loaded.effort.state : text;
        const answers = await decide(env, { kinds, state, questions, userHash: await hashIdentifier(userId) });

        const patch = answerPatch(answers);

        const wrote = await withRls(db, userId, async (tx) => {
            Object.assign(patch, await chosenPlacement(tx, userId, answers.pick));
            if (!Object.keys(patch).length) return false;
            const [stillClarifying] = await clarifyingCapture(tx, userId, captureId);
            if (!stillClarifying) return false;
            await tx
                .insert(inboxItemSuggestions)
                .values({ inboxItemId: captureId, userId, ...patch })
                .onConflictDoUpdate({
                    target: inboxItemSuggestions.inboxItemId,
                    set: patch,
                });
            return true;
        });
        if (wrote) await pingLive(env, userId);
    });
