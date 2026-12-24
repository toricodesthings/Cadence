import React from "react";
import { Check, X, CircleAlert, LoaderCircle, Plus, Minus, type LucideIcon } from "lucide-react";
import type { Tag } from "@cadence/contracts/tag";
import { resolveTagColor } from "../../../lib/utils/color-resolver";
import { AnimatePresence, motion, useReducedMotionConfig } from "framer-motion";
import { Button, type ButtonVariant } from "../../primitives/Button";
import { Skeleton } from "../../primitives/Skeleton";
import { EASE_OUT_EXPO } from "../../../lib/constants/motion";

export type ProposalCardState = "input-streaming" | "input-available" | "resolving" | "output-available";

export type CardTone = "accent" | "danger" | "success";

const TONE_FRAME: Record<CardTone, string> = {
    accent: "border-accent-primary/20 bg-accent-primary/8 bg-twilight-deep/50 glow-accent",
    danger: "border-feedback-error/20 bg-feedback-error/10 bg-twilight-deep/50",
    success: "border-feedback-success/20 bg-feedback-success/8 bg-twilight-deep/50",
};

const TONE_EYEBROW: Record<CardTone, string> = {
    accent: "text-accent-primary",
    danger: "text-feedback-error",
    success: "text-feedback-success",
};

function SkeletonCard() {
    return (
        <div className="mt-2 w-full rounded-2xl border border-twilight-border bg-twilight-deep/50 p-3" aria-busy="true">
            <Skeleton className="mb-2.5 h-3 w-24" />
            <div className="space-y-2 rounded-lg bg-twilight-deep/40 p-2.5">
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-2/3" />
            </div>
            <div className="mt-3 flex gap-2">
                <Skeleton className="h-8 flex-1" />
                <Skeleton className="h-8 w-16" />
            </div>
        </div>
    );
}

function ResolvedFooter({ committed, text }: { committed: boolean; text: string }) {
    return (
        <div className="mt-2 flex w-full items-center gap-1.5 rounded-xl border border-twilight-border bg-twilight-surface p-3 text-xs italic text-twilight-text-muted">
            {committed ? (
                <Check size={12} className="shrink-0 text-feedback-success" />
            ) : (
                <X size={12} className="shrink-0 text-twilight-text-muted" />
            )}
            <span>{text}</span>
        </div>
    );
}

function phaseOf(state: ProposalCardState): "skeleton" | "resolved" | "interactive" {
    if (state === "input-streaming") return "skeleton";
    return state === "output-available" ? "resolved" : "interactive";
}

function ProposalBody({
    tone,
    eyebrow,
    eyebrowGlyph: EyebrowGlyph,
    children,
    primaryLabel,
    primaryGlyph: PrimaryGlyph,
    primaryVariant,
    declineLabel,
    resolving,
    writeError,
    onPrimary,
    onDecline,
}: {
    tone: CardTone;
    eyebrow: string;
    eyebrowGlyph: LucideIcon;
    children: React.ReactNode;
    primaryLabel: string;
    primaryGlyph?: LucideIcon;
    primaryVariant: ButtonVariant;
    declineLabel: string;
    resolving?: boolean;
    writeError?: string | null;
    onPrimary?: () => void;
    onDecline?: () => void;
}) {
    return (
        <>
            <div
                className={`mb-2.5 flex items-center gap-1.5 font-display text-[11px] font-semibold uppercase tracking-wider ${TONE_EYEBROW[tone]}`}
            >
                <EyebrowGlyph size={11} />
                <span>{eyebrow}</span>
            </div>

            <div className="space-y-2 text-xs text-twilight-text-soft">{children}</div>

            {writeError ? (
                <p className="mt-2.5 flex items-center gap-1 text-[11px] text-feedback-error">
                    <CircleAlert size={12} className="shrink-0" />
                    {writeError}
                </p>
            ) : null}

            <div className="mt-3 flex gap-2">
                <Button
                    size="none"
                    variant={primaryVariant}
                    className="flex h-8 min-h-8 flex-1 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold"
                    disabled={!!resolving}
                    onClick={onPrimary}
                >
                    {resolving ? (
                        <>
                            <LoaderCircle size={12} className="animate-spin" />
                            Saving…
                        </>
                    ) : (
                        <>
                            {PrimaryGlyph ? <PrimaryGlyph size={12} /> : null}
                            {writeError ? "Try again" : primaryLabel}
                        </>
                    )}
                </Button>
                <Button
                    size="none"
                    variant="ghost"
                    className="h-8 min-h-8 rounded-lg px-3 text-xs text-twilight-text-muted hover:bg-twilight-surface-hover"
                    disabled={!!resolving}
                    onClick={onDecline}
                >
                    {declineLabel}
                </Button>
            </div>
        </>
    );
}

export function ProposalCard({
    state,
    tone = "accent",
    eyebrow,
    eyebrowGlyph: EyebrowGlyph,
    ariaLabel,
    children,
    primaryLabel,
    primaryGlyph: PrimaryGlyph,
    primaryVariant = "cardPrimary",
    declineLabel = "Not now",
    resolving,
    writeError,
    resolvedCommitted,
    resolvedText,
    onPrimary,
    onDecline,
}: {
    state: ProposalCardState;
    tone?: CardTone;
    eyebrow: string;
    eyebrowGlyph: LucideIcon;
    ariaLabel: string;
    children: React.ReactNode;
    primaryLabel: string;
    primaryGlyph?: LucideIcon;
    primaryVariant?: ButtonVariant;
    declineLabel?: string;
    resolving?: boolean;
    writeError?: string | null;
    resolvedCommitted?: boolean;
    resolvedText?: string;
    onPrimary?: () => void;
    onDecline?: () => void;
}) {
    const reduceMotion = useReducedMotionConfig();
    const phase = phaseOf(state);

    const fade = {
        initial: reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 },
        animate: reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 },
        exit: reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 },
    };

    return (
        <motion.div layout={!reduceMotion} transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}>
            <AnimatePresence mode="wait" initial={false}>
                {phase === "skeleton" ? (
                    <motion.div key="skeleton" {...fade} transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}>
                        <SkeletonCard />
                    </motion.div>
                ) : phase === "resolved" ? (
                    <motion.div key="resolved" {...fade} transition={{ duration: 0.3, ease: EASE_OUT_EXPO }}>
                        <ResolvedFooter committed={!!resolvedCommitted} text={resolvedText ?? ""} />
                    </motion.div>
                ) : (
                    <motion.div
                        key="interactive"
                        {...fade}
                        transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                        className={`mt-2 w-full rounded-2xl border p-3 ${TONE_FRAME[tone]}`}
                        role="group"
                        aria-label={ariaLabel}
                    >
                        <ProposalBody
                            tone={tone}
                            eyebrow={eyebrow}
                            eyebrowGlyph={EyebrowGlyph}
                            primaryLabel={primaryLabel}
                            primaryGlyph={PrimaryGlyph}
                            primaryVariant={primaryVariant}
                            declineLabel={declineLabel}
                            resolving={resolving}
                            writeError={writeError}
                            onPrimary={onPrimary}
                            onDecline={onDecline}
                        >
                            {children}
                        </ProposalBody>
                    </motion.div>
                )}
            </AnimatePresence>
        </motion.div>
    );
}

export function IdentityBlock({
    title,
    subtitle,
    tone = "accent",
    icon: Icon,
    iconClassName,
}: {
    title: string;
    subtitle?: React.ReactNode;
    tone?: CardTone;
    icon?: LucideIcon;
    iconClassName?: string;
}) {
    const rule =
        tone === "danger"
            ? "border-feedback-error"
            : tone === "success"
              ? "border-feedback-success"
              : "border-accent-primary";
    return (
        <div className={`rounded-lg border-l-2 bg-twilight-deep/40 px-2.5 py-1.5 ${rule}`}>
            <p className="flex items-start gap-1.5 text-[13px] font-medium text-twilight-text">
                {Icon ? (
                    <Icon size={13} className={`mt-0.5 shrink-0 ${iconClassName ?? ""}`} aria-hidden="true" />
                ) : null}
                <span>{title}</span>
            </p>
            {subtitle ? <div className="mt-1 text-[11px] text-twilight-text-muted">{subtitle}</div> : null}
        </div>
    );
}

export function MetaPill({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
    return (
        <span className="flex items-center gap-1 rounded bg-twilight-elevated px-1.5 py-0.5 text-[11px] text-twilight-text-soft">
            <Icon size={10} />
            {children}
        </span>
    );
}

export interface Pill {
    icon: LucideIcon;
    label: React.ReactNode;
}
export type MaybePill = Pill | null | false | 0 | "" | undefined;

export function MetaPills({ pills }: { pills: MaybePill[] }) {
    return (
        <>
            {pills.map((pill, i) =>
                pill ? (
                    <MetaPill key={i} icon={pill.icon}>
                        {pill.label}
                    </MetaPill>
                ) : null,
            )}
        </>
    );
}

export function TagPill({ tag, mark }: { tag: Tag; mark?: "add" | "remove" }) {
    const color = resolveTagColor(tag.color, "var(--color-twilight-text-soft)");
    const Mark = mark === "remove" ? Minus : Plus;
    return (
        <span
            className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] ${mark === "remove" ? "line-through opacity-60" : ""}`}
            style={{ color, backgroundColor: `color-mix(in srgb, ${color} 14%, transparent)` }}
            aria-label={mark ? `${mark === "add" ? "Add" : "Remove"} tag ${tag.name}` : `Tag ${tag.name}`}
        >
            {mark ? <Mark size={10} aria-hidden="true" /> : null}
            {tag.name}
        </span>
    );
}
