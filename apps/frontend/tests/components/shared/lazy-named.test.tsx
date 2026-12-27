import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { lazyWarm } from "../../../app/components/shared/lazy-named";
import { isLoadingQuietly } from "../../../app/lib/utils/load-part";

type Module = { Part: () => string };
const missing = undefined as unknown as Module;

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
});

it("shows a part once the connection is back when its file was missing", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const load = vi.fn<() => Promise<Module>>().mockResolvedValueOnce(missing);
    const Part = lazyWarm(load, "Part");
    render(<Part />);
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(load).toHaveBeenCalledOnce();
    load.mockImplementation(async () => {
        expect(isLoadingQuietly()).toBe(true);
        return { Part: () => "Ready" };
    });
    await act(async () => {
        window.dispatchEvent(new Event("online"));
        await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText("Ready")).toBeTruthy();
});

it("tries again by itself while online", async () => {
    const load = vi.fn<() => Promise<Module>>().mockRejectedValueOnce(new Error("gone"));
    load.mockResolvedValue({ Part: () => "Ready" });
    const Part = lazyWarm(load, "Part");
    render(<Part />);
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(screen.getByText("Ready")).toBeTruthy();
});
