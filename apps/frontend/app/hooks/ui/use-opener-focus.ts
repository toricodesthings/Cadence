import { useRef } from "react";

type FocusHandler = (event: Event) => void;

// Radix returns focus to a `Trigger`; a controlled dialog has none, so remember what held focus.
export function useOpenerFocus({
    onOpenAutoFocus,
    onCloseAutoFocus,
}: {
    onOpenAutoFocus?: FocusHandler;
    onCloseAutoFocus?: FocusHandler;
}) {
    const openerRef = useRef<HTMLElement | null>(null);
    return {
        onOpenAutoFocus: (event: Event) => {
            openerRef.current = document.activeElement as HTMLElement | null;
            onOpenAutoFocus?.(event);
        },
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
