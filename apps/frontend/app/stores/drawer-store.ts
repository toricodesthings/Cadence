import { motionValue, type MotionValue } from "framer-motion";
import { create } from "zustand";

export interface DrawerState {
    open: boolean;
    held: boolean;
    setOpen: (open: boolean) => void;
    // Not reactive: the drawer's 0–1 position, painted by `useDrawerMotion`.
    progress: MotionValue<number>;
    // Elements that slide aside with the drawer.
    pushed: string;
}

export function createDrawerStore(pushed: string) {
    return create<DrawerState>()((set) => ({
        open: false,
        held: false,
        setOpen: (open) => set({ open, held: false }),
        progress: motionValue(0),
        pushed,
    }));
}

export type DrawerStore = ReturnType<typeof createDrawerStore>;
