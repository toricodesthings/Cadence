import { describe, expect, it } from "vitest";
import { instantSchema, localDateSchema, wallTimeSchema, zoneSchema } from "@cadence/contracts/common";

describe("timestamps", () => {
    it.each([
        ["2026-03-01T12:00:00.000Z", true],
        ["2026-03-01T12:00:00-05:00", true],
        ["2026-03-01T12:00:00", false],
        ["2026-03-01", false],
    ])("instantSchema(%s) → %s", (value, ok) => {
        expect(instantSchema.safeParse(value).success).toBe(ok);
    });

    it.each([
        ["2026-03-01", true],
        ["2026-02-30", false],
        ["2026-03-01T12:00:00.000Z", false],
        ["March 1", false],
    ])("localDateSchema(%s) → %s", (value, ok) => {
        expect(localDateSchema.safeParse(value).success).toBe(ok);
    });

    it.each([
        ["09:05", true],
        ["23:59", true],
        ["24:00", false],
        ["9:05", false],
        ["09:05:00", false],
    ])("wallTimeSchema(%s) → %s", (value, ok) => {
        expect(wallTimeSchema.safeParse(value).success).toBe(ok);
    });

    it.each([
        ["America/Toronto", true],
        ["UTC", true],
        ["local", false],
        ["-04:00", false],
        ["Not/AZone", false],
    ])("zoneSchema(%s) → %s", (value, ok) => {
        expect(zoneSchema.safeParse(value).success).toBe(ok);
    });
});
