import { FOCUS_VIEW_PRESETS } from "@cadence/nlp/focus-views";
import type { CaptureOrder, SavedFocusView } from "../../stores/focus-view-store";

export const ORDER_LABELS: Record<CaptureOrder, string> = { newest: "Newest", oldest: "Oldest", priority: "Priority" };

export function activeLabelFor(
    presetId: string | null,
    savedViewId: string | null,
    definition: unknown,
    savedViews: SavedFocusView[],
) {
    if (presetId)
        return (
            savedViews.find((v) => v.presetKey === presetId)?.name ??
            FOCUS_VIEW_PRESETS.find((p) => p.id === presetId)?.name ??
            presetId
        );
    if (savedViewId) return savedViews.find((v) => v.id === savedViewId)?.name ?? "Saved view";
    return definition ? "Custom" : null;
}
