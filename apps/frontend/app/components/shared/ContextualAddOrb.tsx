import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarHeart, CheckSquare, Flame, MessageSquare, Plus } from "lucide-react";
import { Tip } from "../primitives/Tooltip";
import type { QuickAddTab } from "../quick-add/QuickAddSurface";

interface ContextualAddOrbProps {
    onOpen: (tab: QuickAddTab) => void;
    directCapture?: boolean;
    directLabel?: string;
}

const OPTIONS: Array<{ tab: QuickAddTab; label: string; icon: typeof CheckSquare }> = [
    { tab: "task", label: "Task", icon: CheckSquare },
    { tab: "capture", label: "Thought", icon: MessageSquare },
    { tab: "habit", label: "Routine", icon: Flame },
    { tab: "event", label: "Event", icon: CalendarHeart },
];

export function ContextualAddOrb({
    onOpen,
    directCapture = false,
    directLabel = "Add a thought",
}: ContextualAddOrbProps) {
    const [open, setOpen] = useState(false);
    const focusProxy = useRef<HTMLInputElement>(null);
    useEffect(() => {
        if (!open) return;
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key === "Escape") setOpen(false);
        };
        window.addEventListener("keydown", closeOnEscape);
        return () => window.removeEventListener("keydown", closeOnEscape);
    }, [open]);
    const openTab = (tab: QuickAddTab) => {
        focusProxy.current?.focus({ preventScroll: true });
        onOpen(tab);
    };

    return (
        <div className="layer-floating-bar pointer-events-none mobile-floating-action fixed bottom-5 right-4 flex flex-col items-end gap-3 sm:right-5">
            <AnimatePresence>
                {open ? (
                    <motion.div
                        key="scrim"
                        aria-hidden="true"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={() => setOpen(false)}
                        className="pointer-events-auto fixed inset-0 bg-twilight-void/60"
                    />
                ) : null}
            </AnimatePresence>
            <AnimatePresence>
                {open ? (
                    <motion.div className="pointer-events-auto relative flex flex-col items-end gap-2">
                        {OPTIONS.map(({ tab, label, icon: Icon }, index) => (
                            <motion.button
                                key={tab}
                                type="button"
                                initial={{ opacity: 0, x: 16 }}
                                animate={{ opacity: 1, x: 0 }}
                                exit={{ opacity: 0, x: 12 }}
                                transition={{ delay: index * 0.03 }}
                                onClick={() => {
                                    openTab(tab);
                                    setOpen(false);
                                }}
                                className="inline-flex min-h-12 items-center gap-3 rounded-full border border-twilight-border/40 bg-twilight-deep/96 px-4 text-sm font-medium text-twilight-text shadow-[0_18px_48px_rgba(0,0,0,0.28)] backdrop-blur-xl"
                            >
                                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-wash/[0.05] text-accent-primary">
                                    <Icon size={15} aria-hidden="true" />
                                </span>
                                <span>{label}</span>
                            </motion.button>
                        ))}
                    </motion.div>
                ) : null}
            </AnimatePresence>

            <input
                ref={focusProxy}
                tabIndex={-1}
                aria-hidden="true"
                className="pointer-events-none fixed left-0 top-0 h-px w-px opacity-0"
            />
            <Tip label={directCapture ? directLabel : "Add"}>
                <button
                    type="button"
                    onClick={() => (directCapture ? openTab("capture") : setOpen((value) => !value))}
                    aria-label={directCapture ? directLabel : open ? "Close quick add menu" : "Open quick add menu"}
                    aria-expanded={directCapture ? undefined : open}
                    className="pointer-events-auto relative flex h-14 w-14 items-center justify-center rounded-full accent-fill press"
                >
                    <Plus
                        size={18}
                        aria-hidden="true"
                        className={`transition-transform duration-200 ${open ? "rotate-45" : ""}`}
                    />
                </button>
            </Tip>
        </div>
    );
}
