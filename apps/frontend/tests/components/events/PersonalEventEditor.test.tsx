import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PersonalEventEditor } from "../../../app/components/events/PersonalEventEditor";
import { Provider } from "../../../app/components/primitives/Tooltip";
import type { PersonalEvent } from "@cadence/contracts/personal-event";
import { stubTouch } from "../../support/helpers";

stubTouch(true);
vi.mock("../../../app/components/shared/EmojiPickerPopover", () => ({
    EmojiPickerPopover: ({ children }: { children: React.ReactNode }) => children,
}));

const event: PersonalEvent = {
    id: "event-1",
    label: "Birthday",
    emoji: null,
    monthDay: "10-12",
    notify: true,
    startedOn: null,
};
const onChange = vi.fn();
const onClose = vi.fn();
const onDelete = vi.fn();
function editor(value = event) {
    return (
        <Provider>
            <PersonalEventEditor event={value} onChange={onChange} onClose={onClose} onDelete={onDelete} />
        </Provider>
    );
}

beforeEach(() => vi.clearAllMocks());

describe("PersonalEventEditor", () => {
    it("saves a trimmed title on blur and rejects empty titles", () => {
        render(editor());
        const title = screen.getByRole("textbox", { name: "Event title" });
        fireEvent.change(title, { target: { value: "  Anniversary  " } });
        expect(onChange).not.toHaveBeenCalled();
        fireEvent.blur(title);
        expect(onChange).toHaveBeenCalledWith({ label: "Anniversary" });
        onChange.mockClear();
        fireEvent.change(title, { target: { value: "  " } });
        fireEvent.blur(title);
        expect(onChange).not.toHaveBeenCalled();
        expect((title as HTMLTextAreaElement).value).toBe("Birthday");
    });

    it("saves date, milestone and reminder fields in place", () => {
        render(editor());
        fireEvent.click(screen.getByRole("button", { name: /Details/ }));
        fireEvent.change(screen.getByLabelText("Event date"), { target: { value: "2027-03-15" } });
        expect(onChange).toHaveBeenCalledWith({ monthDay: "03-15" });
        fireEvent.click(screen.getByRole("switch", { name: "Count the days since it began" }));
        expect(onChange).toHaveBeenCalledWith({ startedOn: expect.stringMatching(/^\d{4}-10-12$/) });
        fireEvent.click(screen.getByRole("switch", { name: "Show a reminder dot for this event" }));
        expect(onChange).toHaveBeenCalledWith({ notify: false });
        expect(onClose).not.toHaveBeenCalled();
    });

    it("reflects updated data and keeps delete separate from close", () => {
        const view = render(editor());
        view.rerender(editor({ ...event, label: "Updated elsewhere" }));
        expect((screen.getByRole("textbox", { name: "Event title" }) as HTMLTextAreaElement).value).toBe(
            "Updated elsewhere",
        );
        fireEvent.click(screen.getByRole("button", { name: /Delete event/ }));
        expect(onDelete).toHaveBeenCalledOnce();
        expect(onClose).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Close event details" }));
        expect(onClose).toHaveBeenCalledOnce();
    });
});
