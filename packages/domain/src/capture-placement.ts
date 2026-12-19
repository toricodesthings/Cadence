import {
    suggestedPlacementSchema,
    suggestedPriorityFromWordsSchema,
    thoughtOverridesSchema,
    type InboxItem,
    type SuggestedPlacement,
    type ThoughtOverrides,
} from "@cadence/contracts/inbox";

export function overridesOf(item: Pick<InboxItem, "analysis">): ThoughtOverrides {
    const parsed = thoughtOverridesSchema.safeParse(item.analysis?.userOverrides);
    return parsed.success ? parsed.data : {};
}

export function storedSuggestion(item: Pick<InboxItem, "analysis">): SuggestedPlacement | null {
    const parsed = suggestedPlacementSchema.safeParse(item.analysis?.suggestedPlacement);
    return parsed.success ? parsed.data : null;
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
    const parsed = suggestedPriorityFromWordsSchema.safeParse(item.analysis?.suggestedPriority);
    return parsed.success ? parsed.data.priority : 0;
}
