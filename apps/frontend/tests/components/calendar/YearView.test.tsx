import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { YearView } from "../../../app/components/calendar/YearView";

describe("phone year scroll", () => {
    beforeEach(() => {
        vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(1000);
    });
    afterEach(() => vi.restoreAllMocks());

    it("reports the year in view without moving the scroll", () => {
        const onYearChange = vi.fn();
        render(
            <YearView
                compact
                year={2026}
                tasks={[]}
                onSelectMonth={() => {}}
                onSelectDay={() => {}}
                onYearChange={onYearChange}
            />,
        );
        const box = screen.getByLabelText("2026").parentElement as HTMLElement;
        const write = vi.fn();
        // 2024 sits 98 years into the list.
        Object.defineProperty(box, "scrollTop", { configurable: true, get: () => 98_000, set: write });
        fireEvent.scroll(box);
        expect(onYearChange).toHaveBeenLastCalledWith(2024);
        expect(screen.getByRole("button", { name: "January 2024" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "January 2027" })).toBeNull();
        expect(write).not.toHaveBeenCalled();
    });
});
