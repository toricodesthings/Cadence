import * as DialogPrimitive from "@radix-ui/react-dialog";
import { motion, type MotionValue } from "framer-motion";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { ToasterFocusBranch } from "../primitives/Dialog";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import { useKeyboardInset } from "../../hooks/ui/use-keyboard-inset";
import { useOpenerFocus } from "../../hooks/ui/use-opener-focus";
import { useSheetGesture } from "../../hooks/ui/use-sheet-gesture";

interface ResponsiveOverlayPanelProps {
    ariaLabel: string;
    children: React.ReactNode;
    onClose: () => void;
    open: boolean;
    mode?: "peek" | "focus";
    fill?: boolean;
    fit?: boolean;
    layer?: "route" | "room";
    onExpand?: () => void;
}

type SheetShape = {
    isPeekMobile: boolean;
    isMobile: boolean;
    isFocus?: boolean;
    keyboard: number;
    aboveKeyboard: string | null;
    fit: boolean;
    isTablet?: boolean;
    layer?: "route" | "room";
};

function sheetStyle(
    { isPeekMobile, isMobile, keyboard, aboveKeyboard, fit, isTablet }: SheetShape,
    y: MotionValue<number>,
) {
    if (isPeekMobile) {
        return {
            y,
            height: fit ? "auto" : (aboveKeyboard ?? "min(92dvh, 52rem)"),
            maxHeight: aboveKeyboard ?? "min(92dvh, 52rem)",
            bottom: keyboard || undefined,
            width: "100%",
            maxWidth: isTablet ? "48rem" : undefined,
            marginInline: "auto",
        };
    }
    return isMobile && keyboard ? { bottom: keyboard } : undefined;
}

function sheetClass({
    isPeekMobile,
    isMobile,
    isFocus,
    fit,
    fill,
    layer,
}: Omit<SheetShape, "keyboard" | "aboveKeyboard"> & { fill: boolean }) {
    const motionClass = isPeekMobile ? "sheet-up" : isMobile ? "sheet-rise" : "sheet-side";
    const layerClass = layer === "room" ? "layer-room-sheet" : "layer-route-overlay";
    return [
        `mobile-sheet-shell ${motionClass} ${layerClass} surface-route-overlay fixed flex flex-col shadow-2xl shadow-black/40`,
        shapeClass(isMobile, isFocus, fit, fill),
    ].join(" ");
}

function shapeClass(isMobile: boolean, isFocus: boolean | undefined, fit: boolean, fill: boolean) {
    const pad = fill ? "pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]" : "safe-bottom safe-top";
    if (!isMobile) return `${pad} inset-y-0 right-0 w-[min(92vw,32rem)] border-l border-twilight-border`;
    if (isFocus) return "safe-bottom safe-top inset-0 w-full border-none";
    return `glass-edge safe-bottom fixed inset-x-0 bottom-0 top-auto w-full ${fit ? "" : "h-[min(92dvh,48rem)]"} rounded-t-4xl border-t border-twilight-border`;
}

const BACKDROP_LAYER = { room: "layer-room-sheet-backdrop", route: "layer-route-backdrop" } as const;

function focusInitial(panel: HTMLElement | null, event: Event) {
    const target =
        panel?.querySelector<HTMLElement>("[data-initial-focus]") ??
        panel?.querySelector<HTMLElement>("[data-sheet-heading]");
    if (!target) return;
    event.preventDefault();
    target.focus({ preventScroll: true });
}

function keepOwnedEscape(event: KeyboardEvent) {
    if ((event.target as Element | null)?.closest?.("[data-escape-owner]")) event.preventDefault();
}

function useHeldKeyboard(open: boolean, isMobile: boolean) {
    const live = useKeyboardInset(open && isMobile);
    const [held, setHeld] = useState({ inset: 0, aboveKeyboard: null as string | null });
    if (open && (held.inset !== live.inset || held.aboveKeyboard !== live.aboveKeyboard))
        setHeld({ inset: live.inset, aboveKeyboard: live.aboveKeyboard });
    return open ? live : held;
}

// A keyframe restarts from a fixed point, so an interrupted sheet hands its WAAPI progress to the next one without layout reads.
function useSheetInterrupt({ panel, open, y }: { panel: HTMLElement | null; open: boolean; y: MotionValue<number> }) {
    const interrupted = useRef<string | null>(null);
    useLayoutEffect(() => {
        if (!panel) return;
        if (interrupted.current) {
            panel.style.setProperty("--sheet-from", interrupted.current);
            interrupted.current = null;
        }
        const clear = (event: AnimationEvent) => {
            if (event.target === panel) panel.style.removeProperty("--sheet-from");
        };
        panel.addEventListener("animationend", clear);
        return () => {
            panel.removeEventListener("animationend", clear);
            const anim = panel.getAnimations?.().find((a) => a.playState === "running");
            const progress = anim?.effect?.getComputedTiming().progress;
            if (typeof progress === "number" && progress > 0 && progress < 1) {
                const pct = open ? (1 - progress) * 100 : progress * 100;
                interrupted.current = open ? `${pct}%` : `calc(${pct}% - ${y.get()}px)`;
            }
        };
    }, [open, panel, y]);
}

function sheetHandle(isPeekMobile: boolean) {
    return (
        isPeekMobile && (
            <div data-sheet-handle className="flex h-8 shrink-0 items-center justify-center" aria-hidden="true">
                <div className="h-1 w-10 rounded-full bg-twilight-text-soft/40" />
            </div>
        )
    );
}

export function ResponsiveOverlayPanel({
    ariaLabel,
    children,
    onClose,
    open,
    mode = "peek",
    fill = false,
    fit = false,
    layer = "route",
    onExpand,
}: ResponsiveOverlayPanelProps) {
    const shell = useShellMode();
    const isMobile = shell.isCompact && shell.isTouch;
    const isFocus = mode === "focus";
    const isPeekMobile = isMobile && !isFocus;
    const { inset: keyboard, aboveKeyboard } = useHeldKeyboard(open, isMobile);
    const panelRef = useRef<HTMLElement | null>(null);
    const [panel, setPanel] = useState<HTMLElement | null>(null);
    const attachPanel = useCallback((node: HTMLElement | null) => {
        panelRef.current = node;
        setPanel(node);
    }, []);
    const openerFocus = useOpenerFocus();
    const { y, backdropOpacity } = useSheetGesture({
        element: panel,
        enabled: open && isPeekMobile,
        onDismiss: onClose,
        onExpand,
    });
    useSheetInterrupt({ panel, open, y });

    return (
        <DialogPrimitive.Root open={open} onOpenChange={(next) => !next && onClose()}>
            <DialogPrimitive.Portal>
                <DialogPrimitive.Overlay className={`${BACKDROP_LAYER[layer]} sheet-fade fixed inset-0`}>
                    <motion.div style={{ opacity: backdropOpacity }} className="absolute inset-0 bg-twilight-void/85" />
                </DialogPrimitive.Overlay>

                <DialogPrimitive.Content
                    asChild
                    aria-describedby={undefined}
                    onOpenAutoFocus={(event) => focusInitial(panelRef.current, event)}
                    onCloseAutoFocus={openerFocus.onCloseAutoFocus}
                    onEscapeKeyDown={keepOwnedEscape}
                >
                    <motion.aside
                        ref={attachPanel}
                        style={sheetStyle(
                            { isPeekMobile, isMobile, keyboard, aboveKeyboard, fit, isTablet: shell.isTablet },
                            y,
                        )}
                        className={sheetClass({ isPeekMobile, isMobile, isFocus, fit, fill, layer })}
                    >
                        {openerFocus.capture}
                        {sheetHandle(isPeekMobile)}

                        <DialogPrimitive.Title className="sr-only">{ariaLabel}</DialogPrimitive.Title>

                        <ToasterFocusBranch />

                        <div className={fill ? "flex min-h-0 flex-1 flex-col" : "mobile-sheet-body scrollbar-thin"}>
                            {children}
                        </div>
                    </motion.aside>
                </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
    );
}
