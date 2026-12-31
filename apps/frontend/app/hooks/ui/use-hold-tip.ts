import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

const HOLD_MS = 400;

export function useHoldTip(count: number) {
    const [slot, setSlot] = useState<number | null>(null);
    const press = useRef<{ id: number; slot: number; shown: boolean; timer: number } | null>(null);

    const slotAt = (event: ReactPointerEvent) => {
        const { left, width } = event.currentTarget.getBoundingClientRect();
        return Math.max(0, Math.min(count - 1, Math.floor(((event.clientX - left) / width) * count)));
    };
    const end = () => {
        clearTimeout(press.current?.timer);
        press.current = null;
        setSlot(null);
    };
    useEffect(() => () => clearTimeout(press.current?.timer), []);

    const handlers = {
        onPointerDown: (event: ReactPointerEvent) => {
            if (event.pointerType === "mouse" || !event.isPrimary) return;
            end();
            const next = { id: event.pointerId, slot: slotAt(event), shown: false, timer: 0 };
            next.timer = window.setTimeout(() => {
                next.shown = true;
                setSlot(next.slot);
            }, HOLD_MS);
            press.current = next;
        },
        onPointerMove: (event: ReactPointerEvent) => {
            const current = press.current;
            if (!current || event.pointerId !== current.id) return;
            current.slot = slotAt(event);
            if (current.shown) setSlot(current.slot);
        },
        onPointerUp: end,
        onPointerCancel: end,
    };

    return { slot, handlers };
}
