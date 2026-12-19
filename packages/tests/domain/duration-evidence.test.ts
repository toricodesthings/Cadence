import { describe, expect, it } from "vitest";
import { toDurationEvidence } from "@cadence/domain/duration-evidence";

describe("toDurationEvidence", () => {
    it("maps wire rows into DurationEvidence records", () => {
        const result = toDurationEvidence([
            {
                taskId: "22222222-2222-4222-8222-222222222222",
                title: "Deep work",
                projectId: null,
                series: false,
                lowMinutes: 30,
                highMinutes: 60,
                anchored: true,
                saidOn: "2026-10-07",
            },
        ]);
        expect(result).toEqual([
            {
                taskId: "22222222-2222-4222-8222-222222222222",
                title: "Deep work",
                projectId: null,
                series: false,
                low: 30,
                high: 60,
                anchored: true,
                day: "2026-10-07",
            },
        ]);
    });
});
