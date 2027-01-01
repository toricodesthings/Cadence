import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Loading, LoadingHost } from "../../../app/components/shared/Loading";
import { flyMs } from "../../../app/components/shared/loading/flight";
import { RELEASE_DELAY_MS } from "../../../app/components/shared/loading/release-textures";

function mockAnimate() {
    const reverse = vi.fn(function (this: { playbackRate: number }) {
        this.playbackRate *= -1;
    });
    const animate = vi.fn((_: unknown, options?: KeyframeAnimationOptions) => ({
        cancel: () => undefined,
        reverse,
        playbackRate: 1,
        finished: new Promise((resolve) => {
            if (options?.fill === "both") setTimeout(resolve, Number(options.duration));
        }),
        effect: null,
    }));
    Element.prototype.animate = animate as unknown as Element["animate"];
    return { animate, reverse };
}
const flights = (animate: ReturnType<typeof mockAnimate>["animate"]) =>
    animate.mock.calls.filter((c) => (c as unknown as [unknown, KeyframeAnimationOptions])[1]?.fill === "both");
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const frame = () => act(async () => void vi.advanceTimersToNextFrame());

function Boot({ step }: { step: "fallback" | "session" | "workspace" | "done" }) {
    return (
        <>
            {step === "fallback" && <Loading key="fallback" />}
            {step === "session" && <Loading key="session" />}
            {step === "workspace" && (
                <Loading title="Preparing your workspace">
                    <p>Taking longer than usual</p>
                </Loading>
            )}
            <LoadingHost />
        </>
    );
}

describe("loading host", () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    it("keeps one scene through every hand-off and flies out a frame after the last", async () => {
        const { animate } = mockAnimate();
        const view = render(<Boot step="fallback" />);
        const scene = document.querySelector(".loading-screen");
        expect(scene).not.toBeNull();

        view.rerender(<Boot step="session" />);
        view.rerender(<Boot step="workspace" />);
        expect(document.querySelector(".loading-screen")).toBe(scene);
        expect(screen.getByRole("status").textContent).toBe("Cadence");
        await wait(1000);
        expect(screen.getByRole("status").textContent).toBe("Preparing your workspace");
        expect(scene!.querySelector(".ls-wordmark + .contents")?.textContent).toBe("Taking longer than usual");

        view.rerender(<Boot step="done" />);
        expect(document.querySelector(".loading-screen")).toBe(scene);
        expect(flights(animate)).toHaveLength(0);
        await frame();
        expect(document.querySelector(".loading-screen")).toBe(scene);
        expect(scene!.hasAttribute("data-leaving")).toBe(true);
        expect(scene!.querySelector(".ls-column")!.hasAttribute("inert")).toBe(true);
        expect(flights(animate).length).toBeGreaterThan(0);
        expect((flights(animate).at(-1) as unknown as [Keyframe[]])[0].at(-1)).toMatchObject({ offset: 1, opacity: 0 });
        await wait(flyMs());
        expect(document.querySelector(".loading-screen")).toBeNull();
    });

    it("names a late step at once when the scene has already been up long enough", async () => {
        mockAnimate();
        const view = render(<Boot step="session" />);
        await wait(1000);
        view.rerender(<Boot step="workspace" />);
        expect(screen.getByRole("status").textContent).toBe("Preparing your workspace");
        view.rerender(<Boot step="done" />);
        await frame();
        await wait(flyMs());
        expect(document.querySelector(".loading-screen")).toBeNull();
    });

    it("draws one pixel after the scene has gone, then leaves the page as it was", async () => {
        mockAnimate();
        const view = render(<Boot step="session" />);
        view.rerender(<Boot step="done" />);
        await frame();
        await wait(flyMs());
        const page = document.body.innerHTML;
        await wait(RELEASE_DELAY_MS);
        const pixel = document.body.lastElementChild as HTMLElement;
        expect([pixel.style.width, pixel.style.height, pixel.style.pointerEvents]).toEqual(["1px", "1px", "none"]);
        await wait(100);
        expect(document.body.innerHTML).toBe(page);
    });

    it("glides back when loading resumes mid-flight", async () => {
        const { animate, reverse } = mockAnimate();
        const Step = ({ on }: { on: boolean }) => (
            <>
                {on && <Loading />}
                <LoadingHost />
            </>
        );
        const view = render(<Step on />);
        const scene = document.querySelector(".loading-screen");
        view.rerender(<Step on={false} />);
        await frame();
        expect(scene!.hasAttribute("data-leaving")).toBe(true);

        view.rerender(<Step on />);
        expect(document.querySelector(".loading-screen")).toBe(scene);
        expect(scene!.hasAttribute("data-leaving")).toBe(false);
        const layers = flights(animate).length;
        expect(reverse).toHaveBeenCalledTimes(layers);
        await wait(flyMs());
        expect(document.querySelector(".loading-screen")).toBe(scene);
        expect(flights(animate)).toHaveLength(layers);

        view.rerender(<Step on={false} />);
        await frame();
        expect(reverse).toHaveBeenCalledTimes(2 * layers);
        await wait(flyMs());
        expect(document.querySelector(".loading-screen")).toBeNull();
    });

    it("turns a title with progress into a bar that fills before the scene leaves", async () => {
        const { animate } = mockAnimate();
        const now = vi.spyOn(performance, "now");
        now.mockReturnValue(0);
        const Startup = ({ pending }: { pending: boolean }) => (
            <>
                {pending && <Loading title="Preparing your workspace" progress={0.5} />}
                <LoadingHost />
            </>
        );
        const view = render(<Startup pending />);
        await wait(1000);
        expect(document.querySelector(".ls-title-muted")?.textContent).toBe("Preparing your workspace");
        const lastTarget = () =>
            String(
                (
                    animate.mock.calls
                        .filter((c) => "translate" in (c as unknown as [object])[0])
                        .at(-1) as unknown as [{ translate: string[] }]
                )[0].translate[1],
            );
        expect(lastTarget()).toMatch(/^calc\(0.5 \*/);

        now.mockReturnValue(1_000);
        view.rerender(<Startup pending={false} />);
        expect(lastTarget()).toMatch(/^calc\(0 \*/);
        expect(document.querySelector(".loading-screen")?.hasAttribute("data-leaving")).toBe(true);
        expect(flights(animate).length).toBeGreaterThan(0);
        await wait(flyMs());
        expect(document.querySelector(".loading-screen")).toBeNull();
        now.mockRestore();
    });
});
