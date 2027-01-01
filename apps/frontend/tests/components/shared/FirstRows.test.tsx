import { act, render, screen as page } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const loading = vi.hoisted(() => ({ revealing: Promise.resolve(), reveal: () => {} }));
vi.mock("../../../app/components/shared/Loading", () => loading);

const drawn = vi.fn();
function Row({ id }: { id: number }) {
    drawn(id);
    return <li>{id}</li>;
}
const list = async (count: number) => {
    const { FirstRows } = await import("../../../app/components/shared/FirstRows");
    return (
        <FirstRows>
            {Array.from({ length: count }, (_, id) => (
                <Row key={id} id={id} />
            ))}
        </FirstRows>
    );
};
const shown = () => page.queryAllByRole("listitem").length;

beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
    drawn.mockClear();
    vi.spyOn(screen, "height", "get").mockReturnValue(844);
    loading.revealing = new Promise((done) => (loading.reveal = done));
});
afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    window.history.replaceState(null, "", "/");
});

it("draws one screenful until the loading scene has left, then the rest without redrawing it", async () => {
    const { rerender, unmount } = render(await list(60));
    expect(shown()).toBe(18);
    loading.reveal();
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(shown()).toBe(18);
    await act(() => vi.advanceTimersByTimeAsync(50));
    expect(shown()).toBe(60);
    expect(drawn).toHaveBeenCalledTimes(60);
    rerender(await list(90));
    expect(shown()).toBe(90);
    unmount();
    render(await list(60));
    expect(shown()).toBe(60);
});

it("draws every row at once for a link that can point further down", async () => {
    window.history.replaceState(null, "", "/today?task=t1");
    render(await list(60));
    expect(shown()).toBe(60);
});
