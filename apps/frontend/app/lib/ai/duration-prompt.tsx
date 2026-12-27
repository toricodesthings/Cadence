import { toast } from "sonner";
import {
    type DurationAskResult,
    type DurationReport,
    type DurationReportView,
    type MemoryMode,
} from "@cadence/contracts/memory";
import { planningOn, resolveMode } from "@cadence/contracts/memory-mode";
import { relativeReference } from "@cadence/domain/duration-ask";
import { DurationChips } from "../../components/assistant/DurationChips";

export interface DurationApi {
    ask: (taskId: string) => Promise<DurationAskResult>;
    shown: (token: string) => Promise<void>;
    report: (input: DurationReport) => Promise<DurationReportView | null>;
}

export async function offerDuration(
    task: { id: string; title: string },
    memoryMode: MemoryMode | null | undefined,
    api: DurationApi,
    guess: number | null = null,
): Promise<void> {
    if (!planningOn({ mode: resolveMode(memoryMode) })) return;
    try {
        const result = await api.ask(task.id);
        if (!result.ask) return;
        toast.custom(
            (id) => (
                <DurationChips
                    id={id}
                    title={task.title}
                    reference={relativeReference(result.reference, guess)}
                    onShown={() => void api.shown(result.token).catch(() => undefined)}
                    onSave={(value, anchored) =>
                        api.report({
                            taskId: task.id,
                            completedAt: result.completedAt,
                            value,
                            anchored,
                            token: result.token,
                        })
                    }
                />
            ),
            { duration: Infinity },
        );
    } catch {}
}
