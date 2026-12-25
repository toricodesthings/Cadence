import { useRef, useState, type PointerEvent } from "react";

export function usePointerResize({
    width,
    min,
    max,
    direction,
    onResize,
    onRelease,
}: {
    width: number;
    min: number;
    max: number;
    direction: 1 | -1;
    onResize: (width: number) => void;
    onRelease?: () => void;
}) {
    const drag = useRef<{ x: number; width: number } | null>(null);
    const [resizing, setResizing] = useState(false);
    const end = () => {
        if (!drag.current) return;
        drag.current = null;
        setResizing(false);
        onRelease?.();
    };
    return {
        resizing,
        handlers: {
            onPointerDown: (e: PointerEvent<HTMLElement>) => {
                if (e.button !== 0) return;
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                drag.current = { x: e.clientX, width };
                setResizing(true);
            },
            onPointerMove: (e: PointerEvent<HTMLElement>) => {
                if (!drag.current) return;
                const next = drag.current.width + (e.clientX - drag.current.x) * direction;
                onResize(Math.min(max, Math.max(min, next)));
            },
            onPointerUp: end,
            onLostPointerCapture: end,
        },
    };
}
