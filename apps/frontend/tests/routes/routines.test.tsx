import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Habit } from "@cadence/contracts/habit";
import { CadencePicker } from "../../app/components/habits/CadencePicker";
import { Provider } from "../../app/components/primitives/Tooltip";
import { monthStats } from "../../app/components/habits/RoutineMonthGrid";
import { RoutineIdentity } from "../../app/components/habits/RoutineWeekRow";
import { stepProgress } from "../../app/components/habits/RoutineSteps";
import { isRoutinePaused, routineTone } from "../../app/lib/utils/habits";
import { addDays } from "@cadence/domain/time";
import { setUserZone, today } from "../../app/lib/utils/user-zone";
import { weekdayLabels } from "../../app/lib/utils/date-format";

vi.mock("../../app/components/habits/RoutineShareMeta", () => ({
    RoutineShareMeta: () => null,
}));

setUserZone("America/Toronto");
const day = (offset: number) => addDays(today(), offset);

describe("isRoutinePaused", () => {
    it("covers today through pausedUntil and never the days before", () => {
        const habit = { pausedUntil: day(3) };
        expect(isRoutinePaused(habit)).toBe(true);
        expect(isRoutinePaused(habit, day(3))).toBe(true);
        expect(isRoutinePaused(habit, day(4))).toBe(false);
        expect(isRoutinePaused(habit, day(-1))).toBe(false);
        expect(isRoutinePaused({ pausedUntil: null })).toBe(false);
    });
});

describe("routineTone", () => {
    it("uses the picked colour, else moonlit", () => {
        expect(routineTone("violet")).toBe("var(--color-violet)");
        expect(routineTone("lantern")).toBe("var(--color-moonlit)");
    });
});

describe("monthStats", () => {
    it("counts check-ins and the longest run up to today, never misses", () => {
        const log = (offset: number, status: "COMPLETED" | "SKIPPED" | "PENDING") => ({
            id: String(offset),
            habitId: "h",
            status,
            targetDate: day(offset),
            completedAt: null,
        });
        const habit = {
            logs: [
                log(-5, "COMPLETED"),
                log(-4, "COMPLETED"),
                log(-3, "PENDING"),
                log(-2, "COMPLETED"),
                log(0, "COMPLETED"),
                log(1, "COMPLETED"),
            ],
        } as Habit;
        expect(monthStats(habit, day(0))).toEqual({ checkIns: 4, longest: 2 });
    });
});

describe("weekdayLabels", () => {
    it("starts on the week start the user picked", () => {
        expect(weekdayLabels(2, 0)[0]).toBe("Su");
        expect(weekdayLabels(2, 1)[0]).toBe("Mo");
        expect(weekdayLabels(2, 6)).toEqual(["Sa", "Su", "Mo", "Tu", "We", "Th", "Fr"]);
    });
});

describe("stepProgress", () => {
    it("counts settled steps only while a day is partly done", () => {
        const habit = {
            steps: [
                { id: "a", title: "Water" },
                { id: "b", title: "Stretch" },
                { id: "c", title: "Journal" },
            ],
        };
        const log = (status: "COMPLETED" | "PENDING", stepStatus: Record<string, "COMPLETED" | "SKIPPED"> | null) => ({
            id: "1",
            habitId: "h",
            status,
            targetDate: day(0),
            completedAt: null,
            stepStatus,
        });
        expect(stepProgress(habit, log("PENDING", { a: "COMPLETED", b: "SKIPPED" }))).toBe("2/3");
        expect(stepProgress(habit, log("COMPLETED", null))).toBeNull();
        expect(stepProgress({ steps: null }, log("PENDING", null))).toBeNull();
    });
});

describe("RoutineIdentity", () => {
    it("exposes a stretched button that opens the routine without swallowing sibling controls", () => {
        const onSelect = vi.fn();
        const habit = { id: "h", title: "Walk", currentStreak: 0, logs: [] } as unknown as Habit;
        render(
            <section className="relative">
                <RoutineIdentity
                    habit={habit}
                    today={day(0)}
                    showStreaks={false}
                    selected={false}
                    onSelect={onSelect}
                />
                <button type="button" className="relative z-10">
                    Mon
                </button>
            </section>,
        );
        fireEvent.click(screen.getByRole("button", { name: "Mon" }));
        expect(onSelect).not.toHaveBeenCalled();
        const open = screen.getByRole("button", { name: "Open Walk" });
        expect(open.className).toContain("after:absolute");
        expect(open.className).toContain("after:inset-0");
        fireEvent.click(open);
        expect(onSelect).toHaveBeenCalledOnce();
    });
});

describe("CadencePicker", () => {
    it("builds every-N-days and every-other-week rules", () => {
        const onChange = vi.fn();
        const { rerender } = render(
            <Provider>
                <CadencePicker value="FREQ=DAILY;INTERVAL=2" onChange={onChange} />
            </Provider>,
        );
        expect(screen.getByText("Every 2 days")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "More days between" }));
        expect(onChange).toHaveBeenLastCalledWith("FREQ=DAILY;INTERVAL=3");
        fireEvent.click(screen.getByRole("button", { name: "Fewer days between" }));
        expect(onChange).toHaveBeenLastCalledWith("FREQ=DAILY");

        rerender(
            <Provider>
                <CadencePicker value="FREQ=WEEKLY;BYDAY=MO,WE" onChange={onChange} />
            </Provider>,
        );
        fireEvent.click(screen.getByRole("switch", { name: "Every other week" }));
        expect(onChange).toHaveBeenLastCalledWith("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE");
    });
});
