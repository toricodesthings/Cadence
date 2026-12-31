import { Link, useNavigate } from "react-router";
import { ChevronRight, type LucideIcon } from "lucide-react";
import type { CSSProperties, MouseEvent, ReactNode } from "react";
import { useShellMode } from "../../hooks/ui/use-shell-mode";

export const NAV_GROUP = "overflow-hidden rounded-2xl border border-twilight-border/60 bg-twilight-surface/40 p-1";
export const NAV_GROUP_LABEL = "px-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-twilight-text-soft/90";

const ROW =
    "flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-[11px] px-3 text-left text-[15px] text-twilight-text transition-colors hover:bg-wash/[0.04] active:bg-wash/[0.06]";

function markPush() {
    const root = document.documentElement;
    root.dataset.navPush = "";
    const clear = (event?: AnimationEvent) => {
        if (event && event.animationName !== "push-in") return;
        delete root.dataset.navPush;
        root.removeEventListener("animationend", clear);
    };
    root.addEventListener("animationend", clear);
    setTimeout(clear, 1000);
}

function isPlainClick(event: MouseEvent) {
    return !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) && event.button === 0;
}

export function NavigationRow({
    to,
    icon: Icon,
    leading,
    tone,
    children,
    detail,
    onClick,
}: {
    to?: string;
    icon?: LucideIcon;
    leading?: ReactNode;
    tone?: string;
    children: ReactNode;
    detail?: ReactNode;
    onClick?: () => void;
}) {
    const navigate = useNavigate();
    const { isTouch } = useShellMode();
    const body = (
        <>
            <span className="flex min-w-5 shrink-0 items-center justify-center" aria-hidden="true">
                {leading ?? (Icon ? <Icon size={18} className="text-[var(--row-tone)]" /> : null)}
            </span>
            <span className="min-w-0 flex-1 truncate">{children}</span>
            {detail}
            <ChevronRight size={16} className="shrink-0 text-twilight-text-soft/90" aria-hidden="true" />
        </>
    );
    const style = { "--row-tone": tone ?? "var(--accent-primary)" } as CSSProperties;
    return to ? (
        <Link
            to={to}
            prefetch="intent"
            onClick={(event) => {
                onClick?.();
                if (!isTouch || !isPlainClick(event) || !("startViewTransition" in document)) return;
                event.preventDefault();
                markPush();
                // Not `<Link viewTransition>`: the router replays that on Back, flashing the page a swipe just left.
                document.startViewTransition(() => navigate(to, { flushSync: true }));
            }}
            className={ROW}
            style={style}
        >
            {body}
        </Link>
    ) : (
        <button type="button" onClick={onClick} className={ROW} style={style}>
            {body}
        </button>
    );
}
