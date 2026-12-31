import { describe, expect, it } from "vitest";
import { liveMessageSchema, noteCollabSnapshotSchema } from "@cadence/contracts/live";
import { NOTE_MAX_CHARS } from "@cadence/contracts/constants";

describe("live contracts", () => {
    it("accepts event and routine live changes", () => {
        expect(liveMessageSchema.parse({ v: 1, changes: [{ type: "event" }, { type: "routine" }] })).toEqual({
            v: 1,
            changes: [{ type: "event" }, { type: "routine" }],
        });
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
