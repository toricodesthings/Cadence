import { z } from "zod";
import { NOTE_MAX_CHARS } from "./note";
import { taskSchema } from "./task";

export const LIVE_PROTOCOL = "cadence.live";
export const ORIGIN_HEADER = "X-Cadence-Origin";
export const PRESENCE_PROTOCOL = "cadence.presence";
export const NOTE_COLLAB_PROTOCOL = "cadence.collab";

export const liveChangeSchema = z.discriminatedUnion("type", [
    z.object({ type: z.literal("task"), task: taskSchema }),
    z.object({ type: z.literal("task.gone"), id: z.uuid() }),
    z.object({ type: z.literal("list"), listId: z.uuid() }),
    z.object({ type: z.literal("event") }),
    z.object({ type: z.literal("routine") }),
]);
export type LiveChange = z.infer<typeof liveChangeSchema>;

export const LIVE_MAX_CHANGES = 50;
export const LIVE_MAX_BYTES = 64 * 1024;

export const liveMessageSchema = z.object({
    v: z.number().int(),
    ticket: z.string().optional(),
    changes: z.array(liveChangeSchema).max(LIVE_MAX_CHANGES).optional(),
});
export type LiveMessage = z.infer<typeof liveMessageSchema>;

export const sessionRevokedReasonSchema = z.enum(["deleted", "disconnected", "signed_out"]);
export type SessionRevokedReason = z.infer<typeof sessionRevokedReasonSchema>;

export const sessionRevokedMessageSchema = z.object({
    type: z.literal("session_revoked"),
    reason: sessionRevokedReasonSchema,
});
export type SessionRevokedMessage = z.infer<typeof sessionRevokedMessageSchema>;

export const liveServerMessageSchema = z.union([liveMessageSchema, sessionRevokedMessageSchema]);
export type LiveServerMessage = z.infer<typeof liveServerMessageSchema>;

export const noteCollabSnapshotSchema = z.object({
    type: z.literal("snapshot"),
    markdown: z.string().max(NOTE_MAX_CHARS),
});
export type NoteCollabSnapshot = z.infer<typeof noteCollabSnapshotSchema>;

export const presenceMessageSchema = z.object({
    type: z.literal("presence"),
    userIds: z.array(z.uuid()),
});
export type PresenceMessage = z.infer<typeof presenceMessageSchema>;

export const WS_CLOSE = {
    reload: 4000,
    accountGone: 4001,
    sessionRevoked: 4002,
    badToken: 4401,
    forbidden: 4403,
    rateLimited: 4429,
    error: 1011,
} as const;
