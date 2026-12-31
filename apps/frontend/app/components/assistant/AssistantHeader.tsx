import type { ReactNode } from "react";
import { AnimatePresence, m, useReducedMotionConfig } from "framer-motion";
import { X, Maximize2, ChevronDown, PanelLeft, SquarePen } from "lucide-react";
import { Tip } from "../primitives";
import { AssistantSigil } from "./AssistantSigil";
import { EASE_OUT_EXPO } from "../../lib/constants/motion";
import type { AssistantLink } from "../../lib/ai/usage";

const LINK: Record<AssistantLink, { label: string; dot: string; text: string }> = {
    active: { label: "Active now", dot: "bg-feedback-success", text: "text-twilight-text-muted" },
    checking: { label: "Connecting…", dot: "bg-twilight-text-muted", text: "text-twilight-text-muted" },
    offline: { label: "Offline", dot: "bg-twilight-text-muted", text: "text-twilight-text-muted" },
    error: { label: "Connection error", dot: "bg-feedback-error", text: "text-feedback-error" },
};

/** Where the panel is shown, which decides how it is left. */
export type AssistantChrome = "panel" | "sheet" | "page";

const swap = (reduced: boolean | null, from: { x?: number; y?: number; scale?: number }) => ({
    initial: reduced ? { opacity: 0 } : { opacity: 0, ...from },
    animate: reduced ? { opacity: 1 } : { opacity: 1, x: 0, y: 0, scale: 1 },
    exit: { opacity: 0, transition: { duration: 0.12 } },
    transition: { duration: 0.32, ease: EASE_OUT_EXPO },
});

function Identity({ assistantName, link }: { assistantName: string; link: AssistantLink }) {
    const status = LINK[link];
    return (
        <div className="flex flex-col items-center">
            <div className="relative">
                <div className="flex size-10 items-center justify-center rounded-full bg-accent-primary/12 text-accent-primary glow-accent">
                    <AssistantSigil size={26} />
                </div>
                <span
                    aria-hidden
                    className={`absolute right-0 bottom-0 size-2.5 rounded-full ring-2 ring-twilight-deep ${status.dot}`}
                />
            </div>
            <h2 className="mt-1 font-display text-[15px] leading-5 font-semibold text-twilight-text">
                {assistantName}
            </h2>
            <span role="status" className={`text-[12px] leading-4 ${status.text}`}>
                {status.label}
            </span>
        </div>
    );
}

function ThreadTitle({ title, link }: { title: string; link: AssistantLink }) {
    const status = LINK[link];
    return (
        <div className="flex min-w-0 flex-col justify-center">
            <h2 className="truncate font-display text-[16px] leading-5 font-semibold text-twilight-text">{title}</h2>
            {link === "active" ? null : (
                <span role="status" className={`text-[12px] leading-4 ${status.text}`}>
                    {status.label}
                </span>
            )}
        </div>
    );
}

export function AssistantHeader({
    assistantName,
    threadTitle,
    link,
    chrome,
    onNewChat,
    onHistory,
    onOpenPage,
    onClose,
}: {
    assistantName: string;
    /** Null on an empty chat, which shows the assistant instead. */
    threadTitle: string | null;
    link: AssistantLink;
    chrome: AssistantChrome;
    onNewChat: () => void;
    onHistory: () => void;
    onOpenPage?: () => void;
    onClose: () => void;
}) {
    const reduceMotion = useReducedMotionConfig();
    return (
        <header
            className={`relative flex h-(--shell-header-h) shrink-0 items-center gap-2 px-3 ${chrome === "panel" ? "border-b border-twilight-border" : ""}`}
        >
            <HeaderAction label="Conversations" onClick={onHistory} icon={<PanelLeft size={20} aria-hidden />} />
            <div className="min-w-0 flex-1">
                <AnimatePresence mode="popLayout" initial={false}>
                    {threadTitle ? (
                        <m.div key={threadTitle} {...swap(reduceMotion, { x: -8 })}>
                            <ThreadTitle title={threadTitle} link={link} />
                        </m.div>
                    ) : null}
                </AnimatePresence>
            </div>
            <AnimatePresence initial={false}>
                {threadTitle ? null : (
                    <m.div
                        key="identity"
                        {...swap(reduceMotion, { y: -4, scale: 0.92 })}
                        className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2"
                    >
                        <Identity assistantName={assistantName} link={link} />
                    </m.div>
                )}
            </AnimatePresence>
            <div className="flex shrink-0 items-center gap-1">
                {chrome === "panel" ? (
                    <HeaderAction label="New chat" onClick={onNewChat} icon={<SquarePen size={20} aria-hidden />} />
                ) : null}
                {chrome === "sheet" && onOpenPage ? (
                    <HeaderAction
                        label="Open as page"
                        onClick={onOpenPage}
                        icon={<Maximize2 size={20} aria-hidden />}
                    />
                ) : null}
                {chrome === "page" ? (
                    <HeaderAction
                        label="Close assistant"
                        onClick={onClose}
                        icon={<ChevronDown size={20} aria-hidden />}
                    />
                ) : null}
                {chrome === "panel" ? (
                    <HeaderAction label="Close assistant" onClick={onClose} icon={<X size={20} aria-hidden />} />
                ) : null}
            </div>
        </header>
    );
}

function HeaderAction({ label, onClick, icon }: { label: string; onClick: () => void; icon: ReactNode }) {
    return (
        <Tip label={label} side="bottom">
            <button
                type="button"
                onClick={onClick}
                aria-label={label}
                className="glass-button relative z-1 flex size-11 shrink-0 items-center justify-center rounded-xl text-twilight-text-muted transition-colors hover:bg-twilight-surface-hover hover:text-twilight-text cursor-pointer"
            >
                {icon}
            </button>
        </Tip>
    );
}
