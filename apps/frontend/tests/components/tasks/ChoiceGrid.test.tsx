import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Provider } from "../../../app/components/primitives/Tooltip";
import { ChoiceGrid, EFFORT_CHOICES, PRIORITY_CHOICES } from "../../../app/components/tasks/ChoiceGrid";

const labels = () => screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"));

describe("Priority and effort pickers", () => {
    it("lists every priority, marks the current one, and reports the pick", () => {
        const onSelect = vi.fn();
        render(
            <Provider>
                <ChoiceGrid title="Priority" choices={PRIORITY_CHOICES} current={3} onSelect={onSelect} />
            </Provider>,
        );
        expect(screen.getByText("Priority")).toBeTruthy();
        expect(labels()).toEqual(["None", "Low", "Medium", "High", "Urgent"]);
        expect(screen.getByRole("button", { name: "High" }).className).toContain("border-accent-primary");
        fireEvent.click(screen.getByRole("button", { name: "Urgent" }));
        expect(onSelect).toHaveBeenCalledWith(4);
    });

    it("lists every effort, marks the current one, and reports the pick", () => {
        const onSelect = vi.fn();
        render(
            <Provider>
                <ChoiceGrid title="Effort" choices={EFFORT_CHOICES} current={null} onSelect={onSelect} />
            </Provider>,
        );
        expect(screen.getByText("Effort")).toBeTruthy();
        expect(labels()).toEqual(["None", "Low effort", "Medium effort", "High effort"]);
        expect(screen.getByRole("button", { name: "None" }).className).toContain("border-accent-primary");
        fireEvent.click(screen.getByRole("button", { name: "Medium effort" }));
        expect(onSelect).toHaveBeenCalledWith(2);
    });
});
