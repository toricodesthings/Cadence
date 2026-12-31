import { Link, useLocation, useNavigate } from "react-router";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { useLayoutEffect, useRef, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { useShellMode } from "../../hooks/ui/use-shell-mode";

export const NAV_GROUP = "overflow-hidden rounded-2xl border border-twilight-border/60 bg-twilight-surface/40 p-1";
export const NAV_GROUP_LABEL = "px-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-twilight-text-soft/90";

const ROW =
    "flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-[11px] px-3 text-left text-[15px] text-twilight-text transition-colors hover:bg-wash/[0.04] active:bg-wash/[0.06] aria-[current=page]:bg-wash/[0.07]";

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

function rowBody({
    icon: Icon,
    leading,
    children,
    detail,
    plain,
}: {
    icon: LucideIcon | undefined;
    leading: ReactNode;
    children: ReactNode;
    detail: ReactNode;
    plain: boolean;
}) {
    return (
        <>
            <span className="flex min-w-5 shrink-0 items-center justify-center" aria-hidden="true">
                {leading ?? (Icon ? <Icon size={18} className="text-[var(--row-tone)]" /> : null)}
            </span>
            <span className="min-w-0 flex-1 truncate">{children}</span>
            {detail}
            {plain ? null : (
                <ChevronRight size={16} className="shrink-0 text-twilight-text-soft/90" aria-hidden="true" />
            )}
        </>
    );
}

// The router's promise settles before the next page is drawn, so a transition waits for this row to leave.
function usePush() {
    const navigate = useNavigate();
    const left = useRef<() => void>(undefined);
    useLayoutEffect(() => () => left.current?.(), []);
    return (to: string) => {
        markPush();
        // Not `<Link viewTransition>`: the router replays that on Back, flashing the page a swipe just left.
        document.startViewTransition(
            () =>
                new Promise<void>((drawn) => {
                    left.current = drawn;
                    setTimeout(drawn, 400);
                    void navigate(to);
                }),
        );
    };
}

export function NavigationRow({
    to,
    icon,
    leading,
    tone,
    children,
    detail,
    onClick,
    plain = false,
}: {
    to?: string;
    icon?: LucideIcon;
    leading?: ReactNode;
    tone?: string;
    children: ReactNode;
    detail?: ReactNode;
    onClick?: () => void;
    plain?: boolean;
}) {
    const push = usePush();
    const { isTouch } = useShellMode();
    const marked = useLocation().pathname === to && plain;
    const style = { "--row-tone": tone ?? "var(--accent-primary)" } as CSSProperties;
    return to ? (
        <Link
            to={to}
            prefetch="intent"
            onClick={(event) => {
                onClick?.();
                if (plain || !isTouch || !isPlainClick(event) || !("startViewTransition" in document)) return;
                event.preventDefault();
                push(to);
            }}
            aria-current={marked ? "page" : undefined}
            className={ROW}
            style={style}
        >
            {rowBody({ icon, leading, children, detail, plain })}
        </Link>
    ) : (
        <button type="button" onClick={onClick} className={ROW} style={style}>
            {rowBody({ icon, leading, children, detail, plain })}
        </button>
    );
}
