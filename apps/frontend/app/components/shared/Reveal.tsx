import type { ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "framer-motion";
import { EASE_OUT_EXPO } from "../../lib/constants/motion";

export function Reveal({
    open,
    children,
    id,
    className = "",
    animateOnMount = false,
}: {
    open: boolean;
    children: ReactNode;
    id?: string;
    className?: string;
    animateOnMount?: boolean;
}) {
    const reduced = Boolean(useReducedMotionConfig());
    return (
        <AnimatePresence initial={animateOnMount}>
            {open ? (
                <motion.div
                    id={id}
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: reduced ? 0 : 0.2, ease: EASE_OUT_EXPO }}
                    className={`focus-inset shrink-0 overflow-hidden ${className}`}
                >
                    {children}
                </motion.div>
            ) : null}
        </AnimatePresence>
    );
}
