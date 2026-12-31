import { fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { decide, rubber, shouldDismiss, shouldExpand, useSheetGesture } from "../../../app/hooks/ui/use-sheet-gesture";
import { ResponsiveOverlayPanel } from "../../../app/components/shared/ResponsiveOverlayPanel";

vi.mock("../../../app/hooks/core/use-settings", () => ({
    useSettings: () => ({ data: { appearance: { motion: "reduced" } } }),
}));
vi.mock("../../../app/hooks/ui/use-shell-mode", () => ({
    useShellMode: () => ({ isCompact: true, isTouch: true, isTablet: false }),
}));

describe("decide", () => {
    it.each([
        [{ dx: 20, dy: 5, blocked: false, scroller: null }, "native"],
        [{ dx: 0, dy: 20, blocked: true, scroller: null }, "native"],
        [{ dx: 0, dy: 20, blocked: false, scroller: null }, "sheet"],
        [{ dx: 0, dy: 20, blocked: false, scroller: { scrollTop: 0 } }, "sheet"],
        [{ dx: 0, dy: 20, blocked: false, scroller: { scrollTop: 40 } }, "native"],
        [{ dx: 0, dy: -20, blocked: false, scroller: null }, "sheet"],
        [{ dx: 0, dy: -20, blocked: false, scroller: { scrollTop: 0 } }, "native"],
    ] as const)("%o → %s", (input, expected) => expect(decide(input)).toBe(expected));
});

describe("rubber", () => {
    it("resists more the further it goes, never past the sheet's height", () => {
        expect(rubber(0, 600)).toBeCloseTo(0);
        expect(rubber(-100, 600)).toBeLessThan(0);
        expect(Math.abs(rubber(-100, 600))).toBeLessThan(100);
        expect(Math.abs(rubber(-10_000, 600))).toBeLessThan(600);
    });
});

describe("shouldExpand", () => {
    it.each([
        [-100, 0, true],
        [-40, 0, false],
        [-20, -700, true],
        [30, -700, false],
    ] as const)("pull %d at %d px/s → %s", (pull, velocity, expected) =>
        expect(shouldExpand(pull, velocity)).toBe(expected),
    );
});

describe("shouldDismiss", () => {
    it.each([
        [130, 0, 800, true],
        [100, 0, 800, false],
        [100, 0, 300, true],
        [20, 700, 800, true],
        [0, 700, 800, false],
        [-30, 900, 800, false],
        [228, -800, 776, false],
    ])("offset %d, velocity %d, height %d → %s", (offset, velocity, height, expected) =>
        expect(shouldDismiss(offset, velocity, height)).toBe(expected),
    );
});

function drag(el: Element, path: [number, number][]) {
    const [[x0, y0], ...rest] = path;
    const at = (clientX: number, clientY: number) => [{ clientX, clientY }];
    fireEvent.touchStart(el, { touches: at(x0, y0), changedTouches: at(x0, y0) });
    for (const [x, y] of rest) fireEvent.touchMove(el, { touches: at(x, y), changedTouches: at(x, y) });
    const [xn, yn] = path[path.length - 1];
    fireEvent.touchEnd(el, { touches: [], changedTouches: at(xn, yn) });
}
const DOWN: [number, number][] = [
    [100, 100],
    [100, 120],
    [100, 200],
    [100, 320],
];

function Sheet({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
    return (
        <ResponsiveOverlayPanel open onClose={onClose} ariaLabel="Sheet">
            {children}
        </ResponsiveOverlayPanel>
    );
}

describe("sheet drag from anywhere", () => {
    it("a pull down from the body closes it", async () => {
        const onClose = vi.fn();
        render(
            <Sheet onClose={onClose}>
                <p>Body text</p>
            </Sheet>,
        );
        drag(await screen.findByText("Body text"), DOWN);
        expect(onClose).toHaveBeenCalledOnce();
    });

    it("closing by a pull drops the focused field, so the keyboard goes with it", async () => {
        render(
            <Sheet onClose={vi.fn()}>
                <textarea aria-label="Thought" />
                <p>Body text</p>
            </Sheet>,
        );
        const field = await screen.findByLabelText("Thought");
        field.focus();
        drag(screen.getByText("Body text"), DOWN);
        expect(document.activeElement).not.toBe(field);
    });

    it("the same pull inside a scrolled list scrolls instead", async () => {
        const onClose = vi.fn();
        render(
            <Sheet onClose={onClose}>
                <div data-testid="list" style={{ overflowY: "auto" }}>
                    <p>Row</p>
                </div>
            </Sheet>,
        );
        const list = await screen.findByTestId("list");
        Object.defineProperty(list, "scrollHeight", { value: 1000 });
        Object.defineProperty(list, "clientHeight", { value: 300 });
        list.scrollTop = 120;
        drag(screen.getByText("Row"), DOWN);
        expect(onClose).not.toHaveBeenCalled();
    });

    it("a horizontal swipe doesn't", async () => {
        const onClose = vi.fn();
        render(
            <Sheet onClose={onClose}>
                <p>Chips</p>
            </Sheet>,
        );
        drag(await screen.findByText("Chips"), [
            [100, 100],
            [140, 110],
            [260, 160],
            [400, 200],
        ]);
        expect(onClose).not.toHaveBeenCalled();
    });

    it("a pull on an inner drag surface (a reorder handle, the photo crop) doesn't", async () => {
        const onClose = vi.fn();
        render(
            <Sheet onClose={onClose}>
                <div aria-roledescription="sortable">Handle</div>
                <div data-sheet-no-drag>Crop</div>
            </Sheet>,
        );
        drag(await screen.findByText("Handle"), DOWN);
        drag(screen.getByText("Crop"), DOWN);
        expect(onClose).not.toHaveBeenCalled();
    });

    it("a pull that starts in a text field doesn't", async () => {
        const onClose = vi.fn();
        render(
            <Sheet onClose={onClose}>
                <textarea aria-label="Notes" />
            </Sheet>,
        );
        drag(await screen.findByLabelText("Notes"), DOWN);
        expect(onClose).not.toHaveBeenCalled();
    });
});

describe("re-grabbing a settling sheet", () => {
    function mount(onDismiss = vi.fn()) {
        const element = document.body.appendChild(document.createElement("div"));
        const { result } = renderHook(() => useSheetGesture({ element, enabled: true, onDismiss }));
        const touch = [{ clientX: 100, clientY: 100 }];
        return { element, y: result.current.y, touch, onDismiss };
    }

    it("holds the current offset, then follows the finger from there", () => {
        const { element, y, touch } = mount();
        y.set(228);
        fireEvent.touchStart(element, { touches: touch });
        expect(y.get()).toBe(228);
        fireEvent.touchMove(element, { touches: [{ clientX: 100, clientY: 90 }] });
        expect(y.get()).toBe(218);
        element.remove();
    });

    it("a press and release without moving returns it to rest", async () => {
        const { element, y, touch, onDismiss } = mount();
        y.set(228);
        fireEvent.touchStart(element, { touches: touch });
        fireEvent.touchEnd(element, { touches: [] });
        await waitFor(() => expect(y.get()).toBe(0));
        expect(onDismiss).not.toHaveBeenCalled();
        element.remove();
    });
});
