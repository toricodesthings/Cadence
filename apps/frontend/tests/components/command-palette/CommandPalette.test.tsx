import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CommandPalette } from "../../../app/components/command-palette/CommandPalette";

const spies = vi.hoisted(() => ({ navigate: vi.fn(), track: vi.fn() }));
vi.mock("react-router", () => ({ useNavigate: () => spies.navigate }));
vi.mock("../../../app/lib/api/track-event", () => ({ trackUsageEvent: spies.track }));
vi.mock("../../../app/components/command-palette/DidYouMean", () => ({ DidYouMean: () => null }));
vi.mock("../../../app/hooks/search/use-universal-search", () => ({
    useUniversalSearch: (raw: string) => ({
        query: raw,
        results: raw
            ? {
                  pages: [{ id: "page-today", kind: "page", title: "Today", route: "/today" }],
                  tasks: [
                      {
                          id: "task-t1",
                          kind: "task",
                          title: "Pay rent",
                          context: "Home",
                          route: "/today",
                          focusKind: "task",
                      },
                  ],
              }
            : {},
    }),
}));

Element.prototype.scrollIntoView = vi.fn();

describe("CommandPalette", () => {
    it("lists grouped results, moves with arrows and opens with Enter", () => {
        const onOpenChange = vi.fn();
        render(<CommandPalette open onOpenChange={onOpenChange} />);
        expect(screen.getByText("Start typing to search your workspace")).toBeTruthy();
        const input = screen.getByLabelText("Search workspace");
        fireEvent.change(input, { target: { value: "pa" } });
        expect(screen.getByRole("group", { name: "Pages" })).toBeTruthy();
        expect(screen.getByRole("group", { name: "Tasks" })).toBeTruthy();
        const options = screen.getAllByRole("option");
        expect(options.map((o) => o.getAttribute("aria-selected"))).toEqual(["true", "false"]);
        fireEvent.keyDown(input, { key: "ArrowDown" });
        expect(screen.getAllByRole("option")[1].getAttribute("aria-selected")).toBe("true");
        fireEvent.keyDown(input, { key: "Enter" });
        expect(onOpenChange).toHaveBeenCalledWith(false);
        expect(spies.navigate).toHaveBeenCalledWith(expect.stringMatching(/^\/today\?/));
        expect(spies.track).toHaveBeenCalledWith("command_palette.result_opened", { object_type: "task" });
    });
    it("opens a page result on click and has a labelled close", () => {
        const onOpenChange = vi.fn();
        render(<CommandPalette open onOpenChange={onOpenChange} />);
        expect(screen.getByRole("dialog").className).toContain("duration-0");
        expect(screen.getByRole("dialog").className).toContain("animate-none");
        fireEvent.change(screen.getByLabelText("Search workspace"), { target: { value: "to" } });
        fireEvent.click(screen.getByRole("option", { name: /Today/ }));
        expect(spies.navigate).toHaveBeenCalledWith("/today");
        expect(screen.getByLabelText("Close search")).toBeTruthy();
    });
});
