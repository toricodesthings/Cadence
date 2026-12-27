import type { MemoryMode } from "./memory";

export interface MemoryState {
    stored: MemoryMode | null;
    mode: MemoryMode;
    epoch: number;
    notBefore: string | null;
}

export const resolveMode = (stored: MemoryMode | null | undefined): MemoryMode => stored ?? "basic";

export const isLearning = (mode: MemoryMode | null | undefined): mode is "basic" | "full" | null | undefined =>
    mode !== "off";

export const planningOn = (state: Pick<MemoryState, "mode">): boolean => state.mode === "full";

export function memoryStateOf(settings: unknown): MemoryState {
    const assistant = (settings as { assistant?: Record<string, unknown> } | null)?.assistant;
    const raw = assistant?.memoryMode;
    const stored = raw === "off" || raw === "basic" || raw === "full" ? raw : null;
    return {
        stored,
        mode: resolveMode(stored),
        epoch: typeof assistant?.memoryEpoch === "number" ? assistant.memoryEpoch : 0,
        notBefore: typeof assistant?.memoryLearningNotBefore === "string" ? assistant.memoryLearningNotBefore : null,
    };
}
