import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QUICK_HOLD_MS, useQuickHold } from "../../../app/hooks/ui/use-quick-hold";

function Bubble({ onMenu, enabled = true }: { onMenu: (e: MouseEvent) => void; enabled?: boolean }) {
    const { holding, handlers } = useQuickHold(enabled);
    return (
        <div
            data-testid="bubble"
            data-holding={holding || undefined}
            {...handlers}
            onContextMenu={(e) => onMenu(e.nativeEvent)}
        >
            Hi
        </div>
    );
}

const touch = { pointerType: "touch", isPrimary: true, pointerId: 1 };

describe("useQuickHold", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("opens the menu where the finger rests, despite a little jitter", () => {
        const onMenu = vi.fn();
        render(<Bubble onMenu={onMenu} />);
        const bubble = screen.getByTestId("bubble");
        fireEvent.pointerDown(bubble, { ...touch, clientX: 40, clientY: 50 });
        expect(bubble.dataset.holding).toBe("true");
        fireEvent.pointerMove(bubble, { ...touch, clientX: 44, clientY: 53 });
        act(() => vi.advanceTimersByTime(QUICK_HOLD_MS));
        expect(onMenu).toHaveBeenCalledOnce();
        expect(onMenu.mock.calls[0]?.[0]).toMatchObject({ clientX: 40, clientY: 50 });
        expect(bubble.dataset.holding).toBeUndefined();
    });

    it("lets a scroll, an early lift or a mouse through without a menu", () => {
        const onMenu = vi.fn();
        render(<Bubble onMenu={onMenu} />);
        const bubble = screen.getByTestId("bubble");
        fireEvent.pointerDown(bubble, { ...touch, clientX: 40, clientY: 50 });
        fireEvent.pointerMove(bubble, { ...touch, clientX: 40, clientY: 80 });
        fireEvent.pointerDown(bubble, { ...touch, clientX: 40, clientY: 50 });
        fireEvent.pointerUp(bubble, touch);
        fireEvent.pointerDown(bubble, { ...touch, pointerType: "mouse" });
        act(() => vi.advanceTimersByTime(QUICK_HOLD_MS * 2));
        expect(onMenu).not.toHaveBeenCalled();
    });
});
