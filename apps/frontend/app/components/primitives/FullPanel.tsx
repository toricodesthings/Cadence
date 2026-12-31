import * as DialogPrimitive from "@radix-ui/react-dialog";
import type { ReactNode } from "react";
import { useKeyboardInset } from "../../hooks/ui/use-keyboard-inset";
import { useOpenerFocus } from "../../hooks/ui/use-opener-focus";
import { ToasterFocusBranch } from "./Dialog";

// A temporary full screen with its controls at the bottom, riding above the keyboard.
export function FullPanel({
    title,
    open,
    onClose,
    children,
    bar,
}: {
    title: string;
    open: boolean;
    onClose: () => void;
    children: ReactNode;
    bar: ReactNode;
}) {
    const { inset, aboveKeyboard } = useKeyboardInset(open);
    const openerFocus = useOpenerFocus();

    return (
        <DialogPrimitive.Root open={open} onOpenChange={onClose}>
            <DialogPrimitive.Portal>
                <DialogPrimitive.Content
                    aria-describedby={undefined}
                    onOpenAutoFocus={(event) => event.preventDefault()}
                    onCloseAutoFocus={openerFocus.onCloseAutoFocus}
                    className="sheet-rise layer-utility-surface fixed inset-0 bg-twilight-void"
                >
                    {openerFocus.capture}
                    <ToasterFocusBranch />
                    <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
                    <div
                        className="absolute inset-x-0 mx-auto flex max-w-2xl flex-col pt-[env(safe-area-inset-top)]"
                        style={{ bottom: inset, height: aboveKeyboard ?? "100%" }}
                    >
                        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-3">{children}</div>
                        <div
                            className={`flex shrink-0 items-center gap-2 px-3 pt-2 ${aboveKeyboard ? "pb-2" : "safe-bottom"}`}
                        >
                            {bar}
                        </div>
                    </div>
                </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
    );
}
