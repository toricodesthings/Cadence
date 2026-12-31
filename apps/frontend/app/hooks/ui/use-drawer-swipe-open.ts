import { useEffect } from "react";
import { useWorkspaceMenuStore } from "../../stores/workspace-menu-store";
import { ownedElsewhere, settleDirection, trackVelocity } from "./use-column-swipe";
import { drawerProgress, releaseSpeed } from "./use-drawer-motion";

const SLOP = 8;
const DIRECTION_RATIO = 1.2;
const EDGE = 20;

const drawerWidth = () => Math.min(window.innerWidth - 56, 352);

function claimable(event: TouchEvent) {
    if (event.touches.length !== 1 || !(event.target instanceof Element)) return false;
    if (document.querySelector("[role=dialog], [role=menu]")) return false;
    return !ownedElsewhere(event.target, document.body);
}

export function useDrawerSwipeOpen(enabled: boolean) {
    useEffect(() => {
        if (!enabled) return;
        const root = document.documentElement;
        root.dataset.swipeOpens = "";
        let g: {
            id: number;
            target: EventTarget;
            x: number;
            y: number;
            lock: "x" | "y" | null;
            lastX: number;
            lastT: number;
            velocity: number;
        } | null = null;

        const finish = (idleMs: number) => {
            const ended = g;
            g = null;
            if (!ended) return;
            ended.target.removeEventListener("touchend", onEnd);
            ended.target.removeEventListener("touchcancel", onEnd);
            if (ended.lock !== "x") return;
            const width = drawerWidth();
            const open = settleDirection(ended.lastX - ended.x, ended.velocity, width) === -1;
            releaseSpeed(ended.velocity, idleMs, width);
            useWorkspaceMenuStore.setState({ open, held: false });
        };
        const onEnd = (event: Event) => {
            const { touches, timeStamp } = event as TouchEvent;
            if (!g || Array.from(touches).some((touch) => touch.identifier === g?.id)) return;
            finish(timeStamp - g.lastT);
        };
        const onStart = (event: TouchEvent) => {
            const touch = event.touches[0];
            // A second finger leaves the drag alone; a lone new one means the old drag's end was lost.
            if (g && event.touches.length > 1) return;
            finish(0);
            if (!touch || !claimable(event)) return;
            const target = event.target as Element;
            // iOS starts its own Back from the screen's edge unless the touch is claimed there.
            if (touch.clientX < EDGE && !target.closest("a, button")) event.preventDefault();
            g = {
                id: touch.identifier,
                target,
                x: touch.clientX,
                y: touch.clientY,
                lock: null,
                lastX: touch.clientX,
                lastT: event.timeStamp,
                velocity: 0,
            };
            // On the target too: a touch whose element leaves the page no longer reaches the document.
            target.addEventListener("touchend", onEnd);
            target.addEventListener("touchcancel", onEnd);
        };
        const onMove = (event: TouchEvent) => {
            const touch = event.touches[0];
            if (!g || !touch || g.lock === "y" || (!g.lock && event.defaultPrevented)) return;
            const dx = touch.clientX - g.x;
            const dy = touch.clientY - g.y;
            if (!g.lock) {
                if (Math.hypot(dx, dy) < SLOP) return;
                g.lock = dx > Math.abs(dy) * DIRECTION_RATIO ? "x" : "y";
                if (g.lock === "y") return;
                useWorkspaceMenuStore.setState({ open: true, held: true });
            }
            event.preventDefault();
            trackVelocity(g, touch.clientX, event.timeStamp);
            drawerProgress.set(Math.min(1, Math.max(0, dx / drawerWidth())));
        };

        document.addEventListener("touchstart", onStart, { passive: false });
        document.addEventListener("touchmove", onMove, { passive: false });
        return () => {
            delete root.dataset.swipeOpens;
            document.removeEventListener("touchstart", onStart);
            document.removeEventListener("touchmove", onMove);
            finish(0);
        };
    }, [enabled]);
}
