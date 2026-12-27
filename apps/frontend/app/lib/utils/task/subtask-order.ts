import type { Subtask } from "@cadence/contracts/subtask";

export const byOrder = (subtasks: Subtask[]) => [...subtasks].sort((a, b) => a.orderIndex - b.orderIndex);
