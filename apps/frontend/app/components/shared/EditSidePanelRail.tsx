import { useState, type ReactNode } from "react";
import { AnimatePresence, m } from "framer-motion";
import { ResizableSidePanel } from "./ResizableSidePanel";
import { useReducedMotionSetting } from "../../hooks/ui/use-reduced-motion";

export function EditSidePanelRail({
    children,
    ariaLabel,
    width: controlledWidth,
    onWidthChange,
    defaultWidth = 320,
    minWidth = 260,
    maxWidth = 480,
}: {
    children: ReactNode;
    ariaLabel: string;
    width?: number;
    onWidthChange?: (width: number) => void;
    defaultWidth?: number;
    minWidth?: number;
    maxWidth?: number;
}) {
    const [localWidth, setLocalWidth] = useState(defaultWidth);
    const width = controlledWidth ?? localWidth;
    const setWidth = onWidthChange ?? setLocalWidth;
    const reducedMotion = useReducedMotionSetting();
    const transition = { duration: reducedMotion ? 0 : 0.26, ease: [0.16, 1, 0.3, 1] as const };
    return (
        <AnimatePresence initial={false}>
            {children ? (
                <m.div
                    key="edit-side-panel-rail"
                    data-edit-panel-rail
                    initial={{ width: 0, opacity: 0 }}
                    animate={{ width: width + 4, opacity: 1 }}
                    exit={{ width: 0, opacity: 0 }}
                    transition={transition}
                    className="flex h-full shrink-0 self-stretch items-stretch overflow-hidden"
                >
                    <m.div
                        initial={{ x: reducedMotion ? 0 : 24 }}
                        animate={{ x: 0 }}
                        exit={{ x: reducedMotion ? 0 : 24 }}
                        transition={transition}
                        className="flex h-full shrink-0 items-stretch"
                    >
                        <ResizableSidePanel
                            width={width}
                            onWidthChange={setWidth}
                            minWidth={minWidth}
                            maxWidth={maxWidth}
                            ariaLabel={ariaLabel}
                        >
                            {children}
                        </ResizableSidePanel>
                    </m.div>
                </m.div>
            ) : null}
        </AnimatePresence>
    );
}
