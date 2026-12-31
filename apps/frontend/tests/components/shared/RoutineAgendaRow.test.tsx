import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RoutineAgendaRow } from "../../../app/components/shared/RoutineAgendaRow";

describe("routine row", () => {
    it("handles a failed save and lets it be tried again", async () => {
        const onComplete = vi.fn<() => Promise<void>>().mockRejectedValue(new Error("offline"));
        render(<RoutineAgendaRow title="Read" onOpen={vi.fn<() => void>()} onComplete={onComplete} />);
        const check = () =>
            screen.getAllByRole("button").find((b) => b.getAttribute("aria-label") !== "Open routine Read")!;

        fireEvent.click(check());
        await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
        await new Promise((resolve) => setTimeout(resolve, 0));
        fireEvent.click(check());
        await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(2));
    });
});
