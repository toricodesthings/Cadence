import { useEffect } from "react";
import { useWorkspaceMenuStore } from "../../stores/workspace-menu-store";
import { ownedElsewhere, settleDirection, trackVelocity } from "./use-column-swipe";
import { releaseSpeed } from "./use-drawer-motion";
import type { DrawerStore } from "../../stores/drawer-store";

const SLOP = 8;
const DIRECTION_RATIO = 1.2;
const EDGE = 20;

const drawerWidth = () => Math.min(window.innerWidth - 56, 352);

// A dialog or menu over the scope owns the touch; the dialog the scope sits in does not.
function claimable(event: TouchEvent, scope: HTMLElement) {
    if (event.touches.length !== 1 || !(event.target instanceof Element)) return false;
    if (!scope.contains(event.target)) return false;
    const covers = [...document.querySelectorAll("[role=dialog], [role=menu]")].some((layer) => !layer.contains(scope));
    return !covers && !ownedElsewhere(event.target, scope);
}

export function useDrawerSwipeOpen(
    enabled: boolean,
    store: DrawerStore = useWorkspaceMenuStore,
    scope: HTMLElement | null = null,
) {
    useEffect(() => {
        if (!enabled) return;
        const root = document.documentElement;
        // Only the Workspace drawer takes a swipe over from the first board column.
        if (!scope) root.dataset.swipeOpens = "";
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
            store.setState({ open, held: false });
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
            if (!touch || !claimable(event, scope ?? document.body)) return;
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
                store.setState({ open: true, held: true });
            }
            event.preventDefault();
            trackVelocity(g, touch.clientX, event.timeStamp);
            store.getState().progress.set(Math.min(1, Math.max(0, dx / drawerWidth())));
        };

        // Inside a modal, Radix's scroll lock blocks moves at the document, so listen on the scope first.
        const host = scope ?? document.documentElement;
        host.addEventListener("touchstart", onStart, { passive: false });
        host.addEventListener("touchmove", onMove, { passive: false });
        return () => {
            if (!scope) delete root.dataset.swipeOpens;
            host.removeEventListener("touchstart", onStart);
            host.removeEventListener("touchmove", onMove);
            finish(0);
        };
    }, [enabled, store, scope]);
}
