import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useRouteFocus } from "../../../app/hooks/search/use-route-focus";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
});

test("leaving the page stops the search for the focused row", () => {
    const onFocusMatch = vi.fn();
    const wrapper = ({ children }: { children: ReactNode }) => (
        <MemoryRouter initialEntries={["/today?focusKind=task&focusId=t1"]}>{children}</MemoryRouter>
    );
    const { unmount } = renderHook(() => useRouteFocus({ onFocusMatch }), { wrapper });
    act(() => vi.advanceTimersByTime(200));
    unmount();

    const row = document.createElement("div");
    row.dataset.focusKind = "task";
    row.dataset.focusId = "t1";
    row.scrollIntoView = vi.fn();
    document.body.appendChild(row);
    vi.advanceTimersByTime(3000);

    expect(onFocusMatch).not.toHaveBeenCalled();
    expect(row.scrollIntoView).not.toHaveBeenCalled();
});
