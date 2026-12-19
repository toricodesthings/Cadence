import type { DurationEvidenceRow } from "@cadence/contracts/memory";
import type { DurationEvidence } from "@cadence/nlp/duration";

export function toDurationEvidence(rows: readonly DurationEvidenceRow[]): DurationEvidence[] {
    return rows.map((r) => ({
        taskId: r.taskId,
        title: r.title,
        projectId: r.projectId,
        series: r.series,
        low: r.lowMinutes,
        high: r.highMinutes,
        anchored: r.anchored,
        day: r.saidOn,
    }));
}
