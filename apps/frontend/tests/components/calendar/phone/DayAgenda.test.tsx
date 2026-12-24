import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { Task } from "@cadence/contracts/task";
import { DayAgenda } from "../../../../app/components/calendar/phone/DayAgenda";

vi.mock("../../../../app/hooks/tasks/use-find-time", () => ({
    useLaterToday: () => () => ({ time: "4:30 PM", place: () => {} }),
}));
vi.mock("../../../../app/components/tasks/TaskCheckbox", () => ({ TaskCheckbox: (): ReactNode => null }));
vi.mock("../../../../app/components/sharing/SharedMark", () => ({ SharedMark: (): ReactNode => null }));
vi.mock("../../../../app/components/shared/PendingMark", () => ({ PendingMark: (): ReactNode => null }));

const task = {
    id: "t",
    title: "Pay rent",
    state: "ACTIVE",
    dueDate: "2000-01-01",
    scheduledStart: null,
    scheduledEnd: null,
    isHabit: false,
    recurrenceRule: null,
} as unknown as Task;

function agenda(tasks: Task[], onLater = vi.fn()) {
    render(
        <DayAgenda
            dateIso="2000-01-01"
            tasks={tasks}
            routineEmoji={() => null}
            onAddAt={() => {}}
            onOpen={() => {}}
            onComplete={() => {}}
            onLater={onLater}
            onPickDay={() => {}}
        />,
    );
    return onLater;
}

describe("DayAgenda", () => {
    it("shows the empty day without sections", () => {
        agenda([]);
        expect(screen.getByText("Nothing planned")).toBeTruthy();
        expect(screen.queryByRole("region", { name: "Any time" })).toBeNull();
    });

    it("lists an untimed task under Any time with its swipe actions", () => {
        const onLater = agenda([task]);
        expect(screen.getByRole("region", { name: "Any time" }).textContent).toContain("Pay rent");
        expect(screen.queryByText("Nothing planned")).toBeNull();
        expect(screen.getByRole("button", { name: "Later today at 4:30 PM", hidden: true })).toBeTruthy();
        fireEvent.click(screen.getByText("Tomorrow"));
        expect(onLater).toHaveBeenCalledWith(task);
    });
});
