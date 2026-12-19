import { tool } from "ai";
import { z } from "zod";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { savedFocusViews } from "../../../db/schema";
import { throwIfNotFound } from "../../../platform/errors";
import type { Env } from "../../../types/env";
import type { Tx } from "../../../types/db";
import { toolRunner, type AgentContext } from "./index";
import { DEFAULT_DEFINITION } from "@cadence/nlp/focus-views";
import {
    ensureFocusPresets,
    focusViewColumnsOf,
    hideOrDeleteFocusView,
    hydrateFocusView,
    hydrateFocusViews,
    writeFocusViewChildren,
} from "../../settings/focus-presets";
import {
    focusViewDefinitionSchema,
    savedFocusViewInputSchema,
    type FocusViewDefinitionInput,
} from "@cadence/contracts/settings";

const d = focusViewDefinitionSchema.shape;
const filtersSchema = z.object({
    states: d.states.optional().describe("Default [ACTIVE]."),
    projectIds: d.projectIds.optional().describe("Only these lists."),
    tagIds: d.tagIds.optional().describe("Only tasks with any of these tags."),
    needsDate: d.needsDate.optional().describe("Only tasks with no date."),
    needsProject: d.needsProject.optional().describe("Only tasks with no list."),
    priorityMin: d.priorityMin.optional().describe("Urgent: at least this priority (0–4)."),
    effortMin: d.effortMin.optional().describe("Demanding: at least this effort (1–3)."),
    effortMax: d.effortMax.optional().describe("Easy: at most this effort (1–3); effort is difficulty, not length."),
    durationMaxMinutes: d.durationMaxMinutes
        .optional()
        .describe(
            "Short: estimated at most this many minutes. Length, not difficulty; tasks without an estimate are excluded.",
        ),
    dueWindow: d.dueWindow.optional().describe("Due by then (undated stay in); overdue = only overdue."),
    waitingOnly: d.waitingOnly.optional(),
    missingStructureOnly: d.missingStructureOnly.optional().describe("Tasks missing a date or a list."),
    sortMode: d.sortMode.optional().describe("smart (date first), priority or manual."),
});

export function readFocusView(definition: unknown): FocusViewDefinitionInput | undefined {
    const parsed = focusViewDefinitionSchema.safeParse({ ...DEFAULT_DEFINITION, ...(definition as object | null) });
    return parsed.success ? parsed.data : undefined;
}

export function toMinimalFocusView(row: { id: string; name: string; isPinned: boolean; definition: unknown }) {
    const parsed = readFocusView(row.definition);
    const filters = parsed
        ? Object.fromEntries(
              Object.entries(parsed).filter(
                  ([key, value]) =>
                      JSON.stringify(value) !==
                      JSON.stringify(DEFAULT_DEFINITION[key as keyof FocusViewDefinitionInput]),
              ),
          )
        : undefined;
    return { id: row.id, name: row.name, pinned: row.isPinned || undefined, filters };
}

export const focusViewTools = (env: Env, userId: string, _ctx: AgentContext) => {
    const run = toolRunner(env, userId);
    const find = async (tx: Tx, id: string) => {
        const [row] = await tx
            .select()
            .from(savedFocusViews)
            .where(and(eq(savedFocusViews.id, id), eq(savedFocusViews.userId, userId)))
            .for("update");
        throwIfNotFound(row, "Focus view");
        return row;
    };

    return {
        get_focus_views: tool({
            description:
                "The user's saved focus views (named task filters on Today, Upcoming, lists and Capture), pinned first, " +
                "each with the filters it sets. get_tasks focusViewId shows a view's tasks.",
            inputSchema: z.object({}),
            execute: async () =>
                run.read("get_focus_views", async (tx) => {
                    await ensureFocusPresets(tx, userId);
                    const rawRows = await tx
                        .select()
                        .from(savedFocusViews)
                        .where(and(eq(savedFocusViews.userId, userId), eq(savedFocusViews.isHidden, false)))
                        .orderBy(
                            desc(savedFocusViews.isPinned),
                            asc(savedFocusViews.orderIndex),
                            asc(savedFocusViews.createdAt),
                        )
                        .limit(50);
                    const rows = await hydrateFocusViews(tx, rawRows);
                    return { views: rows.map(toMinimalFocusView) };
                }),
        }),

        save_focus_view: tool({
            description:
                "Saves a focus view. Without focusViewId it makes a new one from a name and the filters it sets (the rest stay open). " +
                "With focusViewId it renames, pins or unpins it, or changes only the filters sent. Returns the view.",
            inputSchema: z
                .object({
                    focusViewId: z.uuid().optional().describe("The view to change; omit to make a new one."),
                    name: savedFocusViewInputSchema.shape.name.optional(),
                    filters: filtersSchema.optional(),
                    pinned: z.boolean().optional().describe("Pin it to the top of the views."),
                })
                .refine(
                    (v) => v.focusViewId !== undefined || (v.name !== undefined && v.filters !== undefined),
                    "A new view needs a name and filters",
                )
                .refine(
                    (v) => v.name !== undefined || v.filters !== undefined || v.pinned !== undefined,
                    "Nothing to change",
                ),
            execute: async ({ focusViewId, name, filters, pinned }, { toolCallId }) =>
                run.write("save_focus_view", toolCallId, async (tx) => {
                    if (focusViewId === undefined) {
                        const def: FocusViewDefinitionInput = {
                            ...DEFAULT_DEFINITION,
                            ...filters,
                            states: (filters?.states ??
                                DEFAULT_DEFINITION.states) as FocusViewDefinitionInput["states"],
                        };
                        const [inserted] = await tx
                            .insert(savedFocusViews)
                            .values({
                                userId,
                                name: name!,
                                ...focusViewColumnsOf(def),
                                isPinned: pinned ?? false,
                                source: "composed",
                            })
                            .returning();
                        await writeFocusViewChildren(tx, userId, inserted.id, def);
                        const row = await hydrateFocusView(tx, inserted);
                        return { result: toMinimalFocusView(row), id: row.id };
                    }
                    const current = await hydrateFocusView(tx, await find(tx, focusViewId));
                    const nextDef = filters ? { ...current.definition, ...filters } : undefined;
                    const [updated] = await tx
                        .update(savedFocusViews)
                        .set({
                            ...(name !== undefined && { name }),
                            ...(pinned !== undefined && { isPinned: pinned }),
                            ...(nextDef ? focusViewColumnsOf(nextDef) : {}),
                            updatedAt: sql`NOW()`,
                        })
                        .where(and(eq(savedFocusViews.id, focusViewId), eq(savedFocusViews.userId, userId)))
                        .returning();
                    if (nextDef) await writeFocusViewChildren(tx, userId, focusViewId, nextDef);
                    const row = await hydrateFocusView(tx, updated);
                    return { result: toMinimalFocusView(row), id: row.id };
                }),
        }),

        delete_focus_view: tool({
            description: "Deletes a focus view (a built-in preset is hidden instead); no task changes. Echo the name.",
            inputSchema: z.object({ focusViewId: z.uuid(), name: z.string().max(120) }),
            execute: async ({ focusViewId }, { toolCallId }) =>
                run.write("delete_focus_view", toolCallId, async (tx) => {
                    const row = await find(tx, focusViewId);
                    await hideOrDeleteFocusView(tx, userId, focusViewId);
                    return { result: { deleted: row.name }, id: userId };
                }),
        }),
    };
};
