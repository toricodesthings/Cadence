import { visibleFocusViews } from "./focus-presets";
import { Hono } from "hono";
import type { AppEnv } from "../../platform/types";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { readSettings, writeSettings } from "./user-photos";
import { createOnceIn, getIdempotencyKey } from "../../platform/idempotency";
import { withCallerRls } from "../../platform/rls";
import type { Tx } from "../../types/db";
import {
    habits,
    inboxItemDismissedEntities,
    inboxItemOverrideTags,
    inboxItemSuggestions,
    notificationState,
    personalEvents,
    savedFocusViews,
    taskNlpMetadata,
    tasks,
} from "../../db/schema";
import { apiValidator, idParam } from "../../platform/validation";
import { throwIfNotFound } from "../../platform/errors";
import {
    ensureFocusPresets,
    focusViewColumnsOf,
    hideOrDeleteFocusView,
    hydrateFocusView,
    hydrateFocusViews,
    writeFocusViewChildren,
} from "./focus-presets";
import { patchSettings } from "./settings.service";
import {
    deepMerge,
    savedFocusViewInputSchema,
    savedFocusViewPatchSchema,
    settingsPatchSchema,
    type SettingsView,
} from "@cadence/contracts/settings";
import {
    updateNotificationStateSchema,
    type NotificationState,
    type NotificationStateRow,
    type UpdateNotificationState,
} from "@cadence/contracts/notification";

const toNotificationState = (row: NotificationStateRow): NotificationState => ({
    ...row,
    objectType: row.objectType as NotificationState["objectType"],
});

const NOTIFICATION_TARGETS = { task: tasks, habit: habits, event: personalEvents };

const targetColumns = (objectType: NotificationState["objectType"], objectId: string) => ({
    taskId: objectType === "task" ? objectId : null,
    habitId: objectType === "habit" ? objectId : null,
    eventId: objectType === "event" ? objectId : null,
});

async function visibleItems(tx: Tx, items: UpdateNotificationState["items"]) {
    const visible = new Set<string>();
    for (const [type, table] of Object.entries(NOTIFICATION_TARGETS)) {
        const ids = items.filter((item) => item.objectType === type).map((item) => item.objectId);
        if (!ids.length) continue;
        const rows = await tx.select({ id: table.id }).from(table).where(inArray(table.id, ids));
        for (const row of rows) visible.add(`${type}:${row.id}`);
    }
    const unique = new Map(items.map((item) => [`${item.objectId}:${item.triggerId}`, item]));
    return [...unique.values()].filter((item) => visible.has(`${item.objectType}:${item.objectId}`));
}

export const settingsRoutes = new Hono<AppEnv>()
    .post("/intelligence-history/clear", async (c) => {
        await withCallerRls(c, async (tx, userId) => {
            await tx.delete(taskNlpMetadata).where(eq(taskNlpMetadata.userId, userId));
            await tx.delete(notificationState).where(eq(notificationState.userId, userId));
            await tx.delete(inboxItemSuggestions).where(eq(inboxItemSuggestions.userId, userId));
            await tx.delete(inboxItemOverrideTags).where(eq(inboxItemOverrideTags.userId, userId));
            await tx.delete(inboxItemDismissedEntities).where(sql`inbox_item_id IN (SELECT id FROM inbox_items)`);

            const normalized = await readSettings(tx, userId);
            await writeSettings(
                tx,
                userId,
                deepMerge<SettingsView>(normalized, {
                    tasks: { intelligence: { dismissedEntityIds: [], dismissedEntities: [] } },
                }),
            );
        });

        return c.json({ data: { cleared: true } });
    })
    .post("/focus-views", apiValidator("json", savedFocusViewInputSchema), async (c) => {
        const { definition, ...rest } = c.req.valid("json");
        const idempotencyKey = getIdempotencyKey(c);

        const view = await withCallerRls(c, async (tx, userId) => {
            const row = await createOnceIn(tx, savedFocusViews, userId, idempotencyKey, async () => {
                const [inserted] = await tx
                    .insert(savedFocusViews)
                    .values({ ...rest, ...focusViewColumnsOf(definition), source: rest.source ?? "manual", userId })
                    .returning();
                await writeFocusViewChildren(tx, userId, inserted.id, definition);
                return [inserted];
            });
            return hydrateFocusView(tx, row);
        });

        return c.json({ data: view }, 201);
    })
    .post("/notification-state", apiValidator("json", updateNotificationStateSchema), async (c) => {
        const body = c.req.valid("json");
        const state = {
            dismissedAt: body.action === "dismissed" ? new Date().toISOString() : null,
            deferredUntil: body.action === "deferred" ? body.until : null,
            actionTaken: body.action,
        };

        const rows = await withCallerRls(c, async (tx, userId) => {
            const visible = await visibleItems(tx, body.items);
            if (!visible.length) return [];
            return tx
                .insert(notificationState)
                .values(
                    visible.map(({ objectType, objectId, triggerId }) => ({
                        userId,
                        ...targetColumns(objectType, objectId),
                        triggerId,
                        ...state,
                    })),
                )
                .onConflictDoUpdate({
                    target: [notificationState.userId, notificationState.objectId, notificationState.triggerId],
                    set: { ...state, updatedAt: sql`NOW()` },
                })
                .returning();
        });

        return c.json({ data: rows.map(toNotificationState) });
    })
    .patch("/", apiValidator("json", settingsPatchSchema), async (c) => {
        const body = c.req.valid("json");

        const { after } = await withCallerRls(c, (tx, userId) => patchSettings(tx, userId, body));
        return c.json({ data: after });
    })
    .patch("/focus-views/:id", idParam, apiValidator("json", savedFocusViewPatchSchema), async (c) => {
        const { id } = c.req.valid("param");
        const { definition, ...rest } = c.req.valid("json");

        const view = await withCallerRls(c, async (tx, userId) => {
            const [updated] = await tx
                .update(savedFocusViews)
                .set({
                    ...rest,
                    ...(definition ? focusViewColumnsOf(definition) : {}),
                    updatedAt: sql`NOW()`,
                })
                .where(and(eq(savedFocusViews.id, id), eq(savedFocusViews.userId, userId)))
                .returning();
            if (!updated) return undefined;
            if (definition) await writeFocusViewChildren(tx, userId, id, definition);
            return hydrateFocusView(tx, updated);
        });

        throwIfNotFound(view, "Focus view");

        return c.json({ data: view });
    })
    .get("/", async (c) => c.json({ data: await withCallerRls(c, (tx, userId) => readSettings(tx, userId)) }))
    .get("/notification-state", async (c) => {
        const items = await withCallerRls(c, (tx, userId) =>
            tx
                .select()
                .from(notificationState)
                .where(eq(notificationState.userId, userId))
                .orderBy(desc(notificationState.updatedAt)),
        );

        return c.json({ data: items.map(toNotificationState) });
    })
    .get("/focus-views", async (c) => {
        const items = await withCallerRls(c, async (tx, userId) => {
            await ensureFocusPresets(tx, userId);
            const rows = await visibleFocusViews(tx, userId);
            return hydrateFocusViews(tx, rows);
        });

        return c.json({ data: items });
    })
    .delete("/focus-views/:id", idParam, async (c) => {
        const { id } = c.req.valid("param");

        const deleted = await withCallerRls(c, async (tx, userId) => {
            const [row] = await hideOrDeleteFocusView(tx, userId, id);
            return row ? hydrateFocusView(tx, row) : undefined;
        });

        throwIfNotFound(deleted, "Focus view");

        return c.json({ data: deleted });
    });
