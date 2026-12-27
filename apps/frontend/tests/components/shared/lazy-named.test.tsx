import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Suspense, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "../../../app/components/primitives/Dialog";
import { toast } from "sonner";
import { lazyDialog, lazyNamed, lazyWarm } from "../../../app/components/shared/lazy-named";
import { isLoadingQuietly } from "../../../app/lib/utils/load-part";

type Module = { Part: () => string };
const missing = undefined as unknown as Module;

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
});

it("shows a part once the connection is back when its file was missing", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const load = vi.fn<() => Promise<Module>>().mockResolvedValueOnce(missing);
    const Part = lazyWarm(load, "Part");
    render(<Part />);
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(load).toHaveBeenCalledOnce();
    load.mockImplementation(async () => {
        expect(isLoadingQuietly()).toBe(true);
        return { Part: () => "Ready" };
    });
    await act(async () => {
        window.dispatchEvent(new Event("online"));
        await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText("Ready")).toBeTruthy();
});

it("tries again by itself while online", async () => {
    const load = vi.fn<() => Promise<Module>>().mockRejectedValueOnce(new Error("gone"));
    load.mockResolvedValue({ Part: () => "Ready" });
    const Part = lazyWarm(load, "Part");
    render(<Part />);
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(screen.getByText("Ready")).toBeTruthy();
});

it("retries a failed lazy screen and offers a reload once it keeps failing", async () => {
    const notice = vi.spyOn(toast, "info");
    const load = vi.fn<() => Promise<Module>>().mockResolvedValue(missing);
    const Part = lazyNamed(load, "Part");
    render(
        <Suspense fallback={null}>
            <Part />
        </Suspense>,
    );
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(notice).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(notice).toHaveBeenCalledOnce();
    load.mockResolvedValue({ Part: () => "Ready" });
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(screen.getByText("Ready")).toBeTruthy();
});

type FrameProps = { open: boolean; onOpenChange: (open: boolean) => void };
const frame = (label: string) =>
    function Frame({ open, onOpenChange }: FrameProps) {
        return (
            <Dialog open={open} onOpenChange={onOpenChange}>
                <DialogContent>
                    <DialogTitle>{label}</DialogTitle>
                </DialogContent>
            </Dialog>
        );
    };

function openLater() {
    let arrive: (module: { Part: ReturnType<typeof frame> }) => void;
    const Part = lazyDialog(
        () => new Promise<{ Part: ReturnType<typeof frame> }>((resolve) => (arrive = resolve)),
        "Part",
        frame("Skeleton"),
    );
    function Page() {
        const [open, setOpen] = useState(false);
        return (
            <>
                <button onClick={() => setOpen(true)}>Open</button>
                <Part open={open} onOpenChange={setOpen} />
            </>
        );
    }
    render(<Page />);
    const trigger = screen.getByRole("button", { name: "Open" });
    trigger.focus();
    fireEvent.click(trigger);
    return {
        trigger,
        arrive: () =>
            act(async () => {
                arrive({ Part: frame("Real") });
                await vi.advanceTimersByTimeAsync(1_000);
            }),
    };
}

it("opens the skeleton at once, then carries its opening on in the real dialog", async () => {
    const animation = { currentTime: 0 };
    const { arrive } = openLater();
    expect(screen.getByRole("dialog", { name: "Skeleton" })).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(120));
    Element.prototype.getAnimations = () => [animation as unknown as Animation];
    await arrive();
    Reflect.deleteProperty(Element.prototype, "getAnimations");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("dialog", { name: "Real" }).contains(document.activeElement)).toBe(true);
    expect(animation.currentTime).toBeGreaterThanOrEqual(120);
});

it("gives focus back to the button that opened the skeleton", async () => {
    const { trigger, arrive } = openLater();
    await arrive();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
});

it("starts a dialog's own opening when nothing stood in for it", async () => {
    const animation = { currentTime: 0 };
    Element.prototype.getAnimations = () => [animation as unknown as Animation];
    const First = frame("First");
    const Second = frame("Second");
    const { rerender } = render(<First open onOpenChange={() => {}} />);
    await act(() => vi.advanceTimersByTimeAsync(500));
    rerender(<Second open onOpenChange={() => {}} />);
    Reflect.deleteProperty(Element.prototype, "getAnimations");
    expect(animation.currentTime).toBe(0);
});
