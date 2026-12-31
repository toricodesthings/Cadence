import logoMark from "~/assets/logo.svg";
import { SIGN_IN_URL, SIGN_UP_LABEL, SIGN_UP_URL, SITE_NAME } from "~/lib/site";

import { ButtonLink } from "./ButtonLink";
import { ArrowIcon } from "./icons";

export function SiteHeader({
    className,
    ctaVariant = "primary",
}: {
    className?: string;
    ctaVariant?: "primary" | "quiet" | "ghost";
}) {
    return (
        <header
            className={["mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-5", className]
                .filter(Boolean)
                .join(" ")}
        >
            <a
                href="#main"
                className="sr-only rounded-xl bg-twilight-surface text-[length:var(--t-sm)] focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:inline-flex focus:min-h-11 focus:items-center focus:px-4"
            >
                Skip to content
            </a>
            <a
                href="/"
                className="flex min-h-11 items-center gap-3 rounded-xl font-display text-[length:var(--t-lg)] font-semibold tracking-tight transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100"
            >
                <img
                    src={logoMark}
                    alt=""
                    width={40}
                    height={40}
                    className="size-9 drop-shadow-[0_0_10px_var(--accent-glow)] sm:size-10"
                />
                <span className="max-[359px]:sr-only">{SITE_NAME}</span>
            </a>
            <nav aria-label="Primary" className="flex items-center gap-1 sm:gap-2">
                <ButtonLink href={SIGN_IN_URL} variant="quiet">
                    Sign in
                </ButtonLink>
                <ButtonLink href={SIGN_UP_URL} variant={ctaVariant} gems={false} data-cloud="">
                    {SIGN_UP_LABEL}
                    <ArrowIcon className="button-icon button-arrow" />
                </ButtonLink>
            </nav>
        </header>
    );
}
