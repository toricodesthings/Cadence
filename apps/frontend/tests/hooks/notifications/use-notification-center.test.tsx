import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { useNotificationCenter } from "../../../app/hooks/notifications/use-notification-center";
import { trackUsageEvent } from "../../../app/lib/api/track-event";
import { queryKeys } from "../../../app/lib/api/query-keys";
import { StartupReadyContext } from "../../../app/hooks/core/use-workspace-startup";
import { testQueryClient, withClient } from "../../support/helpers";

const fixture = vi.hoisted(() => {
    const notification = {
        id: "read-toggle",
        kind: "task-due",
        title: "Review plan",
        body: "Due today",
        triggerAt: "2026-09-16T10:00:00Z",
        entityId: "task1",
        route: "/today",
        priority: "high",
        read: false,
    };
    const auth = { authReady: true, isAuthenticated: true, session: { user: { id: "user-1" } } };
    const post = vi.fn(async ({ json }: { json: Record<string, unknown> }) => ({
        ok: true,
        status: 201,
        json: async () => ({
            data: {
                id: "state-1",
                userId: auth.session.user.id,
                firstPresentedAt: null,
                lastPresentedAt: null,
                dismissedAt: null,
                deferredUntil: null,
                actionTaken: null,
                presentationCount: 1,
                createdAt: "2026-10-04T00:00:00Z",
                updatedAt: new Date().toISOString(),
                ...json,
            },
        }),
    }));
    return {
        notification,
        auth,
        empty: [],
        post,
        client: {
            api: {
                settings: {
                    "notification-state": {
                        $get: vi.fn(async () => ({ ok: true, json: async () => ({ data: [] as unknown[] }) })),
                        $post: post,
                    },
                },
            },
        },
    };
});
const reads = vi.hoisted(() => ({ tasks: vi.fn(), habits: vi.fn() }));
vi.mock("../../../app/hooks/tasks/use-tasks", () => ({
    useTasks: (options: unknown) => {
        reads.tasks(options);
        return { data: fixture.empty };
    },
}));
vi.mock("../../../app/hooks/habits/use-habits", () => ({
    useHabitsRange: (options: unknown) => {
        reads.habits(options);
        return { data: fixture.empty };
    },
}));
vi.mock("../../../app/hooks/core/use-settings", () => ({ useSettings: () => ({ data: undefined }) }));
vi.mock("../../../app/hooks/calendar/use-personal-events", () => ({
    usePersonalEvents: () => ({ enabled: true, items: [] }),
}));
vi.mock("../../../app/hooks/auth/use-auth-state", () => ({ useAuthState: () => fixture.auth }));
vi.mock("../../../app/hooks/auth/use-api-client", () => ({ useApiClient: () => fixture.client }));
vi.mock("../../../app/lib/api/track-event", () => ({ trackUsageEvent: vi.fn() }));
vi.mock("../../../app/lib/notifications/reminder-engine", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../../app/lib/notifications/reminder-engine")>()),
    deriveCandidates: () => [{ ...fixture.notification }],
}));

beforeEach(() => {
    vi.clearAllMocks();
    fixture.notification.id = "read-toggle";
    fixture.auth.authReady = true;
    fixture.auth.isAuthenticated = true;
    fixture.auth.session.user.id = "user-1";
});

const stateKey = queryKeys.settings.notificationState("user-1");

it("persists read/unread changes locally, syncs their explicit action, and hydrates server unread state", async () => {
    const client = testQueryClient();
    const { result, unmount } = renderHook(() => useNotificationCenter(), { wrapper: withClient(client) });
    await waitFor(() => expect(client.getQueryState(stateKey)?.status).toBe("success"));
    act(() => result.current.markRead("read-toggle"));
    expect(result.current.unreadCount).toBe(0);
    act(() => result.current.markUnread("read-toggle"));
    expect(result.current.unreadCount).toBe(1);
    expect(result.current.notifications[0].read).toBe(false);
    expect(JSON.parse(localStorage.getItem("cadence_notification_state")!).readIds).not.toContain("read-toggle");
    expect(fixture.post).toHaveBeenCalledWith(
        expect.objectContaining({ json: expect.objectContaining({ triggerId: "read-toggle", actionTaken: "unread" }) }),
    );
    act(() => result.current.markRead("read-toggle"));
    expect(result.current.unreadCount).toBe(0);
    await act(async () => {});
    act(() => client.setQueryData(stateKey, [{ triggerId: "read-toggle", actionTaken: "unread" }]));
    await waitFor(() => expect(result.current.unreadCount).toBe(1));
    unmount();
    client.clear();
});

it("counts a shown reminder once across surfaces, remounts and reloads, and saves nothing", async () => {
    fixture.notification.id = "shown-once";
    const client = testQueryClient();
    const wrapper = withClient(client);
    const hooks = Array.from({ length: 6 }, () => renderHook(() => useNotificationCenter(), { wrapper }));
    await waitFor(() => expect(client.getQueryState(stateKey)?.status).toBe("success"));
    await act(async () => {});
    hooks.forEach((hook) => hook.unmount());
    renderHook(() => useNotificationCenter(), { wrapper }).unmount();

    vi.resetModules();
    const reloaded = await import("../../../app/hooks/notifications/use-notification-center");
    const hook = renderHook(() => reloaded.useNotificationCenter(), { wrapper });
    await act(async () => {});
    expect(hook.result.current.notifications).toHaveLength(1);
    expect(trackUsageEvent).toHaveBeenCalledTimes(1);
    expect(trackUsageEvent).toHaveBeenCalledWith("reminder.presented", { object_type: "task" });
    expect(fixture.client.api.settings["notification-state"].$get).toHaveBeenCalledTimes(1);
    expect(fixture.post).not.toHaveBeenCalled();
    hook.unmount();
    client.clear();
});

it("waits for authentication before reading saved state or counting", async () => {
    fixture.notification.id = "before-auth";
    const client = testQueryClient();
    fixture.auth.authReady = false;
    const hook = renderHook(() => useNotificationCenter(), { wrapper: withClient(client) });
    await act(async () => {});
    expect(trackUsageEvent).not.toHaveBeenCalled();
    expect(fixture.client.api.settings["notification-state"].$get).not.toHaveBeenCalled();
    fixture.auth.authReady = true;
    hook.rerender();
    await waitFor(() => expect(trackUsageEvent).toHaveBeenCalledTimes(1));
    hook.unmount();
    client.clear();
});

it("applies saved state before counting, so a dismissed reminder is not counted", async () => {
    fixture.notification.id = "dismissed-elsewhere";
    fixture.client.api.settings["notification-state"].$get.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ triggerId: "dismissed-elsewhere", dismissedAt: "2026-10-01T00:00:00Z" }] }),
    });
    const client = testQueryClient();
    const hook = renderHook(() => useNotificationCenter(), { wrapper: withClient(client) });
    await waitFor(() => expect(hook.result.current.notifications).toHaveLength(0));
    expect(trackUsageEvent).not.toHaveBeenCalled();
    hook.unmount();
    client.clear();
});

it("keeps the bell's reads out of startup: nothing loads until the workspace reveals", async () => {
    const client = testQueryClient();
    const Client = withClient(client);
    const hook = renderHook(() => useNotificationCenter(), {
        wrapper: ({ children }) => (
            <Client>
                <StartupReadyContext value={false}>{children}</StartupReadyContext>
            </Client>
        ),
    });
    await act(async () => {});
    expect(fixture.client.api.settings["notification-state"].$get).not.toHaveBeenCalled();
    expect(reads.tasks).toHaveBeenCalledWith(expect.objectContaining({ enabled: false }));
    expect(reads.habits).toHaveBeenCalledWith(expect.objectContaining({ enabled: false }));
    hook.unmount();
    client.clear();
});
