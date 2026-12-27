import { describe, expect, it, vi } from "vitest";
import { resolveLoadingSeason } from "../../../app/lib/themes/season";

describe("resolveLoadingSeason", () => {
    it("uses the user's pick", () => {
        expect(resolveLoadingSeason("winter")).toBe("winter");
    });

    it("follows the date on auto, and ignores theme preset ids", () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-07-15T12:00:00Z"));
        const byDate = resolveLoadingSeason("auto");
        expect(["summer", "winter"]).toContain(byDate);
        vi.setSystemTime(new Date("2026-04-15T12:00:00Z"));
        expect(resolveLoadingSeason("auto")).not.toBe(byDate);
        vi.setSystemTime(new Date("2026-07-15T12:00:00Z"));
        expect(resolveLoadingSeason(undefined)).toBe(byDate);
        expect(resolveLoadingSeason("spring-bloom")).toBe(byDate);
        vi.useRealTimers();
    });
});
