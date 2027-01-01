import { useThisYear } from "../../lib/utils/user-zone";
import { useMemo, useCallback, useSyncExternalStore, useEffect, useContext } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { NOTIFICATION_BATCH_MAX } from "@cadence/contracts/constants";
import type { NotificationState, UpdateNotificationState } from "@cadence/contracts/notification";
import { useTasks } from "../tasks/use-tasks";
import { useHabitsRange } from "../habits/use-habits";
import { useToday } from "../../lib/utils/user-zone";
import { useSettings } from "../core/use-settings";
import { usePersonalEvents } from "../calendar/use-personal-events";
import { SETTINGS_DEFAULTS } from "../../types/settings";
import { useApiClient } from "../auth/use-api-client";
import { useAuthState } from "../auth/use-auth-state";
import {
    deriveCandidates,
    filterByBehavior,
    applyPresentationRules,
    computeDeferUntil,
    type DeferChoice,
    type NotificationDismissalState,
} from "../../lib/notifications/reminder-engine";
import type { AppNotification, NotificationGroup } from "../../lib/notifications/notification-model";
import { groupNotification, GROUP_ORDER } from "../../lib/notifications/notification-model";
import { trackUsageEvent } from "../../lib/api/track-event";
import { unwrapResponse } from "../../lib/api/helpers";
import { queryKeys, STALE_TIMES } from "../../lib/api/query-keys";
import { createExternalStore } from "../../lib/utils/external-store";
import { StartupReadyContext } from "../core/use-workspace-startup";

const NOTIFICATION_STATE_STORAGE_KEY = "cadence_notification_state";
const COUNTED_MAX = 500;

interface PersistedNotificationState {
    dismissedIds: string[];
    readIds: string[];
    countedIds: string[];
    deferredUntilEntries: Array<[string, string]>;
}

const nothingSaved = (): PersistedNotificationState => ({
    dismissedIds: [],
    readIds: [],
    countedIds: [],
    deferredUntilEntries: [],
});

function readPersistedState(): PersistedNotificationState {
    if (typeof window === "undefined") return nothingSaved();

    try {
        const raw = window.localStorage.getItem(NOTIFICATION_STATE_STORAGE_KEY);
        if (!raw) return nothingSaved();
        const parsed = JSON.parse(raw) as Partial<PersistedNotificationState>;
        return {
            dismissedIds: Array.isArray(parsed.dismissedIds) ? parsed.dismissedIds : [],
            readIds: Array.isArray(parsed.readIds) ? parsed.readIds : [],
            countedIds: Array.isArray(parsed.countedIds) ? parsed.countedIds : [],
            deferredUntilEntries: Array.isArray(parsed.deferredUntilEntries) ? parsed.deferredUntilEntries : [],
        };
    } catch {
        return nothingSaved();
    }
}

export function clearPersistedNotificationState() {
    try {
        window.localStorage.removeItem(NOTIFICATION_STATE_STORAGE_KEY);
    } catch {}
}

function writePersistedState() {
    if (typeof window === "undefined") return;

    try {
        window.localStorage.setItem(
            NOTIFICATION_STATE_STORAGE_KEY,
            JSON.stringify({
                dismissedIds: Array.from(dismissedIds),
                readIds: Array.from(readIds),
                countedIds: Array.from(countedIds).slice(-COUNTED_MAX),
                deferredUntilEntries: Array.from(deferredUntil.entries()),
            } satisfies PersistedNotificationState),
        );
    } catch {}
}

type NotificationAction =
    | { action: Exclude<UpdateNotificationState["action"], "deferred"> }
    | { action: "deferred"; until: string };

function toNotificationRecord(
    notification: AppNotification,
): { objectType: NotificationState["objectType"]; objectId: string; triggerId: string } | null {
    if (!notification.entityId) return null;

    return {
        objectType:
            notification.kind === "habit-reminder"
                ? "habit"
                : notification.kind === "system" || notification.kind === "personal-event"
                  ? "event"
                  : "task",
        objectId: notification.entityId,
        triggerId: notification.id,
    };
}

const rowKey = (row: NotificationState) => `${row.objectId}:${row.triggerId}`;

function withSavedRows(rows: NotificationState[], saved: NotificationState[]) {
    const byKey = new Map(rows.map((row) => [rowKey(row), row]));
    for (const row of saved) {
        const existing = byKey.get(rowKey(row));
        if (!existing || existing.updatedAt <= row.updatedAt) byKey.set(rowKey(row), row);
    }
    return [...byKey.values()];
}

const initialPersistedState = readPersistedState();
const dismissedIds = new Set<string>(initialPersistedState.dismissedIds);
const readIds = new Set<string>(initialPersistedState.readIds);
const countedIds = new Set<string>(initialPersistedState.countedIds);
const deferredUntil = new Map<string, string>(initialPersistedState.deferredUntilEntries);
const versionStore = createExternalStore(0);

function emitChange() {
    writePersistedState();
    versionStore.set(versionStore.get() + 1);
}

const TICK_MS = 60_000;
let clock = new Date();
let watchers = 0;
let ticker: ReturnType<typeof setInterval> | undefined;

function subscribeWithClock(listener: () => void) {
    const unsubscribe = versionStore.subscribe(listener);
    if (watchers++ === 0) {
        clock = new Date();
        ticker = setInterval(() => {
            clock = new Date();
            emitChange();
        }, TICK_MS);
        versionStore.set(versionStore.get() + 1);
    }
    return () => {
        unsubscribe();
        if (--watchers === 0) clearInterval(ticker);
    };
}

export function getDismissalState(): NotificationDismissalState {
    return { dismissedIds, deferredUntil };
}

function mergePersistedRow(row: NotificationState): boolean {
    let changed = false;
    if (row.dismissedAt && !dismissedIds.has(row.triggerId)) {
        dismissedIds.add(row.triggerId);
        changed = true;
    }
    if (row.actionTaken === "read" && !readIds.has(row.triggerId)) {
        readIds.add(row.triggerId);
        changed = true;
    }
    if (row.actionTaken === "unread" && readIds.delete(row.triggerId)) changed = true;
    if (row.deferredUntil && deferredUntil.get(row.triggerId) !== row.deferredUntil) {
        deferredUntil.set(row.triggerId, row.deferredUntil);
        changed = true;
    }
    return changed;
}

export interface GroupedNotifications {
    group: NotificationGroup;
    label: string;
    items: AppNotification[];
}

export function useNotificationCenter() {
    const client = useApiClient();
    const queryClient = useQueryClient();
    const { data: settings } = useSettings();
    const notif = settings?.notifications;
    const prefs = useMemo(() => ({ ...SETTINGS_DEFAULTS.notifications, ...notif }), [notif]);
    const bundleMissedHabits = notif?.bundleMissedRoutinePrompts !== false;
    const { enabled: eventsEnabled, items: eventItems } = usePersonalEvents(useThisYear());
    const notifiedEvents = useMemo(() => (eventsEnabled ? eventItems : []), [eventsEnabled, eventItems]);

    const revealed = useContext(StartupReadyContext);
    const { data: activeTasks } = useTasks({ state: "ACTIVE", enabled: revealed });
    const { data: waitingTasks } = useTasks({ state: "WAITING", enabled: revealed });
    const tasks = useMemo(() => [...(activeTasks ?? []), ...(waitingTasks ?? [])], [activeTasks, waitingTasks]);
    const today = useToday();
    const { data: habits = [] } = useHabitsRange({ start: today, end: today, enabled: revealed });
    const { authReady, isAuthenticated, session } = useAuthState();
    const userId = session?.user.id;
    const stateKey = queryKeys.settings.notificationState(userId);
    const { data: persistedRows = [], isSuccess: stateLoaded } = useQuery({
        queryKey: stateKey,
        enabled: revealed && authReady && isAuthenticated,
        queryFn: async () => {
            const res = await client.api.settings["notification-state"].$get();
            return unwrapResponse(res);
        },
        staleTime: STALE_TIMES.NOTIFICATIONS,
    });

    const version = useSyncExternalStore(subscribeWithClock, versionStore.get, versionStore.get);

    useEffect(() => {
        if (!persistedRows.length) return;

        let changed = false;
        for (const row of persistedRows) {
            if (mergePersistedRow(row)) changed = true;
        }

        if (changed) emitChange();
    }, [persistedRows]);

    const syncActions = useCallback(
        async (selected: AppNotification[], action: NotificationAction) => {
            if (!authReady || !isAuthenticated || !userId) return;
            const at = new Date().toISOString();
            const items = selected.map(toNotificationRecord).filter((record) => record !== null);

            try {
                for (let start = 0; start < items.length; start += NOTIFICATION_BATCH_MAX) {
                    const response = await client.api.settings["notification-state"].$post({
                        json: { ...action, at, items: items.slice(start, start + NOTIFICATION_BATCH_MAX) },
                    });
                    const saved = await unwrapResponse(response);
                    queryClient.setQueryData<NotificationState[]>(
                        queryKeys.settings.notificationState(userId),
                        (rows = []) => withSavedRows(rows, saved),
                    );
                }
            } catch {
                return;
            }
        },
        [client, queryClient, authReady, isAuthenticated, userId],
    );

    const dismissalSnapshot = useMemo(
        () => ({ version, state: getDismissalState(), readIds: new Set(readIds) }),
        [version],
    );

    const allNotifications = useMemo(() => {
        const now = clock;
        const candidates = deriveCandidates(tasks, habits, now, { personalEvents: notifiedEvents, prefs });
        const filtered = filterByBehavior(candidates, now, {
            ...prefs,
            bundleMissedHabits,
            hidden: dismissalSnapshot.state,
        });
        filtered.sort((a, b) => {
            if (a.priority !== b.priority) return a.priority === "high" ? -1 : 1;
            return new Date(b.triggerAt).getTime() - new Date(a.triggerAt).getTime();
        });
        return filtered;
    }, [tasks, habits, notifiedEvents, prefs, bundleMissedHabits, dismissalSnapshot.state]);

    const notifications = useMemo(() => {
        const presented = applyPresentationRules(allNotifications, dismissalSnapshot.state, clock);
        return presented.map((n) => ({ ...n, read: dismissalSnapshot.readIds.has(n.id) }));
    }, [allNotifications, dismissalSnapshot]);

    const grouped = useMemo(() => {
        const now = clock;
        const groups = new Map<NotificationGroup, AppNotification[]>();
        for (const n of notifications) {
            const g = groupNotification(n, now);
            const list = groups.get(g) ?? [];
            list.push(n);
            groups.set(g, list);
        }
        return GROUP_ORDER.filter((g) => groups.has(g)).map((g) => ({
            group: g,
            label: g === "now" ? "Now" : g === "today" ? "Today" : "Earlier",
            items: groups.get(g)!,
        })) satisfies GroupedNotifications[];
    }, [notifications]);

    const unreadCount = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);

    const hasUnread = unreadCount > 0;

    useEffect(() => {
        if (!stateLoaded) return;
        const actedOnIds = new Set(persistedRows.map((row) => row.triggerId));
        const fresh = notifications.filter(({ id }) => !countedIds.has(id) && !actedOnIds.has(id));
        for (const notification of fresh) {
            countedIds.add(notification.id);
            trackUsageEvent("reminder.presented", {
                object_type:
                    notification.kind === "habit-reminder"
                        ? "habit"
                        : notification.kind === "system"
                          ? "event"
                          : "task",
            });
        }
        if (fresh.length) writePersistedState();
    }, [notifications, stateLoaded, persistedRows]);

    const setRead = useCallback(
        (id: string, read: boolean) => {
            if (read) readIds.add(id);
            else readIds.delete(id);
            emitChange();
            void syncActions(
                notifications.filter((item) => item.id === id),
                { action: read ? "read" : "unread" },
            );
        },
        [notifications, syncActions],
    );

    const markRead = useCallback((id: string) => setRead(id, true), [setRead]);
    const markUnread = useCallback((id: string) => setRead(id, false), [setRead]);

    const markAllRead = useCallback(() => {
        for (const n of notifications) readIds.add(n.id);
        emitChange();
        void syncActions(notifications, { action: "read" });
    }, [notifications, syncActions]);

    const dismissMany = useCallback(
        (ids: string[]) => {
            const selected = notifications.filter((notification) => ids.includes(notification.id));
            for (const notification of selected) {
                trackUsageEvent("reminder.dismissed");
                dismissedIds.add(notification.id);
            }
            emitChange();
            void syncActions(selected, { action: "dismissed" });
        },
        [notifications, syncActions],
    );

    const dismiss = useCallback((id: string) => dismissMany([id]), [dismissMany]);

    const defer = useCallback(
        (id: string, choice: DeferChoice) => {
            trackUsageEvent("reminder.deferred", { outcome: choice });
            const until = computeDeferUntil(choice, new Date(), prefs);
            deferredUntil.set(id, until);
            emitChange();
            void syncActions(
                notifications.filter((item) => item.id === id),
                { action: "deferred", until },
            );
        },
        [notifications, syncActions, prefs],
    );

    return {
        notifications,
        grouped,
        unreadCount,
        hasUnread,
        markRead,
        markUnread,
        markAllRead,
        dismiss,
        dismissMany,
        defer,
        allNotifications,
    };
}
