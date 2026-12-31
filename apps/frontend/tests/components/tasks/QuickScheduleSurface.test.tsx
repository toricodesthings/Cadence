import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { Provider as TooltipProvider } from "../../../app/components/primitives/Tooltip";
import { QuickScheduleSurface, type ScheduleUpdates } from "../../../app/components/tasks/QuickScheduleSurface";

test("a range keeps its start when the parent echoes the first day back", () => {
    const sent: ScheduleUpdates[] = [];
    function Parent() {
        const [schedule, setSchedule] = useState<ScheduleUpdates>({
            dueDate: "2027-03-02",
            endDate: null,
            scheduledStart: null,
            scheduledEnd: null,
            recurrenceRule: null,
        });
        return (
            <QuickScheduleSurface
                {...schedule}
                onChange={(next) => {
                    sent.push(next);
                    setSchedule(next);
                }}
            />
        );
    }
    render(
        <TooltipProvider>
            <Parent />
        </TooltipProvider>,
    );
    fireEvent.click(screen.getByRole("tab", { name: "Duration" }));
    fireEvent.click(screen.getByRole("button", { name: "10" }));
    fireEvent.click(screen.getByRole("button", { name: "13" }));
    expect(sent.at(-1)).toMatchObject({ dueDate: "2027-03-10", endDate: "2027-03-13" });
});
