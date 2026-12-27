import { DeferredMount } from "../shared/DeferredMount";
import { lazyNamed } from "../shared/lazy-named";
import { Fragment, useState } from "react";
import logoSvg from "../../../public/logo.svg?raw";
import { weekdayOf } from "@cadence/domain/time";
import { today } from "../../lib/utils/user-zone";
import { ActivityBadge } from "../primitives/ActivityBadge";
import { useCaptureFeed } from "../../hooks/inbox/use-capture-feed";
import {
    Search,
    Plus,
    Settings,
    Flame,
    Calendar,
    CalendarHeart,
    Inbox,
    Sprout,
    LogOut,
    LifeBuoy,
    RefreshCw,
    Info,
    ShieldCheck,
    FileText,
    History,
} from "lucide-react";

import { Link, useLocation, useNavigate } from "react-router";

import * as DropdownMenu from "../primitives/DropdownMenu";
import { Tip } from "../primitives";
import { toast } from "sonner";
import { useWorkspaceSync } from "../../hooks/core/use-workspace-sync";
import { useRoutineDueCount } from "../../hooks/habits/use-routine-due-count";
import { NotificationPreview } from "../notifications/NotificationPreview";
import { formatTime } from "../../lib/utils/date-format";
import { useAdminCapabilities } from "../../hooks/auth/use-admin-capabilities";
import { useAuthState } from "../../hooks/auth/use-auth-state";
import { useSettings } from "../../hooks/core/use-settings";
import { useSignOut } from "../../hooks/auth/use-sign-out";
import { useAssistantStore } from "../../stores/assistant-store";
import { AssistantSigil } from "../assistant/AssistantSigil";
import { CADENCE_PRIVACY_URL, CADENCE_TERMS_URL } from "../../lib/constants/app-info";
import { openExternalUrl } from "../../platform/runtime";
import { cn } from "../../lib/utils";

const DeveloperTools = lazyNamed(() => import("./DeveloperTools"), "DeveloperTools");

const NAV_LINKS = [
    {
        to: "/",
        icon: Inbox,
        label: "Capture",
        activeColor: "text-accent-nav-capture",
        activeBg: "bg-accent-nav-capture/15 glow-accent",
        hoverColor: "hover:text-accent-nav-capture/70",
        hoverBg: "hover:bg-accent-nav-capture/8 hover:glow-accent",
        notificationFn: undefined,
    },
    {
        to: "/schedule",
        icon: Calendar,
        label: "Schedule",
        activeColor: "text-accent-nav-schedule",
        activeBg: "bg-accent-nav-schedule/15 glow-accent",
        hoverColor: "hover:text-accent-nav-schedule/70",
        hoverBg: "hover:bg-accent-nav-schedule/8 hover:glow-accent",
        notificationFn: undefined,
    },
    {
        to: "/events",
        icon: CalendarHeart,
        label: "Events",
        activeColor: "text-accent-nav-schedule",
        activeBg: "bg-accent-nav-schedule/15 glow-accent",
        hoverColor: "hover:text-accent-nav-schedule/70",
        hoverBg: "hover:bg-accent-nav-schedule/8 hover:glow-accent",
        notificationFn: undefined,
    },
    {
        to: "/routines",
        icon: Flame,
        label: "Routines",
        activeColor: "text-accent-nav-habits",
        activeBg: "bg-accent-nav-habits/15 glow-accent",
        hoverColor: "hover:text-accent-nav-habits/70",
        hoverBg: "hover:bg-accent-nav-habits/8 hover:glow-accent",
        notificationFn: undefined,
    },
    {
        to: "/weekly-review",
        icon: Sprout,
        label: "Weekly Reset",
        activeColor: "text-accent-nav-upcoming",
        activeBg: "bg-accent-nav-upcoming/15 glow-accent",
        hoverColor: "hover:text-accent-nav-upcoming/70",
        hoverBg: "hover:bg-accent-nav-upcoming/8 hover:glow-accent",
        notificationFn: () => weekdayOf(today()) === 1,
    },
] as const;

const PROFILE_SUPPORT_LINKS: Array<{
    label: string;
    icon: typeof Info;
    to?: string;
    href?: string;
    settingsTab?: "about";
}> = [
    { settingsTab: "about", icon: Info, label: "About" },
    { to: "/changelog", icon: History, label: "Changelog" },
    { href: CADENCE_PRIVACY_URL, icon: ShieldCheck, label: "Privacy Policy" },
    { href: CADENCE_TERMS_URL, icon: FileText, label: "Terms of Service" },
    { to: "/help-feedback", icon: LifeBuoy, label: "Help & Feedback" },
];

type AuthState = ReturnType<typeof useAuthState>;

function ProfilePicture({
    user,
    alt,
    initialSize,
    displayName,
    failedImage,
    onFail,
}: {
    user: NonNullable<AuthState["session"]>["user"];
    alt: string;
    initialSize: string;
    displayName: string;
    failedImage: string | null;
    onFail: (image: string | null) => void;
}) {
    return user.image && failedImage !== user.image ? (
        <img
            src={user.image}
            alt={alt}
            referrerPolicy="no-referrer"
            onError={() => onFail(user.image ?? null)}
            className="w-full h-full object-cover"
        />
    ) : (
        <span className={`text-accent-primary ${initialSize} font-semibold font-display`}>
            {(displayName || user.email || "U")[0].toUpperCase()}
        </span>
    );
}

function ProfileMenu({
    authReady,
    session,
    savedName,
    onSignOut,
}: {
    authReady: boolean;
    session: AuthState["session"];
    savedName: string | undefined;
    onSignOut: ReturnType<typeof useSignOut>["signOut"];
}) {
    const navigate = useNavigate();
    const [failedImage, setFailedImage] = useState<string | null>(null);

    if (!authReady)
        return (
            <div className="w-8 h-8 rounded-full border-2 border-accent-primary border-t-transparent animate-spin opacity-50" />
        );
    if (!session)
        return (
            <Tip label="Sign in" side="right">
                <Link
                    to="/auth/sign-in"
                    aria-label="Sign in"
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-twilight-text-muted hover:text-accent-primary hover:bg-accent-primary-dim transition-colors cursor-pointer "
                >
                    <LogOut size={18} aria-hidden="true" />
                </Link>
            </Tip>
        );
    const displayName = savedName?.trim() || session.user.name || "";
    return (
        <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
                <button
                    aria-label="Profile menu"
                    className="touch-target w-11 h-11 rounded-full bg-accent-primary/10 ring-1 ring-twilight-border overflow-hidden cursor-pointer hover:ring-accent-primary/30 transition-colors flex items-center justify-center"
                >
                    <ProfilePicture
                        user={session.user}
                        alt=""
                        initialSize="text-xs"
                        displayName={displayName}
                        failedImage={failedImage}
                        onFail={setFailedImage}
                    />
                </button>
            </DropdownMenu.Trigger>

            <DropdownMenu.Content
                side="right"
                sideOffset={12}
                align="end"
                className="w-[300px] bg-twilight-surface/95 backdrop-blur-xl border border-twilight-border rounded-2xl shadow-2xl p-2 z-50 text-twilight-text data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in data-[state=closed]:fade-out data-[state=open]:zoom-in-95 data-[state=closed]:zoom-out-95 data-[state=open]:slide-in-from-left-2 data-[state=closed]:slide-out-to-left-2 duration-300"
            >
                <div className="flex flex-col items-center justify-center p-4 pb-3">
                    <div className="w-20 h-20 rounded-full bg-accent-primary/10 ring-1 ring-twilight-border mb-3 overflow-hidden flex items-center justify-center">
                        <ProfilePicture
                            user={session.user}
                            alt="Profile"
                            initialSize="text-3xl"
                            displayName={displayName}
                            failedImage={failedImage}
                            onFail={setFailedImage}
                        />
                    </div>
                    <h3 className="text-base font-medium text-twilight-text mb-0.5">{displayName || "Adventurer"}</h3>
                    <p className="text-sm text-twilight-text-muted">{session.user.email}</p>
                </div>

                <DropdownMenu.Separator className="bg-twilight-border-light" />

                <div className="p-1">
                    <DropdownMenu.Item
                        className="group flex items-center gap-3 px-3 py-2.5 text-[15px] rounded-lg hover:bg-wash/5 cursor-pointer transition-colors"
                        onSelect={() => navigate("?settings=account")}
                    >
                        <Settings
                            size={16}
                            className="text-twilight-text-muted group-data-[highlighted]:text-accent-primary"
                            aria-hidden="true"
                        />
                        <span>Preferences</span>
                    </DropdownMenu.Item>
                    {PROFILE_SUPPORT_LINKS.map(({ to, href, settingsTab, icon: Icon, label }) => (
                        <DropdownMenu.Item
                            key={to ?? href ?? settingsTab}
                            className="group flex items-center gap-3 px-3 py-2.5 text-[15px] rounded-lg hover:bg-wash/5 cursor-pointer transition-colors"
                            onSelect={() => {
                                if (href) void openExternalUrl(href);
                                else navigate(settingsTab ? `?settings=${settingsTab}` : to!);
                            }}
                        >
                            <Icon
                                size={16}
                                className="text-twilight-text-muted group-data-[highlighted]:text-accent-primary"
                                aria-hidden="true"
                            />
                            <span>{label}</span>
                        </DropdownMenu.Item>
                    ))}
                </div>

                <DropdownMenu.Separator className="bg-twilight-border-light" />

                <div className="p-1">
                    <DropdownMenu.Item
                        onSelect={() => {
                            void onSignOut().catch((error: unknown) => {
                                toast.error(error instanceof Error ? error.message : "Couldn’t sign out right now.");
                            });
                        }}
                        variant="danger"
                        className="flex items-center gap-3"
                    >
                        <LogOut size={16} aria-hidden="true" />
                        <span>Sign out</span>
                    </DropdownMenu.Item>
                </div>
            </DropdownMenu.Content>
        </DropdownMenu.Root>
    );
}

function assistantButton({
    onClick,
    replyUnread,
    panelOpen,
}: {
    onClick: () => void;
    replyUnread: boolean;
    panelOpen: boolean;
}) {
    return (
        <Tip label="Ask Assistant" side="right">
            <button
                onClick={onClick}
                aria-label={replyUnread ? "Toggle AI Assistant Panel, new reply" : "Toggle AI Assistant Panel"}
                aria-pressed={panelOpen}
                className={`btn-icon press relative cursor-pointer rounded-2xl border transition-[background-color,border-color,color,box-shadow] duration-200 ${
                    panelOpen
                        ? "accent-fill border-transparent text-[var(--primary-foreground)]"
                        : "border-accent-primary/20 bg-accent-primary/10 text-accent-primary hover:border-accent-primary/35 hover:bg-accent-primary/15"
                }`}
            >
                <AssistantSigil size={22} notice={replyUnread && !panelOpen} />
            </button>
        </Tip>
    );
}

function navCount(to: string, captureCount: number, routineDueCount: number) {
    if (to === "/") return captureCount;
    return to === "/routines" ? routineDueCount : 0;
}

function navAriaLabel(to: string, label: string, count: number) {
    if (to === "/routines" && count > 0) return `${label}, ${count} due today`;
    return to === "/" ? `${label}, ${count} items` : label;
}

export function IconRail({
    onSearchOpen,
    onQuickAddOpen,
    onAssistantOpen,
    className,
}: {
    onSearchOpen?: () => void;
    onQuickAddOpen?: () => void;
    onAssistantOpen?: () => void;
    className?: string;
}) {
    const { count: captureCount } = useCaptureFeed();
    const location = useLocation();
    const navigate = useNavigate();
    const { session, authReady } = useAuthState();
    const { data: userSettings } = useSettings();
    const { signOut, dialog: signOutDialog } = useSignOut();
    const { data: adminCapabilities } = useAdminCapabilities();
    const canUseDeveloperTools = adminCapabilities?.canUseDeveloperTools ?? false;

    const { assistantPanelOpen, toggleAssistantPanel, replyUnread } = useAssistantStore();

    const routineDueCount = useRoutineDueCount();

    return (
        <div
            className={cn(
                "icon-rail flex h-full w-[60px] flex-col items-center gap-1 border-r border-twilight-border py-3 shrink-0 overflow-y-auto scrollbar-hide [&>*]:shrink-0",
                className,
            )}
            role="navigation"
            aria-label="Icon navigation rail"
        >
            <RailLogo />

            <div className="w-[60%] h-px bg-twilight-border rounded-full my-0.5" aria-hidden="true" />

            <nav aria-label="Primary navigation" className="flex flex-col items-center gap-1 w-full px-2">
                {NAV_LINKS.map(
                    ({ to, icon: Icon, label, activeColor, activeBg, hoverColor, hoverBg, notificationFn }) => {
                        const isActive = location.pathname === to;
                        const showDot = to !== "/routines" && notificationFn?.();
                        const count = navCount(to, captureCount, routineDueCount);
                        return (
                            <Fragment key={to}>
                                {to === "/weekly-review" && (
                                    <>
                                        <div
                                            className="w-[60%] h-px bg-twilight-border rounded-full my-0.5"
                                            aria-hidden="true"
                                        />
                                        {assistantButton({
                                            onClick: onAssistantOpen ?? toggleAssistantPanel,
                                            replyUnread,
                                            panelOpen: assistantPanelOpen,
                                        })}
                                    </>
                                )}
                                <Tip label={label} side="right">
                                    <Link
                                        to={to}
                                        prefetch="intent"
                                        aria-label={navAriaLabel(to, label, count)}
                                        aria-current={isActive ? "page" : undefined}
                                        className={`
                                    btn-icon relative rounded-2xl transition-colors
                                    ${
                                        isActive
                                            ? `${activeColor} ${activeBg}`
                                            : `text-twilight-text-muted ${hoverColor} ${hoverBg}`
                                    }
                                `}
                                    >
                                        <Icon size={18} aria-hidden="true" />
                                        {count > 0 && (
                                            <ActivityBadge count={count} className="absolute -right-1 -top-1" />
                                        )}
                                        {showDot && !isActive && <ActivityBadge className="absolute right-1 top-1" />}
                                    </Link>
                                </Tip>
                            </Fragment>
                        );
                    },
                )}
            </nav>

            <Tip label="Search" side="right">
                <button
                    onClick={onSearchOpen}
                    aria-label="Search"
                    className="btn-icon rounded-2xl text-twilight-text-muted hover:text-accent-primary hover:bg-accent-primary-dim "
                >
                    <Search size={18} aria-hidden="true" />
                </button>
            </Tip>

            {onQuickAddOpen ? (
                <Tip label="Quick add" side="right">
                    <button
                        onClick={onQuickAddOpen}
                        aria-label="Quick add task"
                        className="btn-icon rounded-2xl text-twilight-text-muted hover:text-accent-primary hover:bg-accent-primary-dim "
                    >
                        <Plus size={18} aria-hidden="true" />
                    </button>
                </Tip>
            ) : null}

            <div className="flex-1" />

            <div className="w-[60%] h-px bg-twilight-border rounded-full my-0.5" aria-hidden="true" />

            <NotificationPreview />

            <Tip label="Settings" side="right">
                <button
                    onClick={() => navigate("?settings=account")}
                    aria-label="Settings"
                    className="btn-icon rounded-2xl text-twilight-text-muted hover:text-accent-primary hover:bg-accent-primary-dim "
                >
                    <Settings size={18} aria-hidden="true" />
                </button>
            </Tip>

            <SyncButton />

            <DeferredMount active={canUseDeveloperTools}>
                <DeveloperTools />
            </DeferredMount>

            <div className="w-[40%] h-px bg-twilight-border my-1 rounded-full opacity-50" aria-hidden="true" />
            <ProfileMenu
                authReady={authReady}
                session={session}
                savedName={userSettings?.profile?.name}
                onSignOut={signOut}
            />
            {signOutDialog}
        </div>
    );
}

const RAIL_LOGO_SVG = logoSvg.replace(/(id="|href="#|url\(#)lg-/g, "$1rail-lg-");

export function RailLogo() {
    return (
        <div
            className="rail-logo size-10 flex items-center justify-center mb-0.5"
            dangerouslySetInnerHTML={{ __html: RAIL_LOGO_SVG }}
        />
    );
}

function SyncButton() {
    const { sync, isSyncing, lastSyncedAt } = useWorkspaceSync();
    const tooltipText = lastSyncedAt ? `Sync · Last synced ${formatTime(lastSyncedAt.toISOString())}` : "Sync";

    return (
        <Tip label={isSyncing ? "Syncing…" : tooltipText} side="right">
            <button
                onClick={() => void sync()}
                disabled={isSyncing}
                aria-label="Sync workspace"
                className="btn-icon rounded-2xl text-twilight-text-muted hover:text-accent-primary hover:bg-accent-primary-dim disabled:opacity-50 "
            >
                <RefreshCw size={18} className={isSyncing ? "sync-spin" : ""} aria-hidden="true" />
            </button>
        </Tip>
    );
}
