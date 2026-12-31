import { useRoutineDueCount } from "../../hooks/habits/use-routine-due-count";
import { ActivityBadge } from "../primitives/ActivityBadge";
import type { ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { m } from "framer-motion";
import { Bell, Calendar, Flame, Inbox, LayoutGrid, Search } from "lucide-react";
import { AssistantSigil } from "../assistant/AssistantSigil";
import { Tip } from "../primitives/Tooltip";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import { useNotificationCenter } from "../../hooks/notifications/use-notification-center";

import { useAssistantStore } from "../../stores/assistant-store";
import { useUtilityNavigation } from "../../hooks/ui/use-utility-navigation";
import { useLensScrub } from "../../hooks/ui/use-lens-scrub";
import { useHoldTip } from "../../hooks/ui/use-hold-tip";
import { FLOATING_SURFACE } from "../primitives/menu-styles";

const TABS = [
    { to: "/", label: "Capture", icon: Inbox },
    { to: "/schedule", label: "Schedule", icon: Calendar },
    { to: "/routines", label: "Routines", icon: Flame },
    { to: "/browse", label: "Browse", icon: LayoutGrid },
];

const SLOT_LABELS = [...TABS.slice(0, 2).map((t) => t.label), "Ask assistant", ...TABS.slice(2).map((t) => t.label)];

function HoldTip({ slot }: { slot: number }) {
    // The dock's 6px padding and 4px gaps around five equal slots.
    const cell = "((100% - 28px) / 5)";
    return (
        <span
            aria-hidden="true"
            data-hold-tip
            style={{ left: `calc(6px + ${slot} * (${cell} + 4px) + ${cell} / 2)` }}
            className={`${FLOATING_SURFACE} pointer-events-none absolute bottom-full mb-3 -translate-x-1/2 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium text-twilight-text animate-in fade-in zoom-in-90 slide-in-from-bottom-1 duration-150 motion-reduce:animate-none`}
        >
            {SLOT_LABELS[slot]}
            <span className="absolute left-1/2 top-full size-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-[2px] bg-twilight-surface" />
        </span>
    );
}

export function MobileTabBar() {
    const tip = useHoldTip(SLOT_LABELS.length);
    const routineDueCount = useRoutineDueCount();
    const { pathname } = useLocation();
    const { assistantPanelOpen, toggleAssistantPanel, replyUnread } = useAssistantStore();
    const unread = replyUnread && !assistantPanelOpen;
    const primary = TABS.slice(0, -1).some((tab) => tab.to === pathname);
    const activeIndex = TABS.findIndex((tab) => pathname === tab.to || (tab.to === "/browse" && !primary));
    const navigate = useNavigate();
    const { trackRef, lens, handlers, hoverIndex, held } = useLensScrub({
        activeIndex,
        onCommit: (i) => void navigate(TABS[i].to),
        rememberAs: "dock",
    });
    return (
        <nav
            aria-label="Primary navigation"
            className="mobile-tab-bar safe-bottom layer-shell-header shrink-0 pt-2"
            style={tip.slot === null ? undefined : { zIndex: "var(--z-floating-ui)" }}
        >
            <div
                className="relative mx-auto w-full max-w-sm"
                {...tip.handlers}
                onContextMenu={(e) => e.preventDefault()}
            >
                {tip.slot !== null && <HoldTip key={tip.slot} slot={tip.slot} />}
                <div
                    ref={trackRef}
                    {...handlers}
                    data-held={held || undefined}
                    className="mobile-dock glass glass-edge relative flex w-full touch-none items-stretch gap-1 rounded-full p-1.5"
                >
                    <m.span
                        aria-hidden="true"
                        className="dock-lens glass-edge pointer-events-none absolute inset-y-1.5 left-0 rounded-full"
                        style={{ x: lens.x, width: lens.width, scaleX: lens.scaleX, scaleY: lens.scaleY }}
                    />
                    {[...TABS.slice(0, 2), null, ...TABS.slice(2)].map((tab) => {
                        if (!tab)
                            return (
                                <div
                                    key="assistant"
                                    data-lens-exclude
                                    className="relative flex flex-1 items-center justify-center"
                                >
                                    <Tip label="Ask assistant" side="top">
                                        <button
                                            type="button"
                                            aria-label={unread ? "Ask assistant, new reply" : "Ask assistant"}
                                            aria-haspopup="dialog"
                                            aria-expanded={assistantPanelOpen}
                                            onClick={toggleAssistantPanel}
                                            className="flex size-13 shrink-0 cursor-pointer items-center justify-center rounded-full accent-fill press"
                                        >
                                            <AssistantSigil size={30} notice={unread} />
                                        </button>
                                    </Tip>
                                </div>
                            );
                        const { to, label, icon: Icon } = tab;
                        const index = TABS.indexOf(tab);
                        const active = index === activeIndex;
                        const lit = hoverIndex === null ? active : hoverIndex === index;
                        const due = to === "/routines" && routineDueCount > 0;
                        return (
                            <Tip key={to} label={label} side="top">
                                <Link
                                    to={to}
                                    prefetch="intent"
                                    data-lens-item
                                    aria-current={active ? "page" : undefined}
                                    aria-label={due ? `${label}, ${routineDueCount} due today` : label}
                                    className={`relative flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-full transition-colors ${lit ? "text-accent-primary" : "text-twilight-text-soft hover:bg-twilight-surface"}`}
                                >
                                    <span className="relative">
                                        <Icon
                                            size={22}
                                            strokeWidth={active ? 2.5 : 1.75}
                                            className="shrink-0"
                                            aria-hidden="true"
                                        />
                                        {due && (
                                            <ActivityBadge
                                                count={routineDueCount}
                                                className="absolute -right-2 -top-2"
                                            />
                                        )}
                                    </span>
                                </Link>
                            </Tip>
                        );
                    })}
                </div>
            </div>
        </nav>
    );
}

export function MobileHeaderActions({ onSearch, children }: { onSearch: () => void; children?: ReactNode }) {
    const { pathname } = useLocation();
    const { unreadCount } = useNotificationCenter();
    const { openNotifications } = useUtilityNavigation();
    const { isCompact, isTouch } = useShellMode();
    return (
        <div className="flex shrink-0 items-center gap-2">
            {children}
            {pathname === "/browse" && (
                <Tip label="Search">
                    <button type="button" onClick={onSearch} aria-label="Search" className="mobile-icon-button">
                        <Search size={20} aria-hidden="true" />
                    </button>
                </Tip>
            )}
            {/* A mouse gets the icon rail, which carries the bell. */}
            {isCompact && !isTouch ? null : (
                <Tip label="Notifications">
                    <button
                        type="button"
                        onClick={openNotifications}
                        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
                        className="mobile-icon-button relative"
                    >
                        <Bell size={20} aria-hidden="true" />
                        {unreadCount > 0 && <ActivityBadge count={unreadCount} className="absolute right-1 top-1" />}
                    </button>
                </Tip>
            )}
        </div>
    );
}
