import { useState, useCallback } from "react";
import { usePointerResize } from "../../hooks/ui/use-pointer-resize";

interface ResizableSidePanelProps {
    children: React.ReactNode;
    defaultWidth?: number;
    minWidth?: number;
    maxWidth?: number;
    ariaLabel?: string;
    width?: number;
    onWidthChange?: (width: number) => void;
}

export function ResizableSidePanel({
    children,
    defaultWidth = 320,
    minWidth = 260,
    maxWidth = 480,
    ariaLabel = "Resize side panel",
    width,
    onWidthChange,
}: ResizableSidePanelProps) {
    const [panelWidth, setPanelWidth] = useState(defaultWidth);
    const resolvedWidth = width ?? panelWidth;

    const updateWidth = useCallback(
        (nextWidth: number) => {
            if (width === undefined) {
                setPanelWidth(nextWidth);
            }
            onWidthChange?.(nextWidth);
        },
        [onWidthChange, width],
    );

    const { handlers } = usePointerResize({
        width: resolvedWidth,
        min: minWidth,
        max: maxWidth,
        direction: -1,
        onResize: updateWidth,
    });

    return (
        <>
            <div
                {...handlers}
                className="focus-inset group relative z-10 w-1 shrink-0 cursor-col-resize touch-none transition-colors hover:bg-accent-primary/20 active:bg-accent-primary/30"
                role="slider"
                aria-orientation="vertical"
                aria-label={ariaLabel}
                aria-valuenow={resolvedWidth}
                aria-valuemin={minWidth}
                aria-valuemax={maxWidth}
                tabIndex={0}
                onKeyDown={(e) => {
                    if (e.key === "ArrowLeft") {
                        e.preventDefault();
                        updateWidth(Math.min(maxWidth, resolvedWidth + 20));
                    } else if (e.key === "ArrowRight") {
                        e.preventDefault();
                        updateWidth(Math.max(minWidth, resolvedWidth - 20));
                    }
                }}
            >
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-(--shell-header-h) border-b border-twilight-border"
                />
                <div className="absolute inset-y-0 -left-0.5 w-1.5 rounded-full bg-accent-primary/25 opacity-0 transition-opacity group-hover:opacity-100" />
            </div>

            <div
                className="h-full self-stretch shrink-0 overflow-hidden border-l border-twilight-border"
                style={{ width: resolvedWidth }}
            >
                {children}
            </div>
        </>
    );
}
