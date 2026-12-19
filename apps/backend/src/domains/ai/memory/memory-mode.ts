import { eq } from "drizzle-orm";
import type { MemoryMode } from "@cadence/contracts/memory";
import { users } from "../../../db/schema";
import type { Tx } from "../../../types/db";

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

export async function readMemoryState(tx: Tx, userId: string, share = false): Promise<MemoryState> {
    const base = tx.select({ settings: users.settings }).from(users).where(eq(users.id, userId)).limit(1);
    const [row] = await (share ? base.for("share") : base);
    return memoryStateOf(row?.settings);
}

export const fenceMemoryState = (tx: Tx, userId: string): Promise<MemoryState> => readMemoryState(tx, userId, true);

export async function updateAssistantSettings<T>(
    tx: Tx,
    userId: string,
    mutate: (assistant: Record<string, unknown>, state: MemoryState) => { patch?: Record<string, unknown>; result: T },
): Promise<T> {
    const [row] = await tx
        .select({ settings: users.settings })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1)
        .for("update");
    const settings = (row?.settings ?? {}) as Record<string, unknown>;
    const assistant = (settings.assistant ?? {}) as Record<string, unknown>;
    const { patch, result } = mutate(assistant, memoryStateOf(settings));
    if (patch) {
        await tx
            .update(users)
            .set({
                settings: { ...settings, assistant: { ...assistant, ...patch } } as typeof users.$inferSelect.settings,
            })
            .where(eq(users.id, userId));
    }
    return result;
}
