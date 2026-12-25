import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useOfflineWindow } from "../../../app/hooks/core/use-offline-window";
import { setUserZone } from "../../../app/lib/utils/user-zone";
import { testQueryClient, withClient } from "../../support/helpers";
import { StartupReadyContext } from "../../../app/hooks/core/use-workspace-startup";
import type { ReactNode } from "react";

const { client, read, options } = vi.hoisted(() => {
    const read = vi.fn<() => Promise<unknown>>();
    return {
        client: {
            api: {
                tasks: {
                    batch: {
                        $get: async (input: { query: { queries: string } }) => {
                            await read();
                            return Response.json({
                                data: { tasks: [], lists: JSON.parse(input.query.queries).map(() => []) },
                            });
                        },
                    },
                },
            },
        },
        read,
        options: (domain: string, filters?: unknown) => ({
            queryKey: [domain, filters ?? null],
            queryFn: () => read(),
        }),
    };
});
vi.mock("../../../app/hooks/auth/use-api-client", () => ({ useApiClient: () => client }));
vi.mock("../../../app/hooks/core/use-settings", () => ({
    useSettings: () => ({ data: { dateTime: { weekStart: "Monday" } } }),
}));
vi.mock("../../../app/hooks/tasks/use-tasks", () => ({
    tasksQueryOptions: (_client: unknown, filters: unknown) => options("tasks", filters),
}));
vi.mock("../../../app/hooks/habits/use-habits", () => ({
    habitsRangeQueryOptions: (_client: unknown, filters: unknown) => options("habits", filters),
}));
vi.mock("../../../app/hooks/inbox/use-inbox", () => ({ inboxQueryOptions: () => options("inbox") }));
vi.mock("../../../app/hooks/projects/use-projects", () => ({ projectsQueryOptions: () => options("projects") }));
vi.mock("../../../app/hooks/tags/use-tags", () => ({ tagsQueryOptions: () => options("tags") }));

let pending: ReturnType<typeof Promise.withResolvers<unknown>>[];
let visible: boolean;
let online: boolean;

beforeEach(() => {
    visible = online = true;
    pending = [];
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => (visible ? "visible" : "hidden"));
    vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
    read.mockReset().mockImplementation(() => {
        const request = Promise.withResolvers<unknown>();
        pending.push(request);
        return request.promise;
    });
});

function setup() {
    const queryClient = testQueryClient();
    return { queryClient, ...renderHook(useOfflineWindow, { wrapper: withClient(queryClient) }) };
}

describe("offline window background requests", () => {
    it("waits for the shared startup commit before warming", async () => {
        const queryClient = testQueryClient();
        const Client = withClient(queryClient);
        const { unmount } = renderHook(useOfflineWindow, {
            wrapper: ({ children }: { children: ReactNode }) => (
                <Client>
                    <StartupReadyContext value={false}>{children}</StartupReadyContext>
                </Client>
            ),
        });
        await act(async () => {});
        expect(read).not.toHaveBeenCalled();
        unmount();
        queryClient.clear();
    });
    it("pauses queued warming while an active foreground query is fetching", async () => {
        const { queryClient, unmount } = setup();
        await waitFor(() => expect(read).toHaveBeenCalledTimes(3));
        const foreground = Promise.withResolvers<unknown>();
        const { QueryObserver } = await import("@tanstack/react-query");
        const observer = new QueryObserver(queryClient, {
            queryKey: ["foreground"],
            queryFn: () => foreground.promise,
        });
        const stop = observer.subscribe(() => {});
        await act(async () => pending.forEach((request) => request.resolve([])));
        expect(read).toHaveBeenCalledTimes(3);
        read.mockResolvedValue([]);
        await act(async () => foreground.resolve("ready"));
        await waitFor(() => expect(read.mock.calls.length).toBeGreaterThan(3));
        stop();
        unmount();
        queryClient.clear();
    });
    it("bounds the initial load and warms the rest as requests finish, keeping fresh data cached", async () => {
        const { queryClient, unmount } = setup();
        await waitFor(() => expect(read).toHaveBeenCalledTimes(3));
        act(() => {
            window.dispatchEvent(new Event("online"));
            document.dispatchEvent(new Event("visibilitychange"));
        });
        expect(read).toHaveBeenCalledTimes(3);

        await act(async () => pending[0].resolve([]));
        await waitFor(() => expect(read).toHaveBeenCalledTimes(4));
        expect(queryClient.isFetching()).toBe(3);

        read.mockResolvedValue([]);
        await act(async () => pending.slice(1).forEach((request) => request.resolve([])));
        await waitFor(() => expect(queryClient.isFetching()).toBe(0));
        expect(queryClient.getQueryCache().getAll().length).toBeGreaterThan(10);
        const calls = read.mock.calls.length;
        await act(async () => document.dispatchEvent(new Event("visibilitychange")));
        expect(read).toHaveBeenCalledTimes(calls);
        unmount();
        queryClient.clear();
    });

    it("stops queued requests while hidden or offline, and finishes warming when visible and online", async () => {
        const { queryClient, unmount } = setup();
        await waitFor(() => expect(read).toHaveBeenCalledTimes(3));
        visible = false;
        await act(async () => pending.forEach((request) => request.resolve([])));
        await waitFor(() => expect(queryClient.isFetching()).toBe(0));
        expect(read).toHaveBeenCalledTimes(3);

        visible = true;
        online = false;
        await act(async () => document.dispatchEvent(new Event("visibilitychange")));
        expect(read).toHaveBeenCalledTimes(3);

        online = true;
        read.mockResolvedValue([]);
        await act(async () => window.dispatchEvent(new Event("online")));
        await waitFor(() => expect(queryClient.isFetching()).toBe(0));
        expect(read.mock.calls.length).toBeGreaterThan(10);
        unmount();
        queryClient.clear();
    });

    it("never warms on a timer: a window in the tray must let the database sleep", async () => {
        const setInterval = vi.spyOn(window, "setInterval");
        const { queryClient, unmount } = setup();
        await waitFor(() => expect(read).toHaveBeenCalled());
        expect(setInterval.mock.calls.filter(([, ms]) => (ms ?? 0) >= 60_000)).toEqual([]);
        unmount();
        queryClient.clear();
    });

    it("does not start the rest of an account's requests after its workspace unmounts", async () => {
        const { queryClient, unmount } = setup();
        await waitFor(() => expect(read).toHaveBeenCalledTimes(3));
        unmount();
        await act(async () => pending.forEach((request) => request.resolve([])));
        await waitFor(() => expect(queryClient.isFetching()).toBe(0));
        expect(read).toHaveBeenCalledTimes(3);
        queryClient.clear();
    });

    it("warms windows from today in the user's zone, keyed by LocalDates only", async () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date("2026-03-26T03:00:00Z"));
        setUserZone("America/Toronto");
        read.mockResolvedValue([]);
        const { queryClient, unmount } = setup();
        await waitFor(() => expect(queryClient.isFetching()).toBe(0));
        await waitFor(() => expect(queryClient.getQueryCache().getAll().length).toBeGreaterThan(10));
        const keys = queryClient
            .getQueryCache()
            .getAll()
            .map((q) => q.queryKey as [string, Record<string, unknown> | null]);
        const filters = (domain: string) => keys.filter(([d]) => d === domain).map(([, f]) => f);
        expect(filters("tasks")).toContainEqual({ state: "ACTIVE", effectiveOnOrBeforeDate: "2026-03-25" });
        expect(filters("tasks")).toContainEqual({ state: "ACTIVE", range: { from: "2026-03-23", to: "2026-03-29" } });
        expect(filters("habits")).toContainEqual({ start: "2026-03-25", end: "2026-03-25" });
        expect(filters("habits")).toContainEqual({ start: "2026-02-23", end: "2026-04-01" });
        expect(filters("habits")).toContainEqual({ start: "2026-03-01", end: "2026-03-31" });
        // Tomorrow's Today keys, so a saved workspace still covers the first screen the next morning.
        expect(filters("tasks")).toContainEqual({ state: "ACTIVE", effectiveOnOrBeforeDate: "2026-03-26" });
        expect(filters("habits")).toContainEqual({ start: "2026-03-26", end: "2026-03-26" });
        expect(filters("tasks")).toContainEqual({ range: { from: "2026-03-26", to: "2026-03-26" } });
        expect(JSON.stringify(filters("habits"))).not.toMatch(/timezone|T\d\d:/);
        unmount();
        queryClient.clear();
        vi.useRealTimers();
    });
});
