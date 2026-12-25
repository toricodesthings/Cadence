import { useShallow } from "zustand/react/shallow";
import { useEffect, useState, useCallback } from "react";
import { useLocation } from "react-router";
import { AnimatePresence, motion } from "framer-motion";
import { IconRail } from "./IconRail";
import { SidebarPanel } from "./SidebarPanel";
import { useSidebarStore } from "../../stores/sidebar-store";
import { useNavPanel } from "../../hooks/ui/use-nav-panel";
import type { ShellMode } from "../../hooks/ui/use-shell-mode";

const SIDEBAR_MIN_WIDTH = 220;
const SIDEBAR_MAX_WIDTH = 480;

function showsPersistentPanel(pathname: string) {
    return !["/schedule", "/routines", "/events"].includes(pathname);
}

function isPanelOpen(panel: ReturnType<typeof useNavPanel>, persistent: boolean) {
    return panel.overlay ? panel.open : persistent && panel.open;
}

// The store is written on release; this is what shows meanwhile.
function useDragWidth(width: number) {
    const [dragWidth, setDragWidth] = useState<number | null>(null);
    return { dragWidth, setDragWidth, shownWidth: dragWidth ?? width };
}

export function Sidebar({
    mode,
    onSearchOpen,
    onQuickAddOpen,
}: {
    mode: ShellMode;
    onSearchOpen?: () => void;
    onQuickAddOpen?: () => void;
}) {
    const location = useLocation();
    const { width, setWidth, setDrawerOpen } = useSidebarStore(
        useShallow((state) => ({ width: state.width, setWidth: state.setWidth, setDrawerOpen: state.setDrawerOpen })),
    );
    const panel = useNavPanel();
    const [isResizing, setIsResizing] = useState(false);
    const { dragWidth, setDragWidth, shownWidth } = useDragWidth(width);
    const showPersistentPanel = showsPersistentPanel(location.pathname);
    const sidebarMotionTransition = isResizing ? { duration: 0 } : { duration: 0.26, ease: [0.16, 1, 0.3, 1] as const };

    const { toggle, close } = panel;
    const drawerOpen = panel.overlay && panel.open;
    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "[") {
                e.preventDefault();
                toggle();
            } else if (drawerOpen && e.key === "Escape" && !e.defaultPrevented) {
                close();
            }
        };
        window.addEventListener("keydown", handler);
        return () => window.removeEventListener("keydown", handler);
    }, [toggle, close, drawerOpen]);
    useEffect(() => {
        setDrawerOpen(false);
    }, [location.pathname, location.search, setDrawerOpen]);

    const startResizing = useCallback((e: React.MouseEvent) => {
        setIsResizing(true);
        e.preventDefault();
    }, []);

    const stopResizing = useCallback(() => {
        setIsResizing(false);
        if (dragWidth !== null) setWidth(dragWidth);
        setDragWidth(null);
    }, [dragWidth, setDragWidth, setWidth]);

    const resize = useCallback(
        (e: MouseEvent) => {
            if (isResizing) {
                const newWidth = e.clientX - 60;
                if (newWidth >= SIDEBAR_MIN_WIDTH && newWidth <= SIDEBAR_MAX_WIDTH) {
                    setDragWidth(newWidth);
                }
            }
        },
        [isResizing, setDragWidth],
    );

    useEffect(() => {
        if (isResizing) {
            window.addEventListener("mousemove", resize);
            window.addEventListener("mouseup", stopResizing);
            document.body.style.cursor = "col-resize";
            document.body.style.userSelect = "none";
        } else {
            window.removeEventListener("mousemove", resize);
            window.removeEventListener("mouseup", stopResizing);
            document.body.style.cursor = "";
            document.body.style.userSelect = "";
        }
        return () => {
            window.removeEventListener("mousemove", resize);
            window.removeEventListener("mouseup", stopResizing);
            document.body.style.cursor = "";
            document.body.style.userSelect = "";
        };
    }, [isResizing, resize, stopResizing]);

    if (mode === "phone" || mode === "tablet") return null;

    const panelOpen = isPanelOpen(panel, showPersistentPanel);

    return (
        <aside
            className={`${drawerOpen ? "layer-floating-bar" : "layer-shell-base"} relative flex h-full shrink-0`}
            aria-label="Application navigation"
        >
            <IconRail onSearchOpen={onSearchOpen} onQuickAddOpen={onQuickAddOpen} />
            {drawerOpen ? (
                <div className="fixed inset-y-0 left-[60px] right-0" onClick={close} aria-hidden="true" />
            ) : null}
            <AnimatePresence initial={false}>
                {panelOpen && (
                    <motion.div
                        id="sidebar-panel"
                        key="sidebar-panel"
                        initial={{ width: 0 }}
                        animate={{ width: Math.max(SIDEBAR_MIN_WIDTH, shownWidth) }}
                        exit={{ width: 0 }}
                        transition={sidebarMotionTransition}
                        style={{ overflow: "hidden", willChange: "width" }}
                        className={
                            panel.overlay
                                ? "glass-surface absolute left-full top-0 h-full border-r border-twilight-border shadow-2xl shadow-black/40"
                                : "relative shrink-0 group/sidebar"
                        }
                    >
                        <motion.div
                            initial={{ x: -32, opacity: 0 }}
                            animate={{ x: 0, opacity: 1 }}
                            exit={{ x: -24, opacity: 0 }}
                            transition={sidebarMotionTransition}
                            className="relative h-full w-full"
                            style={{ willChange: "transform, opacity" }}
                        >
                            <SidebarPanel onSearchOpen={onSearchOpen} />

                            <div
                                role="separator"
                                aria-orientation="vertical"
                                aria-label="Resize sidebar"
                                aria-valuenow={shownWidth}
                                aria-valuemin={SIDEBAR_MIN_WIDTH}
                                aria-valuemax={SIDEBAR_MAX_WIDTH}
                                tabIndex={0}
                                onMouseDown={startResizing}
                                onKeyDown={(e) => {
                                    if (e.key === "ArrowLeft") {
                                        e.preventDefault();
                                        setWidth(Math.max(SIDEBAR_MIN_WIDTH, width - 16));
                                    } else if (e.key === "ArrowRight") {
                                        e.preventDefault();
                                        setWidth(Math.min(SIDEBAR_MAX_WIDTH, width + 16));
                                    }
                                }}
                                className={`
                                    focus-inset absolute top-0 right-0 h-full w-1 cursor-col-resize z-50
                                    transition-colors duration-200
                                    ${isResizing ? "bg-accent-primary/40" : "hover:bg-accent-primary/20"}
                                `}
                            />
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </aside>
    );
}
