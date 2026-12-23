import { and, asc, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { FOCUS_VIEW_PRESETS, type FocusViewDefinition } from "@cadence/nlp/focus-views";
import {
    FOCUS_PRESET_COLORS,
    FOCUS_VIEW_ICONS,
    type FocusViewIcon,
    type SavedFocusView,
    type SavedFocusViewRow,
} from "@cadence/contracts/settings";
import type { TaskState } from "@cadence/contracts/task";
import { savedFocusViewProjects, savedFocusViews, savedFocusViewStates, savedFocusViewTags } from "../../db/schema";
import type { Tx } from "../../types/db";

const asIcon = (name: string) =>
    (FOCUS_VIEW_ICONS as readonly string[]).includes(name) ? (name as FocusViewIcon) : null;

export const focusViewColumnsOf = (def: FocusViewDefinition) => ({
    needsDate: def.needsDate,
    needsProject: def.needsProject,
    priorityMin: def.priorityMin,
    effortMin: def.effortMin,
    effortMax: def.effortMax,
    durationMaxMinutes: def.durationMaxMinutes,
    dueWindow: def.dueWindow,
    waitingOnly: def.waitingOnly,
    missingStructureOnly: def.missingStructureOnly,
    sortMode: def.sortMode,
});

export async function writeFocusViewChildren(
    tx: Tx,
    userId: string,
    focusViewId: string,
    def: FocusViewDefinition,
): Promise<void> {
    await Promise.all([
        tx.delete(savedFocusViewStates).where(eq(savedFocusViewStates.focusViewId, focusViewId)),
        tx
            .delete(savedFocusViewProjects)
            .where(and(eq(savedFocusViewProjects.focusViewId, focusViewId), eq(savedFocusViewProjects.userId, userId))),
        tx
            .delete(savedFocusViewTags)
            .where(and(eq(savedFocusViewTags.focusViewId, focusViewId), eq(savedFocusViewTags.userId, userId))),
    ]);
    const states = [...new Set(def.states)] as TaskState[];
    if (states.length > 0) {
        await tx
            .insert(savedFocusViewStates)
            .values(states.map((state) => ({ focusViewId, state })))
            .onConflictDoNothing();
    }
    const projectIds = [...new Set(def.projectIds ?? [])];
    if (projectIds.length > 0) {
        await tx
            .insert(savedFocusViewProjects)
            .values(projectIds.map((projectId) => ({ focusViewId, userId, projectId })))
            .onConflictDoNothing();
    }
    const tagIds = [...new Set(def.tagIds ?? [])];
    if (tagIds.length > 0) {
        await tx
            .insert(savedFocusViewTags)
            .values(tagIds.map((tagId) => ({ focusViewId, userId, tagId })))
            .onConflictDoNothing();
    }
}

export async function hydrateFocusViews(tx: Tx, rows: SavedFocusViewRow[]): Promise<SavedFocusView[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const [stateRows, projectRows, tagRows] = await Promise.all([
        tx.select().from(savedFocusViewStates).where(inArray(savedFocusViewStates.focusViewId, ids)),
        tx.select().from(savedFocusViewProjects).where(inArray(savedFocusViewProjects.focusViewId, ids)),
        tx.select().from(savedFocusViewTags).where(inArray(savedFocusViewTags.focusViewId, ids)),
    ]);

    const statesByView = new Map<string, TaskState[]>();
    for (const r of stateRows) {
        const list = statesByView.get(r.focusViewId) ?? [];
        list.push(r.state);
        statesByView.set(r.focusViewId, list);
    }
    const projectsByView = new Map<string, string[]>();
    for (const r of projectRows) {
        const list = projectsByView.get(r.focusViewId) ?? [];
        list.push(r.projectId);
        projectsByView.set(r.focusViewId, list);
    }
    const tagsByView = new Map<string, string[]>();
    for (const r of tagRows) {
        const list = tagsByView.get(r.focusViewId) ?? [];
        list.push(r.tagId);
        tagsByView.set(r.focusViewId, list);
    }

    return rows.map((row) => ({
        id: row.id,
        userId: row.userId,
        name: row.name,
        isPinned: row.isPinned,
        source: row.source,
        orderIndex: row.orderIndex,
        presetKey: row.presetKey,
        icon: row.icon,
        color: row.color,
        isHidden: row.isHidden,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        definition: {
            states: (statesByView.get(row.id) ?? ["ACTIVE"]) as SavedFocusView["definition"]["states"],
            projectIds: projectsByView.get(row.id) ?? [],
            tagIds: tagsByView.get(row.id) ?? [],
            needsDate: row.needsDate,
            needsProject: row.needsProject,
            priorityMin: row.priorityMin,
            effortMin: row.effortMin,
            effortMax: row.effortMax,
            durationMaxMinutes: row.durationMaxMinutes,
            dueWindow: row.dueWindow,
            waitingOnly: row.waitingOnly,
            missingStructureOnly: row.missingStructureOnly,
            sortMode: row.sortMode,
        },
    }));
}

export async function hydrateFocusView(tx: Tx, row: SavedFocusViewRow): Promise<SavedFocusView> {
    return (await hydrateFocusViews(tx, [row]))[0];
}

export async function ensureFocusPresets(tx: Tx, userId: string) {
    const have = await tx
        .select({ key: savedFocusViews.presetKey })
        .from(savedFocusViews)
        .where(and(eq(savedFocusViews.userId, userId), isNotNull(savedFocusViews.presetKey)));
    const known = new Set(have.map((row) => row.key));
    const missing = FOCUS_VIEW_PRESETS.map((preset, index) => ({ preset, index })).filter(
        ({ preset }) => !known.has(preset.id),
    );
    if (missing.length === 0) return;
    for (const { preset, index } of missing) {
        const [inserted] = await tx
            .insert(savedFocusViews)
            .values({
                userId,
                presetKey: preset.id,
                name: preset.name,
                ...focusViewColumnsOf(preset.definition),
                icon: asIcon(preset.icon),
                color: FOCUS_PRESET_COLORS[preset.id] ?? null,
                source: "preset" as const,
                orderIndex: index,
            })
            .onConflictDoNothing()
            .returning({ id: savedFocusViews.id });
        if (inserted) await writeFocusViewChildren(tx, userId, inserted.id, preset.definition);
    }
}

export async function hideOrDeleteFocusView(tx: Tx, userId: string, id: string) {
    const hidden = await tx
        .update(savedFocusViews)
        .set({ isHidden: true, isPinned: false, updatedAt: sql`NOW()` })
        .where(
            and(eq(savedFocusViews.id, id), eq(savedFocusViews.userId, userId), isNotNull(savedFocusViews.presetKey)),
        )
        .returning();
    if (hidden.length > 0) return hidden;
    return tx
        .delete(savedFocusViews)
        .where(and(eq(savedFocusViews.id, id), eq(savedFocusViews.userId, userId)))
        .returning();
}

/** The views on offer, pinned first then in their set order. */
export const visibleFocusViews = (tx: Tx, userId: string) =>
    tx
        .select()
        .from(savedFocusViews)
        .where(and(eq(savedFocusViews.userId, userId), eq(savedFocusViews.isHidden, false)))
        .orderBy(desc(savedFocusViews.isPinned), asc(savedFocusViews.orderIndex), asc(savedFocusViews.createdAt))
        .$dynamic();
