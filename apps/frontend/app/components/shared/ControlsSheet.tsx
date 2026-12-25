import { useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "framer-motion";
import { ChevronLeft, ChevronRight, EllipsisVertical } from "lucide-react";
import { Tip } from "../primitives/Tooltip";
import * as Popover from "../primitives/Popover";

export interface ControlsSheetSection {
    id: string;
    label: string;
    content: React.ReactNode;
    display?: "inline" | "drill";
    summary?: React.ReactNode;
}

interface ControlsSheetProps {
    title: string;
    description?: string;
    sections: ControlsSheetSection[];
    triggerLabel?: string;
}

const SECTION_LABEL = "px-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-twilight-text-muted";

function DrillRow({ section, onOpen }: { section: ControlsSheetSection; onOpen: () => void }) {
    return (
        <button
            type="button"
            onClick={onOpen}
            aria-haspopup="menu"
            className="touch-target flex min-h-12 w-full items-center gap-2 rounded-2xl border border-twilight-border/30 bg-twilight-base/40 px-3.5 text-sm font-medium text-twilight-text transition-colors hover:bg-wash/[0.05]"
        >
            <span className="flex-1 text-left">{section.label}</span>
            {section.summary ? <span className="text-twilight-text-soft">{section.summary}</span> : null}
            <ChevronRight size={16} aria-hidden="true" className="text-twilight-text-muted" />
        </button>
    );
}

function sectionList(description: string | undefined, sections: ControlsSheetSection[], onDrill: (id: string) => void) {
    return (
        <>
            {description ? <p className="px-1 pt-1 text-sm text-twilight-text-soft">{description}</p> : null}

            {sections.map((section) =>
                section.display === "drill" ? (
                    <DrillRow key={section.id} section={section} onOpen={() => onDrill(section.id)} />
                ) : (
                    <section key={section.id} aria-label={section.label} className="space-y-2">
                        <h3 className={SECTION_LABEL}>{section.label}</h3>
                        <div className="px-1">{section.content}</div>
                    </section>
                ),
            )}
        </>
    );
}

export function ControlsSheet({ title, description, sections, triggerLabel = "Page options" }: ControlsSheetProps) {
    const [open, setOpen] = useState(false);
    const [drillId, setDrillId] = useState<string | null>(null);
    const reduceMotion = useReducedMotionConfig();

    const drillSection = sections.find((section) => section.id === drillId);
    const duration = reduceMotion ? 0 : 0.18;
    const slide = (from: number) =>
        reduceMotion
            ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
            : { initial: { opacity: 0, x: from }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -from } };

    return (
        <Popover.Root
            open={open}
            onOpenChange={(next) => {
                setOpen(next);
                if (!next) setDrillId(null);
            }}
        >
            <Tip label={triggerLabel}>
                <Popover.Trigger asChild>
                    <button type="button" className="mobile-icon-button" aria-label={triggerLabel}>
                        <EllipsisVertical size={20} aria-hidden="true" />
                    </button>
                </Popover.Trigger>
            </Tip>

            <Popover.Content
                side="bottom"
                align="end"
                aria-label={title}
                className="w-[min(20rem,calc(100vw-1.5rem))] max-h-[70dvh] overflow-y-auto overscroll-contain p-3"
            >
                <AnimatePresence initial={false} mode="wait">
                    {drillSection ? (
                        <motion.div
                            key={drillSection.id}
                            {...slide(18)}
                            transition={{ duration }}
                            className="space-y-2"
                        >
                            <button
                                type="button"
                                onClick={() => setDrillId(null)}
                                className="touch-target flex min-h-11 w-full items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-twilight-text hover:bg-wash/[0.05]"
                            >
                                <ChevronLeft size={18} aria-hidden="true" />
                                {drillSection.label}
                            </button>
                            <div className="px-1 pb-1">{drillSection.content}</div>
                        </motion.div>
                    ) : (
                        <motion.div key="root" {...slide(-18)} transition={{ duration }} className="space-y-3">
                            {sectionList(description, sections, setDrillId)}
                        </motion.div>
                    )}
                </AnimatePresence>
            </Popover.Content>
        </Popover.Root>
    );
}
