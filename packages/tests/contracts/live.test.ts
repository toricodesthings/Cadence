import { describe, expect, it } from "vitest";
import {
    liveChangeSchema,
    liveMessageSchema,
    liveServerMessageSchema,
    noteCollabSnapshotSchema,
    sessionRevokedMessageSchema,
} from "@cadence/contracts/live";
import { LIVE_PROTOCOL, NOTE_COLLAB_PROTOCOL, ORIGIN_HEADER, PRESENCE_PROTOCOL } from "@cadence/contracts/constants";
import { NOTE_MAX_CHARS } from "@cadence/contracts/constants";

describe("live contracts", () => {
    it("exports shared protocol and origin header constants", () => {
        expect(LIVE_PROTOCOL).toBe("cadence.live");
        expect(PRESENCE_PROTOCOL).toBe("cadence.presence");
        expect(NOTE_COLLAB_PROTOCOL).toBe("cadence.collab");
        expect(ORIGIN_HEADER).toBe("X-Cadence-Origin");
    });

    it("accepts event and routine live changes", () => {
        expect(liveChangeSchema.parse({ type: "event" })).toEqual({ type: "event" });
        expect(liveChangeSchema.parse({ type: "routine" })).toEqual({ type: "routine" });
        expect(liveMessageSchema.parse({ v: 1, changes: [{ type: "event" }, { type: "routine" }] })).toEqual({
            v: 1,
            changes: [{ type: "event" }, { type: "routine" }],
        });
    });

    it("validates session_revoked and server union messages", () => {
        const msg = { type: "session_revoked" as const, reason: "disconnected" as const };
        expect(sessionRevokedMessageSchema.parse(msg)).toEqual(msg);
        expect(liveServerMessageSchema.parse(msg)).toEqual(msg);
        expect(liveServerMessageSchema.parse({ v: 2 })).toEqual({ v: 2 });
        expect(sessionRevokedMessageSchema.safeParse({ type: "session_revoked", reason: "other" }).success).toBe(false);
    });

    it("validates note collab snapshots within NOTE_MAX_CHARS", () => {
        expect(noteCollabSnapshotSchema.parse({ type: "snapshot", markdown: "# hi" })).toEqual({
            type: "snapshot",
            markdown: "# hi",
        });
        expect(
            noteCollabSnapshotSchema.safeParse({ type: "snapshot", markdown: "x".repeat(NOTE_MAX_CHARS + 1) }).success,
        ).toBe(false);
    });
});
