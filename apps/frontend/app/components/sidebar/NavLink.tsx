import { PlainNavCount } from "./PlainNavCount";
import { ActivityBadge } from "../primitives/ActivityBadge";
import { Link, useLocation } from "react-router";
import type { LucideIcon } from "lucide-react";

interface NavLinkProps {
    icon: LucideIcon;
    label: string;
    href: string;
    count?: React.ReactNode;
    countLabel?: string;
    countAppearance?: "plain" | "badge";
    showDot?: boolean;
    activeColor?: string;
    activeBg?: string;
    hoverColor?: string;
}

function trailingCount(count: React.ReactNode, appearance: "plain" | "badge") {
    return (
        count !== undefined &&
        count !== 0 &&
        (appearance === "plain" ? <PlainNavCount count={count} /> : <ActivityBadge count={count} />)
    );
}

function linkName(label: string, count: React.ReactNode, countLabel: string) {
    return typeof count === "number" ? `${label}, ${count} ${countLabel}` : label;
}

export function NavLink({
    icon: Icon,
    label,
    href,
    count,
    countLabel = "items",
    countAppearance = "badge",
    showDot,
    activeColor = "text-accent-primary",
    activeBg = "bg-accent-primary/15",
    hoverColor = "group-hover:text-accent-primary/70",
}: NavLinkProps) {
    const location = useLocation();
    const active = location.pathname === href;

    return (
        <Link
            to={href}
            prefetch="intent"
            aria-current={active ? "page" : undefined}
            aria-label={linkName(label, count, countLabel)}
            className={`
                group flex items-center gap-3 px-3 py-2.5 rounded-xl text-[15px]
                transition-colors duration-200 cursor-pointer
                ${
                    active
                        ? `${activeBg} text-twilight-text font-medium`
                        : "text-twilight-text-soft hover:text-twilight-text hover:bg-wash/[0.03]"
                }
            `}
        >
            <span className="relative shrink-0">
                <Icon
                    size={18}
                    aria-hidden="true"
                    className={`transition-colors ${active ? activeColor : `text-twilight-text-muted ${hoverColor}`}`}
                />
                {showDot && <ActivityBadge className="absolute -right-0.5 -top-0.5" />}
            </span>
            <span className="flex-1 truncate">{label}</span>
            {trailingCount(count, countAppearance)}
        </Link>
    );
}
