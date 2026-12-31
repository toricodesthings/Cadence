import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { useOpenerFocus } from "../../../app/hooks/ui/use-opener-focus";

function Sheet() {
    const [open, setOpen] = useState(false);
    const openerFocus = useOpenerFocus();
    return (
        <>
            <button type="button" onClick={() => setOpen(true)}>
                Ask assistant
            </button>
            {open ? openerFocus.capture : null}
            <button
                type="button"
                onClick={() => {
                    setOpen(false);
                    openerFocus.onCloseAutoFocus(new Event("focus", { cancelable: true }));
                }}
            >
                Slide down
            </button>
        </>
    );
}

describe("useOpenerFocus", () => {
    it("returns focus to a tapped opener that never took focus, as on iOS Safari", () => {
        render(<Sheet />);
        const opener = screen.getByRole("button", { name: "Ask assistant" });
        fireEvent.pointerDown(opener);
        fireEvent.click(opener);
        expect(document.activeElement).not.toBe(opener);
        fireEvent.click(screen.getByRole("button", { name: "Slide down" }));
        expect(document.activeElement).toBe(opener);
    });
});
