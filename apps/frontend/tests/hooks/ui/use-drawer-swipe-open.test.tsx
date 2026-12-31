import { fireEvent, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useDrawerSwipeOpen } from "../../../app/hooks/ui/use-drawer-swipe-open";
import { useWorkspaceMenuStore } from "../../../app/stores/workspace-menu-store";
import { createDrawerStore } from "../../../app/stores/drawer-store";

const at = (clientX: number, clientY = 300) => ({ touches: [{ clientX, clientY }] });

function swipe(from: number, to: number, y = 300) {
    fireEvent.touchStart(document.body, at(from));
    fireEvent.touchMove(document.body, at(to, y));
    fireEvent.touchEnd(document.body);
}

describe("useDrawerSwipeOpen", () => {
    beforeEach(() => useWorkspaceMenuStore.setState({ open: false, held: false }));

    it("opens on a long rightward swipe", () => {
        renderHook(() => useDrawerSwipeOpen(true));
        swipe(100, 320);
        expect(useWorkspaceMenuStore.getState()).toMatchObject({ open: true, held: false });
    });

    it.each([
        ["leftward", 300, 80, 300],
        ["vertical", 100, 130, 500],
    ])("ignores a %s swipe", (_, from, to, y) => {
        renderHook(() => useDrawerSwipeOpen(true));
        swipe(from, to, y);
        expect(useWorkspaceMenuStore.getState().open).toBe(false);
    });

    it("yields to a swipe something under it already claimed", () => {
        renderHook(() => useDrawerSwipeOpen(true));
        const claim = (event: Event) => event.preventDefault();
        document.body.addEventListener("touchmove", claim, { passive: false });
        swipe(100, 320);
        document.body.removeEventListener("touchmove", claim);
        expect(useWorkspaceMenuStore.getState().open).toBe(false);
    });

    it("settles a drag whose element left the page", () => {
        renderHook(() => useDrawerSwipeOpen(true));
        const row = document.body.appendChild(document.createElement("div"));
        fireEvent.touchStart(row, at(100));
        fireEvent.touchMove(row, at(320));
        row.remove();
        fireEvent.touchEnd(row);
        expect(useWorkspaceMenuStore.getState()).toMatchObject({ open: true, held: false });
    });

    it("opens a drawer scoped inside a modal whose scroll lock blocks moves at the document", () => {
        const store = createDrawerStore("[data-none]");
        const dialog = document.body.appendChild(document.createElement("div"));
        dialog.setAttribute("role", "dialog");
        const lock = (event: Event) => event.preventDefault();
        document.addEventListener("touchmove", lock, { passive: false });
        renderHook(() => useDrawerSwipeOpen(true, store, dialog));
        fireEvent.touchStart(dialog, at(100));
        fireEvent.touchMove(dialog, at(320));
        fireEvent.touchEnd(dialog);
        document.removeEventListener("touchmove", lock);
        dialog.remove();
        expect(store.getState()).toMatchObject({ open: true, held: false });
    });

    it("leaves other pages to the browser", () => {
        renderHook(() => useDrawerSwipeOpen(false));
        swipe(100, 320);
        expect(useWorkspaceMenuStore.getState().open).toBe(false);
    });
});
