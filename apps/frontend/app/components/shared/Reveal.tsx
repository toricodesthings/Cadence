import type { ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { EASE_OUT_EXPO } from "../../lib/constants/motion";

export function Reveal({
    open,
    children,
    id,
    className = "",
}: {
    open: boolean;
    children: ReactNode;
    id?: string;
    className?: string;
}) {
    const prefersReduced = useReducedMotion();
    const setting = document.documentElement.dataset.motion;
    const reduced = setting === "reduced" || (setting !== "full" && Boolean(prefersReduced));
    return (
        <AnimatePresence initial={false}>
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
