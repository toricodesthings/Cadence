import type { ReactNode } from "react";
import { ChevronLeft, EllipsisVertical } from "lucide-react";
import * as Popover from "../primitives/Popover";
import { Tip } from "../primitives";
import { radioProps } from "../../lib/utils/radio-keys";

export const PAGE_HEADER_SURFACE =
    "surface-shell photo-shell-surface layer-shell-header shrink-0 border-b border-twilight-border";

export const HEADER_SELECT_TRIGGER =
    "surface-control h-11 w-auto min-w-[7.5rem] gap-2 rounded-xl border-twilight-border/30 px-3.5 text-sm font-medium text-twilight-text shadow-none";

const HEADER_TILE =
    "surface-control inline-flex h-11 shrink-0 items-center justify-center rounded-2xl border border-twilight-border/35 text-twilight-text-soft transition-colors hover:border-twilight-border/60 hover:text-twilight-text cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50";

export const HEADER_ICON_BUTTON = `${HEADER_TILE} w-11`;

export const HEADER_LABEL_BUTTON = `${HEADER_TILE} gap-2 px-3.5 text-sm font-medium`;

export interface PageHeaderIdentityProps {
    icon?: ReactNode;
    pageName?: ReactNode;
    title: ReactNode;
    meta?: ReactNode;
    accentColor?: string;
    compact?: boolean;
}

export function PageHeaderIdentity({
    icon,
    pageName,
    title,
    meta,
    accentColor,
    compact = false,
}: PageHeaderIdentityProps) {
    return (
        <div className="flex min-w-0 items-center gap-3">
            {icon ? (
                <span
                    className="flex shrink-0 items-center justify-center text-accent-primary"
                    style={accentColor ? { color: accentColor } : undefined}
                >
                    {icon}
                </span>
            ) : null}
            <div className="flex min-w-0 flex-col gap-1">
                {pageName ? <PageNameLabel>{pageName}</PageNameLabel> : null}
                <div className="flex min-w-0 items-baseline gap-2">
                    <h1
                        className={`truncate font-display font-semibold leading-tight tracking-tight text-twilight-text ${compact ? "text-base" : "text-xl"}`}
                    >
                        {title}
                    </h1>
                    {meta && !compact ? (
                        <span className="hidden min-w-0 shrink-[999] items-baseline gap-2 truncate text-[13px] text-twilight-text-soft md:flex">
                            <span aria-hidden="true" className="text-twilight-text-muted">
                                ·
                            </span>
                            {meta}
                        </span>
                    ) : null}
                </div>
            </div>
        </div>
    );
}

function PageNameLabel({ children }: { children: ReactNode }) {
    return (
        <p className="text-[10.5px] font-semibold uppercase leading-none tracking-[0.18em] text-twilight-text-muted">
            {children}
        </p>
    );
}

export function PageHeader({
    leading,
    actions,
    ...identity
}: PageHeaderIdentityProps & { leading?: ReactNode; actions?: ReactNode }) {
    return (
        <header className={`${PAGE_HEADER_SURFACE} h-(--shell-header-h)`}>
            <div className="flex h-full items-center gap-3 px-6 lg:px-8">
                {leading}
                <PageHeaderIdentity {...identity} />
                {actions ? <div className="ml-auto flex shrink-0 items-center gap-2">{actions}</div> : null}
            </div>
        </header>
    );
}

export function PhoneHeaderIdentity({
    pageName,
    title,
    meta,
    backLabel,
}: {
    pageName?: ReactNode;
    title: ReactNode;
    meta?: ReactNode;
    backLabel?: string | null;
}) {
    return (
        <span className="flex min-w-0 flex-col gap-0.5 text-left">
            {backLabel ? (
                <span className="flex items-center gap-0.5 text-[12px] font-semibold leading-none text-accent-primary">
                    <ChevronLeft size={14} aria-hidden="true" className="-ml-1" />
                    {backLabel}
                </span>
            ) : pageName ? (
                <PageNameLabel>{pageName}</PageNameLabel>
            ) : null}
            <span className="truncate font-display text-[22px] font-semibold leading-tight tracking-tight text-twilight-text">
                {title}
            </span>
            {meta ? <span className="truncate text-[12.5px] text-twilight-text-soft">{meta}</span> : null}
        </span>
    );
}

export function PhonePageHeader({
    pageName,
    title,
    meta,
    backLabel,
    onZoomOut,
    leading,
    actions,
    options,
    children,
}: {
    pageName?: ReactNode;
    title: ReactNode;
    meta?: string | null;
    backLabel?: string | null;
    onZoomOut?: () => void;
    leading?: ReactNode;
    actions?: ReactNode;
    options?: ReactNode;
    children?: ReactNode;
}) {
    const back = backLabel && onZoomOut ? `Back to ${backLabel}` : null;

    return (
        <header className={`${PAGE_HEADER_SURFACE} safe-header-top px-4 pb-2`}>
            <div className="flex min-h-[52px] items-center gap-2">
                {leading ? <div className="header-glass -ml-1 flex shrink-0 items-center">{leading}</div> : null}
                {back ? (
                    <div className="header-glass -ml-1 flex shrink-0 items-center">
                        <Tip label={back}>
                            <button
                                type="button"
                                onClick={onZoomOut}
                                aria-label={back}
                                className="btn-icon touch-target rounded-xl text-twilight-text-muted hover:bg-wash/[0.06] hover:text-twilight-text"
                            >
                                <ChevronLeft size={20} aria-hidden="true" />
                            </button>
                        </Tip>
                    </div>
                ) : null}
                <h1 className="min-w-0 flex-1">
                    <PhoneHeaderIdentity pageName={back ? null : pageName} title={title} meta={meta} />
                </h1>
                <div className="header-glass flex shrink-0 items-center gap-2">
                    {actions}
                    {options && (
                        <Popover.Root>
                            <Popover.Trigger asChild>
                                <button
                                    type="button"
                                    className="btn-icon touch-target rounded-full text-twilight-text-muted hover:bg-wash/[0.06] hover:text-twilight-text"
                                    aria-label="Page options"
                                >
                                    <EllipsisVertical size={18} aria-hidden="true" />
                                </button>
                            </Popover.Trigger>
                            <Popover.Content side="bottom" align="end" className="w-[min(20rem,calc(100vw-2rem))] p-3">
                                {options}
                            </Popover.Content>
                        </Popover.Root>
                    )}
                </div>
            </div>
            {children ? <div className="mt-2">{children}</div> : null}
        </header>
    );
}

export function PhoneViewPicker<T extends string>({
    value,
    options,
    onChange,
}: {
    value: T;
    options: { value: T; label: string }[];
    onChange: (value: T) => void;
}) {
    return (
        <div
            role="radiogroup"
            aria-label="View"
            className="grid auto-cols-fr grid-flow-col gap-1 rounded-2xl border border-twilight-border/40 p-1"
        >
            {options.map((option, index) => (
                <Popover.Close asChild key={option.value}>
                    <button
                        type="button"
                        role="radio"
                        aria-checked={value === option.value}
                        onClick={() => onChange(option.value)}
                        {...radioProps({ values: options.map((o) => o.value), value, index, onChange })}
                        className={`min-h-11 cursor-pointer rounded-xl text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50 ${
                            value === option.value
                                ? "bg-accent-primary/20 text-accent-primary"
                                : "text-twilight-text-soft hover:bg-wash/[0.05]"
                        }`}
                    >
                        {option.label}
                    </button>
                </Popover.Close>
            ))}
        </div>
    );
}
