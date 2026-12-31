import { useEffect } from "react";
import { useWorkspaceMenuStore } from "../../stores/workspace-menu-store";
import { ownedElsewhere, settleDirection, trackVelocity } from "./use-column-swipe";
import { drawerProgress } from "./use-drawer-motion";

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
        let g: { x: number; y: number; lock: "x" | "y" | null; lastX: number; lastT: number; velocity: number } | null =
            null;

        const onStart = (event: TouchEvent) => {
            const touch = event.touches[0];
            g = null;
            if (!touch || !claimable(event)) return;
            // iOS starts its own Back from the screen's edge unless the touch is claimed there.
            if (touch.clientX < EDGE && !(event.target as Element).closest("a, button")) event.preventDefault();
            g = {
                x: touch.clientX,
                y: touch.clientY,
                lock: null,
                lastX: touch.clientX,
                lastT: event.timeStamp,
                velocity: 0,
            };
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
        const onEnd = () => {
            const held = g?.lock === "x" ? g : null;
            g = null;
            if (!held) return;
            const open = settleDirection(held.lastX - held.x, held.velocity, drawerWidth()) === -1;
            useWorkspaceMenuStore.setState({ open, held: false });
        };

        document.addEventListener("touchstart", onStart, { passive: false });
        document.addEventListener("touchmove", onMove, { passive: false });
        document.addEventListener("touchend", onEnd);
        document.addEventListener("touchcancel", onEnd);
        return () => {
            delete root.dataset.swipeOpens;
            document.removeEventListener("touchstart", onStart);
            document.removeEventListener("touchmove", onMove);
            document.removeEventListener("touchend", onEnd);
            document.removeEventListener("touchcancel", onEnd);
        };
    }, [enabled]);
}
