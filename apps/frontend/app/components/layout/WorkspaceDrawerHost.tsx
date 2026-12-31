import { useEffect } from "react";
import { useLocation } from "react-router";
import { useDrawerSwipeOpen } from "../../hooks/ui/use-drawer-swipe-open";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import { useWorkspaceMenuStore } from "../../stores/workspace-menu-store";
import { DeferredMount } from "../shared/DeferredMount";
import { lazyWarm } from "../shared/lazy-named";

const WorkspaceDrawer = lazyWarm(() => import("./WorkspaceDrawer"), "WorkspaceDrawer");

export function WorkspaceDrawerHost() {
    const { open, setOpen } = useWorkspaceMenuStore();
    const { isCompact, isTouch } = useShellMode();
    const { key, pathname } = useLocation();
    useEffect(() => setOpen(false), [key, setOpen]);
    const phone = isCompact && isTouch;
    // Capture is the first dock page: a rightward swipe there opens the drawer instead of going back.
    useDrawerSwipeOpen(phone && pathname === "/");
    const shown = open && phone;
    return (
        <DeferredMount active={shown}>
            <WorkspaceDrawer open={shown} onClose={() => setOpen(false)} />
        </DeferredMount>
    );
}
