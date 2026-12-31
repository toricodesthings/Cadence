import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { planningOn, resolveMode } from "@cadence/contracts/memory-mode";
import type { PlanningOffer } from "@cadence/contracts/planning";
import type { Task } from "@cadence/contracts/task";
import { leaveUntil } from "@cadence/domain/planning-offers";
import { dayOf } from "@cadence/domain/time";
import { useApiClient } from "../auth/use-api-client";
import { useAuthState } from "../auth/use-auth-state";
import { useSettings } from "../core/use-settings";
import { useUpdateTask } from "../tasks/use-update-task";
import { queryKeys } from "../../lib/api/query-keys";
import { unwrapResponse } from "../../lib/api/helpers";
import { toastName, toastUndo } from "../../lib/utils/undo-toast";
import { formatShortDateLabel } from "../../lib/utils/date-format";
import { getUserZone, today } from "../../lib/utils/user-zone";
import { useTaskDetailIntentStore } from "../../stores/task-detail-intent-store";

export const OFFER_LABEL: Record<PlanningOffer, string> = { steps: "Break into steps", later: "Leave for later" };

export interface ShownOffer {
    taskId: string;
    kind: PlanningOffer;
    accept: () => void;
}
export const PlanningOfferContext = createContext<ShownOffer | null>(null);
export const useShownOffer = (taskId: string): ShownOffer | null => {
    const offer = useContext(PlanningOfferContext);
    return offer?.taskId === taskId ? offer : null;
};

function pickOffer(ordered: readonly Task[], eligible: { steps: string[]; later: string[] } | undefined) {
    const task = eligible
        ? ordered.find((t) => eligible.steps.includes(t.id) || eligible.later.includes(t.id))
        : undefined;
    const kind: PlanningOffer | null = task && eligible ? (eligible.steps.includes(task.id) ? "steps" : "later") : null;
    return { task, kind };
}

export function usePlanningOffers(ordered: readonly Task[]) {
    const client = useApiClient();
    const queryClient = useQueryClient();
    const updateTask = useUpdateTask();
    const askForSteps = useTaskDetailIntentStore((s) => s.askForSteps);
    const { authReady, isAuthenticated } = useAuthState();
    const { data: settings } = useSettings();
    const full = planningOn({ mode: resolveMode(settings?.assistant?.memoryMode) });
    const { data } = useQuery({
        queryKey: queryKeys.ai.planningOffers,
        enabled: full && authReady && isAuthenticated,
        staleTime: 60_000,
        retry: false,
        queryFn: async () => {
            const { planningOffersSchema } = await import("@cadence/contracts/planning");
            return planningOffersSchema.parse(await unwrapResponse(await client.api.ai.memory.planning.offers.$get()));
        },
    });

    const report = useCallback(
        async (taskId: string, kind: PlanningOffer, outcome: "chosen" | "declined") => {
            try {
                await unwrapResponse(
                    await client.api.ai.memory.planning.offer.$post({ json: { taskId, kind, outcome } }),
                );
            } catch {}
            void queryClient.invalidateQueries({ queryKey: queryKeys.ai.planningOffers });
        },
        [client, queryClient],
    );

    const eligible = full ? data : undefined;
    const { task, kind } = pickOffer(ordered, eligible);

    const accept = useCallback(() => {
        if (!task || !kind) return;
        if (kind === "steps") {
            askForSteps(task.id);
            return;
        }
        const before = task.notBefore ?? null;
        const until = leaveUntil(
            { waitingReminderDay: task.waitingReminder ? dayOf(task.waitingReminder, getUserZone()) : null },
            today(),
        );
        updateTask.mutate({ id: task.id, notBefore: until });
        toastUndo(toastName(task.title), () => updateTask.mutate({ id: task.id, notBefore: before }), {
            description: `Hidden until ${formatShortDateLabel(until)}`,
        });
        void report(task.id, "later", "chosen");
    }, [askForSteps, kind, report, task, updateTask]);

    const notNow = useCallback(() => {
        if (task && kind) void report(task.id, kind, "declined");
    }, [kind, report, task]);

    const slipping = useMemo(
        () => (eligible ? ordered.filter((t) => eligible.steps.includes(t.id)) : []),
        [eligible, ordered],
    );
    const hideSlipping = useCallback(() => {
        const before = slipping.map((t) => ({ id: t.id, notBefore: t.notBefore ?? null }));
        let until = today();
        for (const t of slipping) {
            until = leaveUntil(
                { waitingReminderDay: t.waitingReminder ? dayOf(t.waitingReminder, getUserZone()) : null },
                today(),
            );
            updateTask.mutate({ id: t.id, notBefore: until });
        }
        toastUndo(`${slipping.length} tasks`, () => before.forEach((b) => updateTask.mutate(b)), {
            description: `Hidden until ${formatShortDateLabel(until)}`,
        });
    }, [slipping, updateTask]);

    return {
        task: task ?? null,
        kind,
        accept,
        notNow,
        slipping: slipping.length >= 2 ? slipping : [],
        hideSlipping,
        shown: task && kind ? ({ taskId: task.id, kind, accept } satisfies ShownOffer) : null,
    };
}

export function PlanningOfferProvider({ shown, children }: { shown: ShownOffer | null; children: ReactNode }) {
    return <PlanningOfferContext.Provider value={shown}>{children}</PlanningOfferContext.Provider>;
}
