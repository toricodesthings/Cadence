import { type ButtonHTMLAttributes } from "react";
import { Slot } from "@radix-ui/react-slot";
import { cn } from "../../lib/utils";

const base = [
    "inline-flex items-center justify-center gap-2",
    "font-display font-[520] tracking-[0.005em] cursor-pointer",
    "press outline-none",
    "focus-visible:ring-2 focus-visible:ring-accent-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-twilight-base",
    "disabled:pointer-events-none disabled:opacity-50",
].join(" ");

const variants = {
    primary: "accent-fill",
    secondary:
        "bg-twilight-surface/80 border border-twilight-border text-twilight-text hover:bg-twilight-surface-hover hover:border-twilight-border-interactive",
    ghost: "text-twilight-text-soft hover:text-twilight-text hover:bg-wash/5",
    text: "text-twilight-text hover:text-accent-primary",
    subtle: "text-twilight-text-muted hover:text-accent-primary hover:bg-accent-primary/10",
    danger: "border border-feedback-error/20 bg-feedback-error/10 text-feedback-error hover:bg-feedback-error/20",
    card: "border border-twilight-border-light bg-twilight-deep text-twilight-text hover:bg-wash/[0.04] hover:border-twilight-border",
    cardPrimary:
        "border border-accent-primary/30 bg-accent-primary/10 text-accent-primary hover:bg-accent-primary/20 shadow-[inset_0_1px_rgba(255,255,255,0.1)] glow-lantern",
} as const;

const sizes = {
    none: "",
    sm: "min-h-11 rounded-lg px-3.5 text-sm",
    md: "min-h-11 rounded-xl px-5 text-[15px]",
    lg: "min-h-12 rounded-2xl px-8 text-[15px] [--press-scale:1.025]",
    icon: "h-11 w-11 rounded-xl",
    card: "flex-col gap-3 p-4 rounded-2xl text-[13px] tracking-wide",
} as const;

export type ButtonVariant = keyof typeof variants;
export type ButtonSize = keyof typeof sizes;

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: ButtonVariant;
    size?: ButtonSize;
    asChild?: boolean;
}

export const Button = ({
    variant = "primary",
    size = "md",
    asChild = false,
    className = "",
    ...props
}: ButtonProps & { ref?: React.Ref<HTMLButtonElement> }) => {
    const Comp = asChild ? Slot : "button";
    return <Comp className={cn(base, variants[variant], sizes[size], className)} {...props} />;
};
