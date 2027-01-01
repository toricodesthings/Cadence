import { createContext, createElement, useContext, useLayoutEffect, useRef, useState, type RefObject } from "react";

// True inside a skeleton dialog that the real one will replace.
export const StandInContext = createContext(false);

type Opener = RefObject<{ element: HTMLElement | null; handedOver: boolean }>;
let standIn: { opener: Opener; since: number } | null = null;

// iOS Safari never focuses a tapped button, so the control just pressed stands in for focus.
let pressed: { element: HTMLElement; at: number } | null = null;
if (typeof document !== "undefined") {
    document.addEventListener(
        "pointerdown",
        (event) => {
            const element =
                event.target instanceof Element ? event.target.closest("button, a[href], [role=button]") : null;
            pressed = element instanceof HTMLElement ? { element, at: performance.now() } : null;
        },
        true,
    );
}

function currentOpener(): HTMLElement | null {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body) return active;
    return pressed && performance.now() - pressed.at < 1000 ? pressed.element : null;
}

function resumeOpening(since: number) {
    const panel = [...document.querySelectorAll("[role=dialog]")].at(-1);
    for (const element of [panel, panel?.previousElementSibling])
        for (const animation of element?.getAnimations?.() ?? []) animation.currentTime = performance.now() - since;
}

function CaptureOpener({ into }: { into: Opener }) {
    const isStandIn = useContext(StandInContext);
    // During render: a field's `autoFocus` takes focus at commit, and Radix then skips `onOpenAutoFocus`.
    useState(() => {
        into.current = { element: currentOpener(), handedOver: false };
    });
    useLayoutEffect(() => {
        if (standIn) {
            into.current.element = standIn.opener.current.element;
            standIn.opener.current.handedOver = true;
            resumeOpening(standIn.since);
        }
        if (!isStandIn) return;
        const since = performance.now();
        return () => {
            standIn = { opener: into, since };
            queueMicrotask(() => {
                standIn = null;
            });
        };
    }, [into, isStandIn]);
    return null;
}

// Radix returns focus to a `Trigger`; a controlled dialog has none, so remember what held focus.
// Render `capture` inside the dialog content, which mounts only while the dialog is open.
export function useOpenerFocus(onCloseAutoFocus?: (event: Event) => void) {
    const openerRef: Opener = useRef({ element: null, handedOver: false });
    return {
        capture: createElement(CaptureOpener, { into: openerRef }),
        onCloseAutoFocus: (event: Event) => {
            const { element: opener, handedOver } = openerRef.current;
            if (handedOver) return event.preventDefault();
            openerRef.current = { element: null, handedOver };
            onCloseAutoFocus?.(event);
            if (event.defaultPrevented || !opener?.isConnected || opener === document.body) return;
            event.preventDefault();
            opener.focus({ preventScroll: true });
        },
    };
}
