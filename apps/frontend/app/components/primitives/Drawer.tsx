import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useState, type ReactNode } from "react";
import { useDrawerMotion } from "../../hooks/ui/use-drawer-motion";
import { useOpenerFocus } from "../../hooks/ui/use-opener-focus";
import { ToasterFocusBranch } from "./Dialog";
import type { DrawerStore } from "../../stores/drawer-store";

export const DrawerTitle = DialogPrimitive.Title;

export function Drawer({
    open,
    onClose,
    children,
    store,
}: {
    open: boolean;
    onClose: () => void;
    children: ReactNode;
    store?: DrawerStore;
}) {
    const [panel, setPanel] = useState<HTMLElement | null>(null);
    const [dim, setDim] = useState<HTMLElement | null>(null);
    const { present, drag } = useDrawerMotion({ open, panel, dim, onDismiss: onClose, store });
    const openerFocus = useOpenerFocus();

    return (
        <DialogPrimitive.Root open={present} onOpenChange={(next) => !next && onClose()}>
            <DialogPrimitive.Portal>
                <DialogPrimitive.Overlay
                    ref={setDim}
                    {...drag}
                    onClick={onClose}
                    className="layer-route-backdrop fixed inset-0 touch-pan-y rounded-l-4xl bg-twilight-void/60 opacity-0 ring-1 ring-wash/15"
                />
                <DialogPrimitive.Content
                    ref={setPanel}
                    {...drag}
                    aria-describedby={undefined}
                    onOpenAutoFocus={(event) => {
                        event.preventDefault();
                        panel?.querySelector<HTMLElement>("[data-sheet-heading]")?.focus({ preventScroll: true });
                    }}
                    onCloseAutoFocus={openerFocus.onCloseAutoFocus}
                    onPointerDownOutside={(event) => event.preventDefault()}
                    className="layer-route-overlay fixed inset-y-0 left-0 flex w-(--drawer-width) touch-pan-y flex-col bg-twilight-void pt-[env(safe-area-inset-top)]"
                >
                    {openerFocus.capture}
                    <ToasterFocusBranch />
                    {children}
                </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
    );
}
