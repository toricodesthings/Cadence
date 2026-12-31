import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

export const QUICK_HOLD_MS = 380;
const SLOP_PX = 10;

// Radix ContextMenu waits 700 ms and drops the press on any finger jitter; this opens it sooner,
// with a little slop, by sending the trigger the contextmenu event Radix already listens for.
export function useQuickHold(enabled: boolean) {
    const [holding, setHolding] = useState(false);
    const press = useRef<{ id: number; x: number; y: number; timer: number } | null>(null);

    const end = () => {
        clearTimeout(press.current?.timer);
        press.current = null;
        setHolding(false);
    };
    useEffect(() => () => clearTimeout(press.current?.timer), []);

    const handlers = {
        onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
            if (!enabled || event.pointerType === "mouse" || !event.isPrimary) return;
            end();
            const target = event.currentTarget;
            const { clientX, clientY, pointerId } = event;
            const timer = window.setTimeout(() => {
                press.current = null;
                setHolding(false);
                target.dispatchEvent(
                    new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX, clientY }),
                );
            }, QUICK_HOLD_MS);
            press.current = { id: pointerId, x: clientX, y: clientY, timer };
            setHolding(true);
        },
        onPointerMove: (event: ReactPointerEvent<HTMLElement>) => {
            const current = press.current;
            if (!current || event.pointerId !== current.id) return;
            if (Math.hypot(event.clientX - current.x, event.clientY - current.y) > SLOP_PX) end();
        },
        onPointerUp: end,
        onPointerCancel: end,
    };

    return { holding, handlers };
}
