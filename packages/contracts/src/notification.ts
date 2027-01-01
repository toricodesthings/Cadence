import { z } from "zod";
import { instantSchema } from "./common";
import { NOTIFICATION_BATCH_MAX } from "./constants";

export const notificationObjectTypeSchema = z.enum(["task", "habit", "event"]);

export const notificationStateRowSchema = z.object({
    id: z.uuid(),
    userId: z.uuid(),
    taskId: z.uuid().nullable(),
    habitId: z.uuid().nullable(),
    eventId: z.uuid().nullable(),
    objectType: z.string(),
    objectId: z.uuid(),
    triggerId: z.string(),
    firstPresentedAt: instantSchema.nullable(),
    lastPresentedAt: instantSchema.nullable(),
    dismissedAt: instantSchema.nullable(),
    deferredUntil: instantSchema.nullable(),
    actionTaken: z.string().nullable(),
    presentationCount: z.number().int(),
    createdAt: instantSchema,
    updatedAt: instantSchema,
});

export type NotificationStateRow = z.infer<typeof notificationStateRowSchema>;

export const notificationStateSchema = notificationStateRowSchema.extend({
    objectType: notificationObjectTypeSchema,
});
export type NotificationState = z.infer<typeof notificationStateSchema>;

const items = z
    .array(
        z.object({
            objectType: notificationObjectTypeSchema,
            objectId: z.uuid(),
            triggerId: z.string().min(1).max(200),
        }),
    )
    .min(1)
    .max(NOTIFICATION_BATCH_MAX);

export const updateNotificationStateSchema = z.discriminatedUnion("action", [
    z.object({ action: z.enum(["read", "unread", "dismissed"]), at: instantSchema, items }),
    z.object({ action: z.literal("deferred"), at: instantSchema, until: instantSchema, items }),
]);
export type UpdateNotificationState = z.infer<typeof updateNotificationStateSchema>;
