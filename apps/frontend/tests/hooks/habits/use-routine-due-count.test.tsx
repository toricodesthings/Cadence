import { renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { useRoutineDueCount } from "../../../app/hooks/habits/use-routine-due-count";

const state = vi.hoisted(() => ({
    enabled: true,
    routines: [] as { logs?: { targetDate: string; status: string }[] }[],
    weekly: vi.fn(),
}));
vi.mock("../../../app/hooks/habits/use-habits", () => ({
    useHabitsRange: (args: unknown) => {
        state.weekly(args);
        return { data: state.routines };
    },
}));
vi.mock("../../../app/hooks/core/use-settings", () => ({
    useSettings: () => ({ data: { notifications: { showHabitNavDueCount: state.enabled } } }),
}));
vi.mock("../../../app/lib/utils/user-zone", () => ({ useToday: () => "2026-09-23", getUserZone: () => "UTC" }));
vi.mock("../../../app/hooks/auth/use-auth-state", () => ({ useAuthState: () => ({ session: null }) }));
beforeEach(() => {
    state.enabled = true;
    state.routines = [];
    vi.clearAllMocks();
});

it("counts scheduled pending routines today, excluding yesterday and unscheduled routines", () => {
    state.routines = [
        { logs: [{ targetDate: "2026-09-23", status: "PENDING" }] },
        { logs: [{ targetDate: "2026-09-22", status: "PENDING" }] },
        { logs: [{ targetDate: "2026-09-23", status: "COMPLETED" }] },
        { logs: [{ targetDate: "2026-09-23", status: "SKIPPED" }] },
        { logs: [] },
    ];
    const { result } = renderHook(useRoutineDueCount);
    expect(result.current).toBe(1);
    expect(state.weekly).toHaveBeenCalledWith({ start: "2026-09-23", end: "2026-09-23", enabled: true });
});

it("counts nothing and stops reading when the nav count is off", () => {
    state.enabled = false;
    state.routines = [{ logs: [{ targetDate: "2026-09-23", status: "PENDING" }] }];
    const { result } = renderHook(useRoutineDueCount);
    expect(result.current).toBe(0);
    expect(state.weekly).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }));
});
