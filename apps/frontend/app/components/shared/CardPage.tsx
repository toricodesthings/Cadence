import type { ReactNode } from "react";
import { m, stagger as staggerBy, type Variants } from "framer-motion";
import { StarField } from "./loading/StarField";

export const EASE = [0.16, 1, 0.3, 1] as const;
export const stagger: Variants = { show: { transition: { delayChildren: staggerBy(0.06, { startDelay: 0.08 }) } } };
export const rise: Variants = {
    hidden: { opacity: 0, y: 10 },
    show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } },
};

export function CardPage({
    as: Wrapper = "main",
    title,
    description,
    actions,
    children,
}: {
    as?: "main" | "div";
    title?: ReactNode;
    description?: ReactNode;
    actions?: ReactNode;
    children?: ReactNode;
}) {
    return (
        <Wrapper className="relative flex min-h-dvh items-center justify-center bg-twilight px-4 py-6 safe-top safe-bottom">
            <StarField className="pointer-events-none fixed inset-0 h-full w-full" />
            <m.div
                initial={{ opacity: 0, y: 16, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.6, ease: EASE }}
                className="cadence-diagonal-sheen glass-surface relative w-full max-w-lg rounded-[1.75rem] px-5 py-6 shadow-[0_36px_120px_rgba(0,0,0,0.38)] sm:px-7"
            >
                <img
                    src="/cadence-logo.svg"
                    alt="Cadence"
                    className="mx-auto mb-4 h-10 w-10 drop-shadow-[0_0_14px_color-mix(in_srgb,var(--accent-primary)_35%,transparent)]"
                />
                {title && (
                    <header className={`flex flex-col items-center text-center ${children ? "mb-5" : ""}`}>
                        <h1 className="font-display text-[1.45rem] font-semibold leading-tight tracking-tight text-twilight-text text-balance">
                            {title}
                        </h1>
                        {description && (
                            <p className="mt-2 max-w-sm text-sm leading-6 text-twilight-text-soft text-pretty">
                                {description}
                            </p>
                        )}
                        {actions && <div className="mt-5 flex flex-wrap justify-center gap-3">{actions}</div>}
                    </header>
                )}
                {children}
            </m.div>
        </Wrapper>
    );
}
