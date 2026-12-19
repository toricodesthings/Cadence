import { Hono } from "hono";
import type { AppEnv } from "../../platform/types";
import { and, desc, eq, sql } from "drizzle-orm";
import { readSettings, writeSettings } from "./user-photos";
import { createOnceIn, getIdempotencyKey } from "../../platform/idempotency";
import { withCallerRls } from "../../platform/rls";
import {
    inboxItemDismissedEntities,
    inboxItemOverrideTags,
    inboxItemSuggestions,
    notificationState,
    savedFocusViews,
    taskNlpMetadata,
} from "../../db/schema";
import { apiValidator } from "../../platform/validation";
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
    upsertNotificationStateSchema,
    type NotificationState,
    type NotificationStateRow,
} from "@cadence/contracts/notification";
import { uuidParamSchema } from "@cadence/contracts/common";

const toNotificationState = (row: NotificationStateRow): NotificationState => ({
    ...row,
    objectType: row.objectType as NotificationState["objectType"],
});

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
    .post("/notification-state", apiValidator("json", upsertNotificationStateSchema), async (c) => {
        const body = c.req.valid("json");

        const notificationPatch = (
            body: typeof notificationState.$inferInsert & {
                dismissedAt?: string | null;
                deferredUntil?: string | null;
                actionTaken?: string | null;
            },
            hasDismissed: boolean,
            hasDeferred: boolean,
            hasAction: boolean,
            inc: number,
        ) => ({
            firstPresentedAt: sql`coalesce(${notificationState.firstPresentedAt}, ${body.firstPresentedAt ?? null})`,
            lastPresentedAt: sql`coalesce(${body.lastPresentedAt ?? null}, ${notificationState.lastPresentedAt})`,
            dismissedAt: hasDismissed ? body.dismissedAt : notificationState.dismissedAt,
            deferredUntil: hasDeferred ? body.deferredUntil : notificationState.deferredUntil,
            actionTaken: hasAction ? body.actionTaken : notificationState.actionTaken,
            presentationCount: sql`${notificationState.presentationCount} + ${inc}`,
            updatedAt: sql`NOW()`,
        });

        const row = await withCallerRls(c, async (tx, userId) => {
            const presentationCount = body.presentationCountIncrement ?? 0;
            const values = {
                userId,
                taskId: body.objectType === "task" ? body.objectId : null,
                habitId: body.objectType === "habit" ? body.objectId : null,
                eventId: body.objectType === "event" ? body.objectId : null,
                triggerId: body.triggerId,
                firstPresentedAt: body.firstPresentedAt ?? null,
                lastPresentedAt: body.lastPresentedAt ?? null,
                dismissedAt: body.dismissedAt ?? null,
                deferredUntil: body.deferredUntil ?? null,
                actionTaken: body.actionTaken ?? null,
                presentationCount,
            };

            const [updated] = await tx
                .insert(notificationState)
                .values(values)
                .onConflictDoUpdate({
                    target: [notificationState.userId, notificationState.objectId, notificationState.triggerId],
                    set: notificationPatch(
                        values,
                        body.dismissedAt !== undefined,
                        body.deferredUntil !== undefined,
                        body.actionTaken !== undefined,
                        presentationCount,
                    ),
                })
                .returning();

            return updated;
        });

        return c.json({ data: toNotificationState(row) }, 201);
    })
    .patch("/", apiValidator("json", settingsPatchSchema), async (c) => {
        const body = c.req.valid("json");

        const { after } = await withCallerRls(c, (tx, userId) => patchSettings(tx, userId, body));
        return c.json({ data: after });
    })
    .patch(
        "/focus-views/:id",
        apiValidator("param", uuidParamSchema),
        apiValidator("json", savedFocusViewPatchSchema),
        async (c) => {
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
        },
    )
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
            const rows = await tx
                .select()
                .from(savedFocusViews)
                .where(and(eq(savedFocusViews.userId, userId), eq(savedFocusViews.isHidden, false)))
                .orderBy(desc(savedFocusViews.isPinned), savedFocusViews.orderIndex, savedFocusViews.createdAt);
            return hydrateFocusViews(tx, rows);
        });

        return c.json({ data: items });
    })
    .delete("/focus-views/:id", apiValidator("param", uuidParamSchema), async (c) => {
        const { id } = c.req.valid("param");

        const deleted = await withCallerRls(c, async (tx, userId) => {
            const [row] = await hideOrDeleteFocusView(tx, userId, id);
            return row ? hydrateFocusView(tx, row) : undefined;
        });

        throwIfNotFound(deleted, "Focus view");

        return c.json({ data: deleted });
    });
