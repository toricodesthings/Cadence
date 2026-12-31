import { fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NavigationRow } from "../../../app/components/layout/NavigationRow";

vi.mock("../../../app/hooks/ui/use-shell-mode", () => ({ useShellMode: () => ({ isTouch: true }) }));

describe("NavigationRow push", () => {
    afterEach(() => Reflect.deleteProperty(document, "startViewTransition"));

    it("lets the transition capture only once the next page is drawn", async () => {
        let captured: Promise<string | null> | undefined;
        Object.assign(document, {
            startViewTransition: (update: () => Promise<void>) => {
                captured = update().then(() => document.querySelector("h1")?.textContent ?? null);
            },
        });
        const router = createMemoryRouter([
            { path: "/", element: <NavigationRow to="/events">Events row</NavigationRow> },
            {
                path: "/events",
                loader: () => new Promise((done) => setTimeout(done, 20)),
                Component: () => <h1>Events page</h1>,
            },
        ]);
        render(<RouterProvider router={router} />);
        fireEvent.click(screen.getByRole("link", { name: "Events row" }));
        expect(await captured).toBe("Events page");
    });
});
