import { useState } from "react";
import { ChevronLeft, Search, SquarePen, X } from "lucide-react";
import { MobileSearchSkeleton } from "../command-palette/search-skeletons";
import { QuickAddSkeleton } from "../quick-add/QuickAddSkeleton";
import { DeferredMount } from "../shared/DeferredMount";
import { lazyWarm } from "../shared/lazy-named";
import { Drawer, DrawerTitle } from "../primitives/Drawer";
import { useWorkspaceMenu } from "./WorkspaceMenuSheet";

const MobileSearchSheet = lazyWarm(
    () => import("../command-palette/MobileSearchSheet"),
    "MobileSearchSheet",
    MobileSearchSkeleton,
);
const QuickAddSurface = lazyWarm(() => import("../quick-add/QuickAddSurface"), "QuickAddSurface", QuickAddSkeleton);

const ROUND = "mobile-icon-button glass-button shrink-0 rounded-full bg-twilight-surface/70";

function DrawerBar() {
    const [searching, setSearching] = useState(false);
    const [adding, setAdding] = useState(false);
    return (
        <div className="absolute inset-x-0 bottom-0 flex items-center gap-3 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            <button
                type="button"
                onClick={() => setSearching(true)}
                aria-haspopup="dialog"
                className="glass glass-edge relative flex h-12 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-full px-4 text-base text-twilight-text-soft press"
            >
                <Search size={18} aria-hidden="true" />
                Search
            </button>
            <button
                type="button"
                onClick={() => setAdding(true)}
                aria-label="Add"
                aria-haspopup="dialog"
                className="flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-full accent-fill press"
            >
                <SquarePen size={20} aria-hidden="true" />
            </button>
            <DeferredMount active={searching}>
                <MobileSearchSheet open={searching} onOpenChange={setSearching} />
            </DeferredMount>
            <DeferredMount active={adding}>
                <QuickAddSurface open={adding} onOpenChange={setAdding} initialTab="task" />
            </DeferredMount>
        </div>
    );
}

export function WorkspaceDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
    const menu = useWorkspaceMenu(onClose, true);
    return (
        <Drawer open={open} onClose={menu.close}>
            <header className="flex min-h-16 shrink-0 items-center gap-2 px-4">
                {menu.back ? (
                    <button type="button" onClick={menu.back} aria-label="Back to workspace" className={ROUND}>
                        <ChevronLeft size={22} aria-hidden="true" />
                    </button>
                ) : null}
                <DrawerTitle
                    data-sheet-heading
                    tabIndex={-1}
                    className="min-w-0 flex-1 truncate px-1 font-display text-2xl font-semibold text-twilight-text"
                >
                    {menu.title}
                </DrawerTitle>
                <button type="button" onClick={menu.close} aria-label="Close Workspace" className={ROUND}>
                    <X size={20} aria-hidden="true" />
                </button>
            </header>
            <div className="scrollbar-none min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-3 pb-[calc(5.5rem+env(safe-area-inset-bottom))] [mask-image:linear-gradient(to_bottom,transparent,black_0.75rem,black_calc(100%-6rem),transparent_calc(100%-2rem))]">
                {menu.body}
            </div>
            <DrawerBar />
        </Drawer>
    );
}
