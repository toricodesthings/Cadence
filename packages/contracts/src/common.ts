import { z } from "zod";
import { ERROR_CODES } from "./constants";
import { isZone } from "./zone";

export const instantSchema = z.iso.datetime({ offset: true });
export const localDateSchema = z.iso.date();
export const wallTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const zoneSchema = z.string().max(64).refine(isZone, "Must be an IANA time zone, e.g. America/Toronto");

export const paginationSchema = z.object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).default(0),
});

export const uuidParamSchema = z.object({ id: z.uuid() });
export const taskIdParamSchema = z.object({ taskId: z.uuid() });

export interface ApiResponse<T> {
    data: T;
    meta?: { total?: number; limit?: number; offset?: number };
}

export const errorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const clientErrorCodeSchema = z.union([
    errorCodeSchema,
    z.enum(["UNKNOWN_ERROR", "UNPARSEABLE_ERROR", "NETWORK_UNAVAILABLE"]),
]);
export type ClientErrorCode = z.infer<typeof clientErrorCodeSchema>;

export const apiIssueSchema = z.object({ code: z.string(), message: z.string(), path: z.string() });
export type ApiIssue = z.infer<typeof apiIssueSchema>;

export const apiErrorSchema = z.object({
    error: z.object({
        code: errorCodeSchema,
        message: z.string(),
        status: z.number().int(),
        isRetryable: z.boolean(),
        requestId: z.string().optional(),
        issues: z.array(apiIssueSchema).optional(),
    }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
