import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Tooltip } from "../../../app/components/primitives";
import { ComposerTabs } from "../../../app/components/shared/Composer";
import { UtilitySheet } from "../../../app/components/shared/UtilitySheet";

it("switches tabs without taking focus from the field being typed in", () => {
    const onChange = vi.fn();
    const options = [
        { id: "task", label: "Task" },
        { id: "event", label: "Event" },
    ] as const;
    render(<ComposerTabs role="tablist" ariaLabel="What to add" value="task" onChange={onChange} options={options} />);
    const tab = screen.getByRole("tab", { name: "Event" });
    const down = createEvent.mouseDown(tab);
    fireEvent(tab, down);
    fireEvent.click(tab);
    expect(down.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenCalledWith("event");
});

it("closes a sheet on the first tap while a field has the keyboard", () => {
    const onClose = vi.fn();
    render(
        <UtilitySheet title="Add" open onClose={onClose}>
            <input aria-label="Name" data-initial-focus />
        </UtilitySheet>,
        { wrapper: Tooltip.Provider },
    );
    const close = screen.getByRole("button", { name: "Close Add" });
    const down = createEvent.mouseDown(close);
    fireEvent(close, down);
    expect(down.defaultPrevented).toBe(true);
    fireEvent.click(close);
    expect(onClose).toHaveBeenCalled();
    expect(document.activeElement).not.toBe(screen.queryByRole("textbox", { name: "Name" }));
});
