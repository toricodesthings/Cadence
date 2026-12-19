import { and, eq, inArray } from "drizzle-orm";
import type { InboxAnalysis, InboxItem, InboxItemRow, ThoughtOverrides } from "@cadence/contracts/inbox";
import { inboxItemDismissedEntities, inboxItemOverrideTags, inboxItemSuggestions } from "../../db/schema";
import type { Tx } from "../../types/db";

type SuggestionRow = typeof inboxItemSuggestions.$inferSelect;

function groupValues<T extends { inboxItemId: string }>(rows: T[], pick: (r: T) => string) {
    const map = new Map<string, string[]>();
    for (const row of rows) map.set(row.inboxItemId, [...(map.get(row.inboxItemId) ?? []), pick(row)]);
    return map;
}

function placementFromSuggestion(s: SuggestionRow): InboxAnalysis["suggestedPlacement"] | undefined {
    if (!s.projectId || !s.placementModel || s.placementProbability === null) return undefined;
    return {
        projectId: s.projectId,
        sectionId: s.sectionId,
        model: s.placementModel,
        probability: s.placementProbability,
        ...(s.placementCostUsd !== null && { costUsd: Number(s.placementCostUsd) }),
        ...(s.placementMs !== null && { ms: s.placementMs }),
    };
}

function priorityFromSuggestion(s: SuggestionRow): InboxAnalysis["suggestedPriority"] | undefined {
    if (s.priority === null || !s.priorityModel || s.priorityProbability === null) return undefined;
    return { priority: s.priority, model: s.priorityModel, probability: s.priorityProbability };
}

function effortFromSuggestion(s: SuggestionRow): InboxAnalysis["suggestedEffort"] | undefined {
    if (s.effort === null || !s.effortModel || s.effortProbability === null) return undefined;
    return { effort: s.effort, model: s.effortModel, probability: s.effortProbability };
}

function overridesFromRows(s: SuggestionRow | undefined, tagIds: string[] | undefined): ThoughtOverrides | undefined {
    const overrides: ThoughtOverrides = {
        ...(s?.overrideTitle != null && { title: s.overrideTitle }),
        ...(s?.overrideProjectId != null && { projectId: s.overrideProjectId }),
        ...(s?.overrideSectionId != null && { sectionId: s.overrideSectionId }),
        ...(tagIds?.length ? { tagIds } : {}),
    };
    return Object.keys(overrides).length > 0 ? overrides : undefined;
}

function setIf<K extends keyof InboxAnalysis>(target: InboxAnalysis, key: K, value: InboxAnalysis[K] | undefined) {
    if (value !== undefined) target[key] = value;
}

function buildInboxAnalysis(
    s: SuggestionRow | undefined,
    tagIds: string[] | undefined,
    dismissedEntityIds: string[] | undefined,
): InboxAnalysis | null {
    const analysis: InboxAnalysis = {};
    setIf(analysis, "suggestedPlacement", s ? placementFromSuggestion(s) : undefined);
    setIf(analysis, "suggestedPriority", s ? priorityFromSuggestion(s) : undefined);
    setIf(analysis, "suggestedEffort", s ? effortFromSuggestion(s) : undefined);
    setIf(analysis, "userOverrides", overridesFromRows(s, tagIds));
    setIf(analysis, "dismissedEntityIds", dismissedEntityIds?.length ? dismissedEntityIds : undefined);
    return Object.keys(analysis).length > 0 ? analysis : null;
}

export async function loadInboxAnalysisMap(tx: Tx, itemIds: string[]): Promise<Map<string, InboxAnalysis | null>> {
    const map = new Map<string, InboxAnalysis | null>(itemIds.map((id) => [id, null]));
    if (itemIds.length === 0) return map;

    const [suggestions, overrideTags, dismissed] = await Promise.all([
        tx.select().from(inboxItemSuggestions).where(inArray(inboxItemSuggestions.inboxItemId, itemIds)),
        tx.select().from(inboxItemOverrideTags).where(inArray(inboxItemOverrideTags.inboxItemId, itemIds)),
        tx.select().from(inboxItemDismissedEntities).where(inArray(inboxItemDismissedEntities.inboxItemId, itemIds)),
    ]);
    const sugByItem = new Map(suggestions.map((s) => [s.inboxItemId, s]));
    const tagsByItem = groupValues(overrideTags, (t) => t.tagId);
    const disByItem = groupValues(dismissed, (d) => d.entityId);
    for (const id of itemIds) {
        map.set(id, buildInboxAnalysis(sugByItem.get(id), tagsByItem.get(id), disByItem.get(id)));
    }
    return map;
}

export async function hydrateInboxItems(tx: Tx, rows: InboxItemRow[]): Promise<InboxItem[]> {
    const analysisMap = await loadInboxAnalysisMap(
        tx,
        rows.map((r) => r.id),
    );
    return rows.map((row) => ({
        ...row,
        analysis: analysisMap.get(row.id) ?? null,
    }));
}

export async function hydrateInboxItem(tx: Tx, row: InboxItemRow): Promise<InboxItem> {
    return (await hydrateInboxItems(tx, [row]))[0];
}

function overridePatchOf(userOverrides: ThoughtOverrides): Partial<typeof inboxItemSuggestions.$inferInsert> {
    return {
        ...("title" in userOverrides && { overrideTitle: userOverrides.title ?? null }),
        ...("projectId" in userOverrides && {
            overrideProjectId: userOverrides.projectId ?? null,
            ...(!("sectionId" in userOverrides) && { overrideSectionId: null }),
        }),
        ...("sectionId" in userOverrides && { overrideSectionId: userOverrides.sectionId ?? null }),
    };
}

async function applyUserOverrides(tx: Tx, userId: string, itemId: string, userOverrides: ThoughtOverrides) {
    const patch = overridePatchOf(userOverrides);
    if (Object.keys(patch).length > 0) {
        await tx
            .insert(inboxItemSuggestions)
            .values({ inboxItemId: itemId, userId, ...patch })
            .onConflictDoUpdate({ target: inboxItemSuggestions.inboxItemId, set: patch });
    }
    if (!("tagIds" in userOverrides)) return;
    await tx
        .delete(inboxItemOverrideTags)
        .where(and(eq(inboxItemOverrideTags.inboxItemId, itemId), eq(inboxItemOverrideTags.userId, userId)));
    const tagIds = (userOverrides.tagIds ?? []).filter(Boolean);
    if (tagIds.length > 0) {
        await tx
            .insert(inboxItemOverrideTags)
            .values(tagIds.map((tagId) => ({ inboxItemId: itemId, userId, tagId })))
            .onConflictDoNothing();
    }
}

export async function patchInboxAnalysis(
    tx: Tx,
    userId: string,
    itemId: string,
    raw: Record<string, unknown>,
): Promise<void> {
    if (raw.userOverrides && typeof raw.userOverrides === "object") {
        await applyUserOverrides(tx, userId, itemId, raw.userOverrides as ThoughtOverrides);
    }
    if (!Array.isArray(raw.dismissedEntityIds)) return;
    await tx.delete(inboxItemDismissedEntities).where(eq(inboxItemDismissedEntities.inboxItemId, itemId));
    const ids = [...new Set(raw.dismissedEntityIds.filter((v): v is string => typeof v === "string" && v.length > 0))];
    if (ids.length > 0) {
        await tx
            .insert(inboxItemDismissedEntities)
            .values(ids.map((entityId) => ({ inboxItemId: itemId, entityId })))
            .onConflictDoNothing();
    }
}
