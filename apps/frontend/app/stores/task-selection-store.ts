import { create } from "zustand";

interface TaskSelectionState {
    selectedTaskIds: Set<string>;
    toggleTask: (taskId: string) => void;
    clearSelection: () => void;
}

export const useTaskSelectionStore = create<TaskSelectionState>((set) => ({
    selectedTaskIds: new Set<string>(),

    toggleTask: (taskId) =>
        set((state) => {
            const next = new Set(state.selectedTaskIds);
            if (next.has(taskId)) {
                next.delete(taskId);
            } else {
                next.add(taskId);
            }
            return { selectedTaskIds: next };
        }),

    clearSelection: () => set({ selectedTaskIds: new Set<string>() }),
}));
