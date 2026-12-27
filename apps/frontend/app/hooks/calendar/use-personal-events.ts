import { useMemo, useCallback } from "react";
import { queryOptions } from "@tanstack/react-query";
import type { PersonalEvent, SharedEvent, UpdatePersonalEvent } from "@cadence/contracts/personal-event";
import { useSettings, useUpdateSettings } from "../core/use-settings";
import { useAuthedQuery } from "../auth/use-authed-query";
import type { ApiClient } from "../../lib/api/client";
import { unwrapResponse } from "../../lib/api/helpers";
import { queryKeys, STALE_TIMES } from "../../lib/api/query-keys";
import { newRowId } from "../../lib/api/optimistic-id";
import { useCacheMutation } from "../core/use-cache-mutation";
import { toastName, undoWindow } from "../../lib/utils/undo-toast";
import { personalEventCache } from "./personal-event-cache";

const NO_EVENTS: SharedEvent[] = [];
const EDITABLE = new Set<string>([
    "label",
    "monthDay",
    "emoji",
    "notify",
    "startedOn",
    "color",
] satisfies (keyof UpdatePersonalEvent)[]);

export function personalEventsQueryOptions(client: ApiClient) {
    return queryOptions({
        queryKey: queryKeys.personalEvents.all,
        staleTime: STALE_TIMES.EVENTS,
        queryFn: async () => unwrapResponse(await client.api["personal-events"].$get()),
    });
}

export function usePersonalEvents(year: number) {
    const { data: settings } = useSettings();
    const updateSettings = useUpdateSettings();
    const { data, isLoading } = useAuthedQuery(personalEventsQueryOptions);

    const enabled = settings?.calendar?.personalEvents?.enabled ?? true;
    const items = data ?? NO_EVENTS;

    const add = useCacheMutation({
        cache: personalEventCache,
        send: async (client, event: PersonalEvent) =>
            unwrapResponse(
                await client.api["personal-events"].$post(
                    { json: event },
                    { headers: { "Idempotency-Key": event.id } },
                ),
            ),
        edit: (event, queryClient) =>
            personalEventCache.edit(queryClient, (list) => [...list, { ...event, access: "owner", members: [] }]),
        failure: "Couldn't add event",
    });

    const update = useCacheMutation({
        cache: personalEventCache,
        send: async (client, { id, patch }: { id: string; patch: UpdatePersonalEvent }) =>
            unwrapResponse(await client.api["personal-events"][":id"].$patch({ param: { id }, json: patch })),
        edit: ({ id, patch }, queryClient) =>
            personalEventCache.edit(queryClient, (list) => list.map((e) => (e.id === id ? { ...e, ...patch } : e))),
        failure: "Couldn't save event",
    });

    const remove = useCacheMutation({
        cache: personalEventCache,
        send: async (client, { id, label }: { id: string; label: string }) => {
            await undoWindow(toastName(label), { description: "Deleted" });
            return unwrapResponse(await client.api["personal-events"][":id"].$delete({ param: { id } }));
        },
        edit: ({ id }, queryClient) => personalEventCache.edit(queryClient, (list) => list.filter((e) => e.id !== id)),
        failure: "Couldn't delete event",
    });

    const eventsByDate = useMemo(() => {
        const map = new Map<string, SharedEvent[]>();
        if (!enabled) return map;
        for (const event of items) {
            const [mm, dd] = event.monthDay.split("-");
            const dateStr = `${year}-${mm}-${dd}`;
            const existing = map.get(dateStr) ?? [];
            existing.push(event);
            map.set(dateStr, existing);
        }
        return map;
    }, [enabled, items, year]);

    const eventDateSet = useMemo(() => {
        const set = new Set<string>();
        if (!enabled) return set;
        for (const event of items) {
            const [mm, dd] = event.monthDay.split("-");
            set.add(`${year}-${mm}-${dd}`);
        }
        return set;
    }, [enabled, items, year]);

    const getEventsForDate = useCallback(
        (dateStr: string): SharedEvent[] => {
            if (!enabled) return [];
            return eventsByDate.get(dateStr) ?? [];
        },
        [enabled, eventsByDate],
    );

    const addEvent = useCallback(
        (event: Omit<PersonalEvent, "id">) => {
            const newItem: PersonalEvent = { ...event, id: newRowId() };
            add.mutate(newItem);
            return newItem;
        },
        [add],
    );

    const updateEvent = useCallback(
        (id: string, patch: Partial<Omit<PersonalEvent, "id">>) =>
            update.mutate({
                id,
                patch: Object.fromEntries(Object.entries(patch).filter(([field]) => EDITABLE.has(field))),
            }),
        [update],
    );

    const removeEvent = useCallback(
        (id: string) => {
            const removed = items.find((e) => e.id === id);
            if (removed) remove.mutate({ id, label: removed.label });
        },
        [items, remove],
    );

    const setEnabled = useCallback(
        (value: boolean) => {
            updateSettings.mutate({
                calendar: {
                    personalEvents: { enabled: value },
                },
            });
        },
        [updateSettings],
    );

    return {
        enabled,
        items,
        isLoading,
        eventsByDate,
        eventDateSet,
        getEventsForDate,
        hasEvents: items.length > 0,
        addEvent,
        updateEvent,
        removeEvent,
        setEnabled,
    };
}
