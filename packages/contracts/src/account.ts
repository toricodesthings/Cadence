import { z } from "zod";
import { instantSchema, zoneSchema } from "./common";

export const dataExportRowSchema = z.object({
    id: z.uuid(),
    userId: z.uuid(),
    email: z.string(),
    status: z.enum(["pending", "sent", "failed"]),
    bytes: z.number().int().nullable(),
    requestedAt: instantSchema,
    completedAt: instantSchema.nullable(),
});
export type DataExportRow = z.infer<typeof dataExportRowSchema>;

export const dataExportSchema = dataExportRowSchema.omit({ userId: true, bytes: true });
export type DataExport = z.infer<typeof dataExportSchema>;

export const setTimeZoneSchema = z.object({ timeZone: zoneSchema });
export type SetTimeZoneInput = z.infer<typeof setTimeZoneSchema>;

export const sessionUserSchema = z.object({
    sub: z.string(),
    email: z.string().nullable(),
    /** Absent when the picture is too large for the cookie; it is then read from users.image. */
    picture: z.string().nullable().optional(),
    signedInAt: z.number().optional(),
});
export type SessionUser = z.infer<typeof sessionUserSchema>;
