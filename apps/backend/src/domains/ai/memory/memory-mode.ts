import { storedSettings } from "../../../platform/user-settings";
import { eq } from "drizzle-orm";
import { isLearning, memoryStateOf, planningOn, resolveMode, type MemoryState } from "@cadence/contracts/memory-mode";
import { users } from "../../../db/schema";
import type { Tx } from "../../../types/db";

export { isLearning, memoryStateOf, planningOn, resolveMode, type MemoryState };

export async function readMemoryState(tx: Tx, userId: string, share = false): Promise<MemoryState> {
    return memoryStateOf(await storedSettings(tx, userId, share ? "share" : "none"));
}

export const fenceMemoryState = (tx: Tx, userId: string): Promise<MemoryState> => readMemoryState(tx, userId, true);

export async function updateAssistantSettings<T>(
    tx: Tx,
    userId: string,
    mutate: (assistant: Record<string, unknown>, state: MemoryState) => { patch?: Record<string, unknown>; result: T },
): Promise<T> {
    const settings = ((await storedSettings(tx, userId, "update")) ?? {}) as Record<string, unknown>;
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
