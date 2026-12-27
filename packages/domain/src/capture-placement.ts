import type {
    InboxItem,
    SuggestedPlacement,
    SuggestedPriorityFromWords,
    ThoughtOverrides,
} from "@cadence/contracts/inbox";

const UUID =
    /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/;

type Check = (value: unknown) => boolean;
const isText: Check = (value) => typeof value === "string";
const isUuid: Check = (value) => typeof value === "string" && UUID.test(value);
const isNumber: Check = Number.isFinite;
const nullable =
    (check: Check): Check =>
    (value) =>
        value === null || check(value);
const optional =
    (check: Check): Check =>
    (value) =>
        value === undefined || check(value);

// Hand-written so the Capture screen can start without zod; the tests hold each shape to its contract schema.
function readShape<T extends object>(value: unknown, shape: Record<keyof T, Check>): T | null {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
    const fields = value as Record<string, unknown>;
    const checks = Object.entries<Check>(shape);
    if (!checks.every(([key, check]) => check(fields[key]))) return null;
    return Object.fromEntries(checks.flatMap(([key]) => (key in fields ? [[key, fields[key]]] : []))) as T;
}

export function overridesOf(item: Pick<InboxItem, "analysis">): ThoughtOverrides {
    return (
        readShape<ThoughtOverrides>(item.analysis?.userOverrides, {
            title: optional(isText),
            projectId: optional(nullable(isText)),
            sectionId: optional(nullable(isText)),
            tagIds: optional((value) => Array.isArray(value) && value.every(isText)),
        }) ?? {}
    );
}

export function storedSuggestion(item: Pick<InboxItem, "analysis">): SuggestedPlacement | null {
    return readShape<SuggestedPlacement>(item.analysis?.suggestedPlacement, {
        projectId: isUuid,
        sectionId: nullable(isUuid),
        model: isText,
        probability: isNumber,
        costUsd: optional(isNumber),
        ms: optional(isNumber),
    });
}

export function placementFor(
    item: Pick<InboxItem, "analysis">,
    { cue, suggestion = storedSuggestion(item) }: { cue?: string | null; suggestion?: SuggestedPlacement | null } = {},
): { projectId: string; sectionId: string | null } | null {
    const picked = overridesOf(item);
    const projectId = picked.projectId !== undefined ? picked.projectId : (cue ?? suggestion?.projectId ?? null);
    if (!projectId) return null;
    const sectionId =
        picked.sectionId !== undefined
            ? picked.sectionId
            : suggestion?.projectId === projectId
              ? suggestion.sectionId
              : null;
    return { projectId, sectionId };
}

export function priorityFromWords(item: Pick<InboxItem, "analysis">): number {
    const stored = readShape<SuggestedPriorityFromWords>(item.analysis?.suggestedPriority, {
        priority: (value) => value === 1 || value === 2 || value === 3 || value === 4,
        model: isText,
        probability: isNumber,
    });
    return stored?.priority ?? 0;
}
