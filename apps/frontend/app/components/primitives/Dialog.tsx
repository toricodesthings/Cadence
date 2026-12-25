"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useFocusScopeBranch } from "@radix-ui/react-focus-scope";
import { X } from "lucide-react";
import { motion } from "framer-motion";
import { cn } from "../../lib/utils";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import { useKeyboardInset } from "../../hooks/ui/use-keyboard-inset";
import { useOpenerFocus } from "../../hooks/ui/use-opener-focus";
import { useSheetGesture } from "../../hooks/ui/use-sheet-gesture";
import {
    DIALOG_CONTENT,
    DIALOG_DESCRIPTION,
    DIALOG_FOOTER,
    DIALOG_HEADER,
    DIALOG_OVERLAY,
    DIALOG_SHEET,
    DIALOG_SIZES,
    DIALOG_TITLE,
    type DialogSize,
} from "./dialog-styles";

const Dialog = DialogPrimitive.Root;

function ToasterFocusBranch() {
    const [toaster, setToaster] = React.useState<HTMLElement | null>(null);
    React.useEffect(() => {
        let live = true;
        queueMicrotask(() => {
            if (live) setToaster(document.querySelector<HTMLElement>("[data-cadence-toaster]"));
        });
        return () => {
            live = false;
        };
    }, []);
    useFocusScopeBranch(toaster);
    return null;
}

const DialogTrigger = DialogPrimitive.Trigger;

const DialogPortal = DialogPrimitive.Portal;

const DIALOG_INSTANT = "duration-0 data-[state=closed]:duration-0 animate-none";

const DialogOverlay = ({
    className,
    instant,
    ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay> & { instant?: boolean }) => (
    <DialogPrimitive.Overlay className={cn(DIALOG_OVERLAY, instant && DIALOG_INSTANT, className)} {...props} />
);

const DialogCloseButton = ({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Close>) => (
    <DialogPrimitive.Close
        className={cn(
            "btn-icon glass-button shrink-0 cursor-pointer text-twilight-text-muted opacity-70 transition-[opacity,background-color] duration-150 hover:bg-wash/[0.06] hover:text-twilight-text hover:opacity-100 disabled:pointer-events-none",
            className,
        )}
        {...props}
    >
        <X className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">Close</span>
    </DialogPrimitive.Close>
);

function useDialogSheet(phoneSheet: boolean) {
    const { isPhone, isTouch } = useShellMode();
    return phoneSheet && isPhone && isTouch;
}

function keyboardStyle(keyboard: number, aboveKeyboard: ReturnType<typeof useKeyboardInset>["aboveKeyboard"]) {
    return aboveKeyboard ? { bottom: keyboard, maxHeight: aboveKeyboard ?? undefined, paddingBottom: "1rem" } : {};
}

function DialogBackdrop({
    sheet,
    instant,
    backdropOpacity,
}: {
    sheet: boolean;
    instant?: boolean;
    backdropOpacity: ReturnType<typeof useSheetGesture>["backdropOpacity"];
}) {
    if (!sheet) return <DialogOverlay instant={instant} />;
    return (
        <DialogPrimitive.Overlay asChild>
            <motion.div
                style={{ opacity: backdropOpacity }}
                className={cn(DIALOG_OVERLAY, instant && DIALOG_INSTANT)}
            />
        </DialogPrimitive.Overlay>
    );
}

function DialogInner({
    sheet,
    hideCloseButton,
    capture,
    closeRef,
    children,
}: {
    sheet: boolean;
    hideCloseButton?: boolean;
    capture: React.ReactNode;
    closeRef: React.RefObject<HTMLButtonElement | null>;
    children: React.ReactNode;
}) {
    return (
        <>
            {capture}
            {sheet ? (
                <div className="absolute inset-x-0 top-0 flex h-8 items-center justify-center" aria-hidden="true">
                    <div className="h-1 w-10 rounded-full bg-twilight-text-muted/40" />
                </div>
            ) : null}
            {children}
            <ToasterFocusBranch />
            {!hideCloseButton && (
                <DialogCloseButton
                    data-dialog-x
                    className={sheet ? "absolute right-4 top-7" : "absolute right-4 top-4 sm:right-6 sm:top-5"}
                />
            )}
            {sheet ? <DialogPrimitive.Close ref={closeRef} hidden tabIndex={-1} aria-hidden="true" /> : null}
        </>
    );
}

const DialogContent = ({
    className,
    children,
    hideCloseButton,
    instant = false,
    phoneSheet = true,
    size = "lg",
    onCloseAutoFocus,
    ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
    hideCloseButton?: boolean;
    instant?: boolean;
    phoneSheet?: boolean;
    size?: DialogSize;
}) => {
    const sheet = useDialogSheet(phoneSheet);
    const openerFocus = useOpenerFocus(onCloseAutoFocus);
    const close = React.useRef<HTMLButtonElement>(null);
    const [sheetEl, setSheetEl] = React.useState<HTMLElement | null>(null);
    const { y, backdropOpacity } = useSheetGesture({
        element: sheetEl,
        enabled: sheet,
        onDismiss: () => close.current?.click(),
    });
    const { inset: keyboard, aboveKeyboard } = useKeyboardInset(sheet);
    const content = (
        <DialogInner sheet={sheet} hideCloseButton={hideCloseButton} capture={openerFocus.capture} closeRef={close}>
            {children}
        </DialogInner>
    );
    return (
        <DialogPortal>
            <DialogBackdrop sheet={sheet} instant={instant} backdropOpacity={backdropOpacity} />
            <DialogPrimitive.Content
                data-cadence-dialog-content="true"
                data-dialog-sheet={sheet || undefined}
                aria-describedby={undefined}
                asChild={sheet}
                className={cn(
                    DIALOG_CONTENT,
                    DIALOG_SIZES[size],
                    className,
                    sheet && DIALOG_SHEET,
                    instant && DIALOG_INSTANT,
                )}
                onCloseAutoFocus={openerFocus.onCloseAutoFocus}
                {...props}
            >
                {sheet ? (
                    <motion.div ref={setSheetEl} style={{ y, ...keyboardStyle(keyboard, aboveKeyboard) }}>
                        {content}
                    </motion.div>
                ) : (
                    content
                )}
            </DialogPrimitive.Content>
        </DialogPortal>
    );
};

const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
    <div data-dialog-header className={cn(DIALOG_HEADER, "text-left", className)} {...props} />
);

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
    <div data-dialog-footer className={cn(DIALOG_FOOTER, className)} {...props} />
);

const DialogTitle = ({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) => (
    <DialogPrimitive.Title className={cn(DIALOG_TITLE, className)} {...props} />
);

const DialogDescription = ({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Description>) => (
    <DialogPrimitive.Description className={cn(DIALOG_DESCRIPTION, className)} {...props} />
);

export {
    Dialog,
    ToasterFocusBranch,
    DialogCloseButton,
    DialogTrigger,
    DialogContent,
    DialogHeader,
    DialogFooter,
    DialogTitle,
    DialogDescription,
};
