import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { RenameTaskDialog } from "../../../app/components/tasks/RenameTaskDialog";

vi.mock("../../../app/hooks/tasks/use-update-task", () => ({ useUpdateTask: () => ({ mutate: vi.fn() }) }));

function Row() {
    const [open, setOpen] = useState(false);
    return (
        <article data-focus-id="a">
            <button type="button" aria-label="Open Call" onClick={() => {}}>
                Call
            </button>
            <button type="button" onClick={() => setOpen(true)}>
                Rename from menu
            </button>
            <RenameTaskDialog taskId={open ? "a" : null} currentName="Call" onClose={() => setOpen(false)} />
        </article>
    );
}

describe("RenameTaskDialog", () => {
    it("hands focus back to the task's row on close", async () => {
        render(<Row />);
        fireEvent.click(screen.getByRole("button", { name: "Rename from menu" }));
        fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));

        await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open Call" })));
    });

    it("forgets an abandoned name when opened again", async () => {
        render(<Row />);
        fireEvent.click(screen.getByRole("button", { name: "Rename from menu" }));
        fireEvent.change(await screen.findByRole("textbox"), { target: { value: "Abandoned" } });
        fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
        fireEvent.click(screen.getByRole("button", { name: "Rename from menu" }));

        expect((await screen.findByRole<HTMLInputElement>("textbox")).value).toBe("Call");
    });
});
