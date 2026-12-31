import { useContext, useEffect } from "react";
import { StartupReadyContext } from "./use-workspace-startup";
import { getWalSnapshot, subscribeWal } from "../../lib/api/offline-wal";
import { useQueryClient, type QueryExecuteOptions } from "@tanstack/react-query";
import { addDays, monthRange } from "@cadence/domain/time";
import { useApiClient } from "../auth/use-api-client";
import { useSettings } from "./use-settings";
import { STALE_TIMES } from "../../lib/api/query-keys";
import { prefetchTaskBatch } from "../../lib/api/task-batch";
import { habitsRangeQueryOptions } from "../habits/use-habits";
import { tasksQueryOptions } from "../tasks/use-tasks";
import { inboxQueryOptions } from "../inbox/use-inbox";
import { projectsQueryOptions } from "../projects/use-projects";
import { tagsQueryOptions } from "../tags/use-tags";
import { getWeekDateRange, getWeekDays, WEEK_START_INDEX } from "../../lib/utils/date-format";
import { today as getToday } from "../../lib/utils/user-zone";

const PREFETCH_CONCURRENCY = 3;
const FAILED_READ_COOLDOWN_MS = 5 * 60_000;
const rangeOf = ({ start, end }: { start: string; end: string }) => ({ from: start, to: end });

export function useOfflineWindow() {
    const startupReady = useContext(StartupReadyContext);
    const queryClient = useQueryClient();
    const client = useApiClient();
    const { data: settings } = useSettings();
    const weekStart = settings?.dateTime?.weekStart;

    useEffect(() => {
        if (!weekStart || !startupReady) return;
        let stopped = false;
        const controller = new AbortController();
        let warming = false;
        const canWarm = () =>
            !stopped &&
            navigator.onLine &&
            document.visibilityState === "visible" &&
            !queryClient
                .getQueryCache()
                .getAll()
                .some((q) => q.isActive() && q.state.fetchStatus === "fetching") &&
            !getWalSnapshot().some((entry) => entry.status !== "failed");
        const run = () => {
            if (warming || !canWarm()) return;
            const today = getToday();
            const weeks = [-7, 0, 7, 14, 21].map((days) => addDays(today, days));
            const routineWeeks = weeks.map((day) => getWeekDays(day, WEEK_START_INDEX[weekStart]));
            const taskFilters: Parameters<typeof prefetchTaskBatch>[2] = [
                { state: "ACTIVE" },
                { state: "WAITING" },
                { state: "ACTIVE", effectiveOnOrBeforeDate: today },
                { state: "ACTIVE", effectiveOnOrBeforeDate: addDays(today, 1) },
                { state: "ACTIVE", hasNoProject: true, hasNoDate: true },
                ...weeks.map((day) => ({ state: "ACTIVE" as const, range: rangeOf(getWeekDateRange(day)) })),
            ];
            const queries = [
                // Today's first screen for tomorrow too, so opening the next day needs no request.
                habitsRangeQueryOptions(client, { start: today, end: today }),
                habitsRangeQueryOptions(client, { start: addDays(today, 1), end: addDays(today, 1) }),
                habitsRangeQueryOptions(client, { start: addDays(today, -30), end: addDays(today, 7) }),
                ...weeks.map((day) => habitsRangeQueryOptions(client, getWeekDateRange(day))),
                ...routineWeeks.map((days) => habitsRangeQueryOptions(client, { start: days[0], end: days[6] })),
                habitsRangeQueryOptions(client, monthRange(today)),
                tasksQueryOptions(client, { range: { from: addDays(today, 1), to: addDays(today, 1) } }),
                inboxQueryOptions(client),
                projectsQueryOptions(client),
                tagsQueryOptions(client),
            ];
            const pending = [
                () => prefetchTaskBatch(client, queryClient, taskFilters, controller.signal),
                ...(queries as unknown as QueryExecuteOptions[]).map((query) => () => {
                    const failedAt = queryClient.getQueryState(query.queryKey)?.errorUpdatedAt ?? 0;
                    if (Date.now() - failedAt < FAILED_READ_COOLDOWN_MS) return Promise.resolve();
                    return queryClient
                        .query({ ...query, staleTime: STALE_TIMES.OFFLINE_WINDOW })
                        .catch(() => undefined);
                }),
            ].values();
            const warm = async () => {
                while (canWarm()) {
                    const next = pending.next();
                    if (next.done) return;
                    await next.value();
                }
            };
            warming = true;
            void Promise.all(Array.from({ length: PREFETCH_CONCURRENCY }, warm)).finally(() => {
                warming = false;
            });
        };

        run();
        document.addEventListener("visibilitychange", run);
        window.addEventListener("online", run);
        const unsubscribe = queryClient.getQueryCache().subscribe(() => {
            queueMicrotask(run);
        });
        const unsubscribeWal = subscribeWal(run);
        return () => {
            stopped = true;
            controller.abort();
            document.removeEventListener("visibilitychange", run);
            window.removeEventListener("online", run);
            unsubscribe();
            unsubscribeWal();
        };
    }, [client, queryClient, weekStart, startupReady]);
}
