import { describe, expect, it, vi } from "vitest";
import { mapBox, monthZoom } from "../../../../app/lib/utils/calendar/month-zoom";

describe("month zoom", () => {
    const stage = { left: 0, top: 100, width: 390 };
    const small = { left: 200, top: 300, width: 160 };
    const large = { left: 12, top: 130, width: 366 };

    it("lays one grid over the other, and back again", () => {
        expect(mapBox(small, large, stage)).toBe(`translate(-445.5px, -427.5px) scale(2.2875)`);
        expect(mapBox(large, small, stage)).toContain(`scale(${160 / 366})`);
    });

    it("declines when there is no month to zoom from", () => {
        document.startViewTransition = vi.fn();
        const update = vi.fn();
        expect(monthZoom("2026-3", update)).toBe(false);
        expect(update).not.toHaveBeenCalled();
    });
});
