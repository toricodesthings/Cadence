import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useOpeningReleaseGuard } from "../../../app/hooks/ui/use-opening-release-guard";

function Menu({ onRelease }: { onRelease: () => void }) {
    const guard = useOpeningReleaseGuard();
    return (
        <div {...guard}>
            <button type="button" onPointerUp={onRelease}>
                Item
            </button>
        </div>
    );
}

function release({ coarse, pressed = false }: { coarse: boolean; pressed?: boolean }) {
    vi.stubGlobal("matchMedia", () => ({ matches: coarse }));
    const onRelease = vi.fn();
    render(<Menu onRelease={onRelease} />);
    const item = screen.getByRole("button");
    if (pressed) fireEvent.pointerDown(item, { pointerType: "mouse" });
    fireEvent.pointerUp(item, { pointerType: "mouse" });
    return onRelease;
}

describe("the release that opened the menu", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("is swallowed from a mouse on a coarse pointer, where the menu covers its trigger", () => {
        expect(release({ coarse: true })).not.toHaveBeenCalled();
    });

    it("passes on a fine pointer, so press, drag and release still works", () => {
        expect(release({ coarse: false })).toHaveBeenCalledOnce();
    });

    it("passes when the press began inside", () => {
        expect(release({ coarse: true, pressed: true })).toHaveBeenCalledOnce();
    });
});
