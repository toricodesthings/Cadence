import { useCallback } from "react";
import { type PanInfo } from "framer-motion";
import { SPRINGS } from "../../lib/constants/motion";
import { useReducedMotionSetting } from "./use-reduced-motion";

const COMMIT_DISTANCE = 64;
const COMMIT_VELOCITY = 340;

export interface UsePeriodSwipeOptions {
    enabled: boolean;
    onCommit: (delta: number) => void;
}

export function usePeriodSwipe({ enabled, onCommit }: UsePeriodSwipeOptions) {
    const reducedMotion = useReducedMotionSetting();

    const handleDragEnd = useCallback(
        (_: unknown, info: PanInfo) => {
            const { x, y } = info.offset;
            if (Math.abs(x) <= Math.abs(y)) return;

            const velocity = info.velocity.x;
            const flicked = Math.abs(velocity) > COMMIT_VELOCITY && Math.sign(velocity) === Math.sign(x);
            if (Math.abs(x) < COMMIT_DISTANCE && !flicked) return;

            onCommit(x < 0 ? 1 : -1);
        },
        [onCommit],
    );

    const drag: "x" | false = enabled ? "x" : false;

    return {
        reducedMotion,
        dragProps: {
            drag,
            dragDirectionLock: true,
            dragMomentum: false,
            dragSnapToOrigin: true,
            dragConstraints: { left: 0, right: 0 },
            dragElastic: reducedMotion ? 0 : 0.24,
            transition: reducedMotion ? { duration: 0 } : SPRINGS.GLIDE,
            onDragEnd: enabled ? handleDragEnd : undefined,
        },
    };
}
