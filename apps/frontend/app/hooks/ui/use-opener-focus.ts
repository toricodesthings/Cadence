import { createElement, useRef, useState, type RefObject } from "react";

function CaptureOpener({ into }: { into: RefObject<HTMLElement | null> }) {
    // During render: a field's `autoFocus` takes focus at commit, and Radix then skips `onOpenAutoFocus`.
    useState(() => {
        into.current = document.activeElement as HTMLElement | null;
    });
    return null;
}

// Radix returns focus to a `Trigger`; a controlled dialog has none, so remember what held focus.
// Render `capture` inside the dialog content, which mounts only while the dialog is open.
export function useOpenerFocus(onCloseAutoFocus?: (event: Event) => void) {
    const openerRef = useRef<HTMLElement | null>(null);
    return {
        capture: createElement(CaptureOpener, { into: openerRef }),
        onCloseAutoFocus: (event: Event) => {
            const opener = openerRef.current;
            openerRef.current = null;
            onCloseAutoFocus?.(event);
            if (event.defaultPrevented || !opener?.isConnected || opener === document.body) return;
            event.preventDefault();
            opener.focus({ preventScroll: true });
        },
    };
}
