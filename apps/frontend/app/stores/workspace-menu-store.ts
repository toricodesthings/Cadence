import { create } from "zustand";

export const useWorkspaceMenuStore = create<{ open: boolean; held: boolean; setOpen: (open: boolean) => void }>()(
    (set) => ({
        open: false,
        held: false,
        setOpen: (open) => set({ open, held: false }),
    }),
);
