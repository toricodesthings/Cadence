import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AskCard } from "../../../../app/components/assistant/widgets/AskCard";

const which = {
    question: "Which one?",
    options: [{ label: "COMP2000", description: "Due today" }, { label: "COMP3005" }],
};
const when = { question: "When?", options: [{ label: "Today" }, { label: "Tomorrow" }] };

describe("AskCard", () => {
    it("answers with a tapped option or typed words, and rests as the question once the thread moved on", () => {
        const reply = vi.fn();
        const { rerender } = render(<AskCard questions={[which]} reply={reply} />);
        fireEvent.click(screen.getByRole("button", { name: /COMP2000/ }));
        expect(reply).toHaveBeenLastCalledWith("COMP2000");

        fireEvent.change(screen.getByLabelText("Your own answer"), { target: { value: " both of them " } });
        fireEvent.keyDown(screen.getByLabelText("Your own answer"), { key: "Enter" });
        expect(reply).toHaveBeenLastCalledWith("both of them");

        rerender(<AskCard questions={[which]} />);
        expect(screen.getByText("Which one?")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /COMP2000/ })).toBeNull();
    });

    it("steps through several questions and sends every answer in one reply", () => {
        const reply = vi.fn();
        render(<AskCard questions={[which, when]} reply={reply} />);
        expect(screen.getByRole("button", { name: "Question 1 of 2" }).getAttribute("aria-current")).toBe("step");

        fireEvent.click(screen.getByRole("button", { name: /COMP3005/ }));
        expect(reply).not.toHaveBeenCalled();
        expect(screen.getByText("When?")).toBeTruthy();

        fireEvent.click(screen.getByRole("button", { name: "Tomorrow" }));
        expect(reply).toHaveBeenCalledOnce();
        expect(reply).toHaveBeenCalledWith("Which one? — COMP3005\nWhen? — Tomorrow");
    });

    it("shows a typed answer again when stepping back to its question", () => {
        render(<AskCard questions={[which, when]} reply={vi.fn()} />);
        fireEvent.change(screen.getByLabelText("Your own answer"), { target: { value: "Neither" } });
        fireEvent.click(screen.getByRole("button", { name: "Next question" }));
        fireEvent.click(screen.getByRole("button", { name: /Question 1 of 2/ }));
        expect(screen.getByLabelText<HTMLTextAreaElement>("Your own answer").value).toBe("Neither");
    });
});
