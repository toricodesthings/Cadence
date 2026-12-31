import { useEffect, useEffectEvent, useCallback } from "react";
import { useSearchParams } from "react-router";
import { openTaskDetails } from "../../lib/actions/task-details";

export type FocusKind = "task" | "habit" | "inbox" | "section";
export type FocusSource = "search" | "quick-add" | "notification";

export interface RouteFocusParams {
    focusKind?: FocusKind;
    focusId?: string;
    focusScope?: string;
    focusDate?: string;
    focusSource?: FocusSource;
}

const FOCUS_PARAM_KEYS = ["focusKind", "focusId", "focusScope", "focusDate", "focusSource"] as const;

function parseFocusParams(searchParams: URLSearchParams): RouteFocusParams | null {
    const focusKind = searchParams.get("focusKind") as FocusKind | null;
    const focusId = searchParams.get("focusId");
    if (!focusKind || !focusId) return null;

    return {
        focusKind,
        focusId,
        focusScope: searchParams.get("focusScope") ?? undefined,
        focusDate: searchParams.get("focusDate") ?? undefined,
        focusSource: (searchParams.get("focusSource") as FocusSource) ?? undefined,
    };
}

export function buildFocusSearchParams(params: RouteFocusParams): string {
    const sp = new URLSearchParams();
    if (params.focusKind) sp.set("focusKind", params.focusKind);
    if (params.focusId) sp.set("focusId", params.focusId);
    if (params.focusScope) sp.set("focusScope", params.focusScope);
    if (params.focusDate) sp.set("focusDate", params.focusDate);
    if (params.focusSource) sp.set("focusSource", params.focusSource);
    return sp.toString();
}

export function useRouteFocus(opts?: { onFocusMatch?: (params: RouteFocusParams) => void }) {
    const [searchParams, setSearchParams] = useSearchParams();

    const focusParams = parseFocusParams(searchParams);

    const clearFocusParams = useCallback(() => {
        setSearchParams(
            (prev) => {
                const next = new URLSearchParams(prev);
                FOCUS_PARAM_KEYS.forEach((key) => next.delete(key));
                return next;
            },
            { replace: true },
        );
    }, [setSearchParams]);

    const focusKind = focusParams?.focusKind;
    const focusId = focusParams?.focusId;
    const notifyFocusMatch = useEffectEvent(() => {
        if (focusParams) opts?.onFocusMatch?.(focusParams);
    });

    useEffect(() => {
        if (!focusKind || !focusId) return;

        let attempts = 0;
        let settleTimer: ReturnType<typeof setTimeout> | undefined;
        const maxAttempts = 20;
        const interval = 100;

        const tryFocus = () => {
            attempts++;

            const el = document.querySelector<HTMLElement>(
                `[data-focus-kind="${focusKind}"][data-focus-id="${focusId}"]`,
            );

            if (el) {
                el.scrollIntoView({ behavior: "smooth", block: "center" });
                settleTimer = setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "center" }), 300);

                el.classList.add("focus-pulse-soft");
                notifyFocusMatch();

                timer = setTimeout(() => {
                    el.classList.remove("focus-pulse-soft");
                    clearFocusParams();
                }, 2000);
                return;
            }

            if (attempts < maxAttempts) {
                timer = setTimeout(tryFocus, interval);
            } else {
                if (focusKind === "task" && focusId) openTaskDetails(focusId);
                clearFocusParams();
            }
        };

        let timer = setTimeout(tryFocus, 150);

        return () => {
            clearTimeout(timer);
            clearTimeout(settleTimer);
        };
    }, [focusKind, focusId, clearFocusParams]);

    return { focusParams, clearFocusParams };
}
