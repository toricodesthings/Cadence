import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { Check, ChevronLeft, X } from "lucide-react";
import { ResponsiveOverlayPanel } from "./ResponsiveOverlayPanel";
import { Tip } from "../primitives/Tooltip";

type Confirm = { label: string; onConfirm: () => void; disabled?: boolean };

function SheetHeading({
    title,
    subtitle,
    center,
    headingRef,
}: {
    title: string;
    subtitle: ReactNode;
    center: ReactNode;
    headingRef: RefObject<HTMLHeadingElement | null>;
}) {
    return (
        <div className="min-w-0 flex-1 text-center">
            <h2
                ref={headingRef}
                data-sheet-heading
                tabIndex={-1}
                className={center ? "sr-only" : "truncate font-display text-xl font-semibold text-twilight-text"}
            >
                {title}
            </h2>
            {center ??
                (subtitle ? <p className="mt-0.5 truncate text-sm text-twilight-text-soft">{subtitle}</p> : null)}
        </div>
    );
}

// A blur on press closes the keyboard and moves the sheet before the click lands.
const keepFocus = (event: React.MouseEvent) => event.preventDefault();

function SheetToolbar({
    title,
    subtitle,
    header,
    center,
    divided,
    onClose,
    onBack,
    backLabel,
    confirm,
    headingRef,
}: {
    title: string;
    subtitle: ReactNode;
    header: ReactNode;
    center: ReactNode;
    divided: boolean;
    onClose: () => void;
    onBack: (() => void) | undefined;
    backLabel: string;
    confirm: Confirm | undefined;
    headingRef: RefObject<HTMLHeadingElement | null>;
}) {
    const closeButton = (
        <Tip label="Close">
            <button
                type="button"
                className="mobile-icon-button glass-button shrink-0 rounded-full bg-twilight-surface/70"
                aria-label={`Close ${title}`}
                onMouseDown={keepFocus}
                onClick={() => {
                    // iOS keeps the keyboard up for a field that leaves with the sheet.
                    (document.activeElement as HTMLElement | null)?.blur();
                    onClose();
                }}
            >
                <X size={20} aria-hidden="true" />
            </button>
        </Tip>
    );

    return (
        <header
            className={`utility-sheet-header shrink-0 px-4 pb-3 ${divided ? "border-b border-twilight-border" : ""}`}
        >
            <div className="flex min-h-14 items-center gap-2">
                {onBack ? (
                    <Tip label={backLabel}>
                        <button
                            type="button"
                            className="mobile-icon-button glass-button"
                            aria-label={backLabel}
                            onMouseDown={keepFocus}
                            onClick={onBack}
                        >
                            <ChevronLeft size={22} aria-hidden="true" />
                        </button>
                    </Tip>
                ) : (
                    closeButton
                )}
                {header ?? <SheetHeading title={title} subtitle={subtitle} center={center} headingRef={headingRef} />}
                {onBack ? closeButton : null}
                {!onBack && !confirm && !header ? <span aria-hidden="true" className="size-11 shrink-0" /> : null}
                {confirm ? (
                    <Tip label={confirm.label}>
                        <button
                            type="button"
                            className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full accent-fill disabled:cursor-not-allowed disabled:opacity-40"
                            aria-label={confirm.label}
                            disabled={confirm.disabled}
                            onMouseDown={keepFocus}
                            onClick={confirm.onConfirm}
                        >
                            <Check size={24} aria-hidden="true" />
                        </button>
                    </Tip>
                ) : null}
            </div>
        </header>
    );
}

function SheetBody({
    scrollRef,
    flush,
    scrollable,
    children,
}: {
    scrollRef: RefObject<HTMLDivElement | null>;
    flush: boolean;
    scrollable: boolean;
    children: ReactNode;
}) {
    return (
        <div
            ref={scrollRef}
            className={`utility-sheet-content min-h-0 flex-1 ${flush ? "" : "px-4 pb-6"} ${scrollable ? "overflow-y-auto overscroll-contain" : "flex flex-col overflow-hidden"}`}
        >
            {flush ? (
                children
            ) : (
                <div
                    className={`mx-auto w-full max-w-3xl ${scrollable ? "space-y-5" : "flex min-h-0 flex-1 flex-col"}`}
                >
                    {children}
                </div>
            )}
        </div>
    );
}

export function UtilitySheet({
    title,
    subtitle,
    header,
    band,
    footer,
    open,
    onClose,
    onBack,
    backLabel = "Back to settings",
    children,
    scrollable = true,
    flush = false,
    mode = "peek",
    fit = false,
    layer,
    confirm,
    center,
}: {
    title: string;
    subtitle?: ReactNode;
    header?: ReactNode;
    band?: ReactNode;
    footer?: ReactNode;
    open: boolean;
    onClose: () => void;
    onBack?: () => void;
    backLabel?: string;
    children: ReactNode;
    scrollable?: boolean;
    flush?: boolean;
    mode?: "peek" | "focus";
    fit?: boolean;
    layer?: "route" | "room";
    confirm?: Confirm;
    center?: ReactNode;
}) {
    const scroll = useRef<HTMLDivElement>(null);
    const heading = useRef<HTMLHeadingElement>(null);
    const footerRef = useRef<HTMLDivElement>(null);
    const hasFooter = Boolean(footer);
    const hasHeader = Boolean(header);
    useEffect(() => {
        const node = footerRef.current;
        if (!node) return;
        const onMouseDown = (e: MouseEvent) => {
            if ((e.target as Element).closest("button")) e.preventDefault();
        };
        node.addEventListener("mousedown", onMouseDown);
        return () => node.removeEventListener("mousedown", onMouseDown);
    }, [hasFooter]);
    useEffect(() => {
        if (scroll.current) scroll.current.scrollTop = 0;
        if (open && !hasHeader)
            (scroll.current?.querySelector<HTMLElement>("[data-initial-focus]") ?? heading.current)?.focus({
                preventScroll: true,
            });
    }, [title, open, hasHeader]);

    return (
        <ResponsiveOverlayPanel
            open={open}
            onClose={onClose}
            ariaLabel={title}
            mode={mode}
            fill
            fit={fit}
            layer={layer}
        >
            <SheetToolbar
                title={title}
                subtitle={subtitle}
                header={header}
                center={center}
                divided={Boolean(band || footer || header)}
                onClose={onClose}
                onBack={onBack}
                backLabel={backLabel}
                confirm={confirm}
                headingRef={heading}
            />

            {band}

            <SheetBody scrollRef={scroll} flush={flush} scrollable={scrollable}>
                {children}
            </SheetBody>

            {footer ? (
                <div ref={footerRef} className="shrink-0">
                    {footer}
                </div>
            ) : null}
        </ResponsiveOverlayPanel>
    );
}
