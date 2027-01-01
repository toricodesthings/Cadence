import { describe, expect, it } from "vitest";
import {
    insertPersonalEventSchema,
    personalEventSchema,
    updatePersonalEventSchema,
} from "@cadence/contracts/personal-event";

const LEGACY = {
    id: "00000000-0000-4000-8000-000000000001",
    label: "Mom",
    monthDay: "05-10",
    emoji: null,
    notify: true,
    startedOn: null,
};

it("accepts a stored event saved before colours existed", () => {
    expect(personalEventSchema.safeParse(LEGACY).success).toBe(true);
});

describe("insertPersonalEventSchema", () => {
    it("accepts a minimal label and monthDay", () => {
        expect(insertPersonalEventSchema.safeParse({ label: "Mom", monthDay: "03-14" }).success).toBe(true);
    });

    it.each([
        [{ label: "Mom", monthDay: "13-01" }, "a month past 12"],
        [{ label: "x".repeat(81), monthDay: "03-14" }, "an 81-char label"],
        [{ label: "Mom", monthDay: "03-14", emoji: "12345" }, "a 5-char emoji"],
        [{ label: "Mom", monthDay: "03-14", id: "abc123" }, "a non-uuid id"],
        [{ label: "Mom", monthDay: "03-14", access: "owner" }, "an access field on insert"],
    ])("rejects %j (%s)", (body, _why) => {
        expect(insertPersonalEventSchema.safeParse(body).success).toBe(false);
    });
});

describe("updatePersonalEventSchema", () => {
    it("rejects unknown keys", () => {
        expect(updatePersonalEventSchema.safeParse({ label: "x", userId: "y" }).success).toBe(false);
    });
});
