import { act, renderHook } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DesktopCommandPayload } from "../../../app/platform/desktop-shell";

const shell = vi.hoisted(() => ({ send: undefined as ((payload: DesktopCommandPayload) => void) | undefined }));

vi.mock("../../../app/platform/runtime", async (original) => ({ ...(await original()), IS_DESKTOP_RUNTIME: true }));
vi.mock("../../../app/platform/desktop-shell", () => ({
    configureGlobalQuickCaptureShortcut: vi.fn(async () => undefined),
    listenForDesktopCommands: vi.fn(async (handler: typeof shell.send) => {
        shell.send = handler;
        return () => undefined;
    }),
    listenForQuickCaptureCompletions: vi.fn(async () => () => undefined),
    openQuickCaptureWindow: vi.fn(),
    readRememberedDesktopWorkspaceRoute: vi.fn(async () => null),
    rememberDesktopWorkspaceRoute: vi.fn(async () => undefined),
    takeLaunchCommand: vi.fn(async () => null),
}));

const { useDesktopShell } = await import("../../../app/hooks/ui/use-desktop-shell");

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("draws one frame for the shell and leaves the page as it was", async () => {
    const noop = vi.fn();
    renderHook(
        () =>
            useDesktopShell({
                setCommandOpen: noop,
                setSyncInspectorOpen: noop,
                sync: noop,
                stepLayoutScale: noop,
                setLayoutScale: noop,
                quickCaptureShortcutEnabled: false,
            }),
        { wrapper: MemoryRouter },
    );
    await act(() => vi.advanceTimersByTimeAsync(0));
    const page = document.body.innerHTML;

    act(() => shell.send!({ command: "draw-frame" }));
    const pixel = document.body.lastElementChild as HTMLElement;
    expect([pixel.style.width, pixel.style.pointerEvents, pixel.ariaHidden]).toEqual(["1px", "none", "true"]);

    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(document.body.innerHTML).toBe(page);
    expect(noop).not.toHaveBeenCalled();
});
