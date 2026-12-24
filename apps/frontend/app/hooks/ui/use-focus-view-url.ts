import { useEffect, useEffectEvent, useRef } from "react";
import { useSearchParams } from "react-router";
import { FOCUS_VIEW_PRESETS } from "@cadence/nlp/focus-views";
import { DEFINITION_PARAMS, definitionFromParams, definitionToParams } from "@cadence/nlp/focus-views/url";
import { useFocusViewStore, type CaptureOrder } from "../../stores/focus-view-store";
import { writeParam } from "./use-url-state";

const ORDERS: readonly CaptureOrder[] = ["newest", "oldest", "priority"];

function orderFromUrl(capture: boolean, params: URLSearchParams): CaptureOrder | null {
    return capture ? (ORDERS.find((o) => o === params.get("order")) ?? null) : null;
}

function unsavedCustomKey(
    presetId: string | null,
    savedViewId: string | null,
    definition: ReturnType<typeof useFocusViewStore.getState>["customDefinition"],
) {
    return !presetId && !savedViewId && definition ? JSON.stringify(definitionToParams(definition)) : "";
}

export function useFocusViewUrl(capture: boolean) {
    const [params, setParams] = useSearchParams();
    const {
        captureOrder,
        setCaptureOrder,
        activePresetId,
        activeSavedViewId,
        savedViews,
        setPreset,
        applySavedView,
        customDefinition,
        setCustomDefinition,
    } = useFocusViewStore();
    const urlOrder = orderFromUrl(capture, params);
    const preset = FOCUS_VIEW_PRESETS.find((p) => p.id === params.get("focus")) ?? null;
    const urlSaved = params.get("saved");
    const urlCustom = preset || urlSaved ? null : definitionFromParams(params);
    const urlCustomKey = urlCustom ? JSON.stringify(urlCustom) : "";
    const customKey = unsavedCustomKey(activePresetId, activeSavedViewId, customDefinition);
    const adopting = useRef(Boolean(urlOrder || preset || urlSaved || urlCustom));

    const presetId = preset?.id;
    const adoptOrder = useEffectEvent((order: CaptureOrder | null) => {
        if (order && order !== captureOrder) setCaptureOrder(order);
    });
    const adoptPreset = useEffectEvent((id: string | undefined) => {
        if (id && preset && id !== activePresetId) setPreset(preset);
    });
    const adoptSaved = useEffectEvent((saved: string | null, views: typeof savedViews) => {
        if (saved && saved !== activeSavedViewId && views.some((v) => v.id === saved)) applySavedView(saved);
    });
    const adoptCustom = useEffectEvent((key: string) => {
        if (key && urlCustom && key !== (customKey && JSON.stringify(customDefinition))) setCustomDefinition(urlCustom);
    });

    useEffect(() => {
        adoptOrder(urlOrder);
    }, [urlOrder]);
    useEffect(() => {
        adoptPreset(presetId);
    }, [presetId]);
    useEffect(() => {
        adoptSaved(urlSaved, savedViews);
    }, [urlSaved, savedViews]);
    useEffect(() => {
        adoptCustom(urlCustomKey);
    }, [urlCustomKey]);

    useEffect(() => {
        if (adopting.current) {
            adopting.current = false;
            return;
        }
        setParams(
            (prev) => {
                let next = capture ? writeParam(prev, "order", captureOrder === "newest" ? null : captureOrder) : prev;
                next = writeParam(next, "focus", activePresetId);
                const custom = customKey ? (JSON.parse(customKey) as Record<string, string>) : {};
                for (const k of DEFINITION_PARAMS) next = writeParam(next, k, custom[k] ?? null);
                return writeParam(next, "saved", activeSavedViewId);
            },
            { replace: true, preventScrollReset: true },
        );
    }, [capture, captureOrder, activePresetId, activeSavedViewId, customKey, setParams]);
}
