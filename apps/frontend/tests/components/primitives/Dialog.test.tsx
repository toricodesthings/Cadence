import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Dialog, DialogContent, DialogTitle } from "../../../app/components/primitives/Dialog";

function Controlled() {
    const [open, setOpen] = useState(false);
    return (
        <>
            <button type="button" onClick={() => setOpen(true)}>
                Rename
            </button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent>
                    <DialogTitle>Rename task</DialogTitle>
                </DialogContent>
            </Dialog>
        </>
    );
}

describe("DialogContent", () => {
    it("returns focus to the opener of a controlled dialog with no trigger", async () => {
        render(<Controlled />);
        const opener = screen.getByRole("button", { name: "Rename" });
        opener.focus();
        fireEvent.click(opener);
        fireEvent.keyDown(await screen.findByRole("dialog"), { key: "Escape" });
        await waitFor(() => expect(document.activeElement).toBe(opener));
    });
});
