import { describe, it, expect } from "vitest";
import { getMaterialRankingLabel } from "../../../app/lib/utils/ranking-reasons";

describe("getMaterialRankingLabel", () => {
    it("speaks only for reasons the card doesn't already show", () => {
        expect(
            getMaterialRankingLabel([
                "due_today",
                "due_soon",
                "needs_date",
                "not_yet",
                "overdue",
                "high_priority",
                "pinned",
                "waiting",
            ]),
        ).toBeNull();
        for (const reason of ["quick_win", "looks_quick", "scheduled_now"] as const)
            expect(getMaterialRankingLabel([reason])).not.toBeNull();
    });

    it("picks the first material reason when multiple present", () => {
        const label = getMaterialRankingLabel(["due_today", "high_priority", "scheduled_now", "quick_win"]);
        expect(label).toBe("This task is scheduled around the current time");
    });
});
