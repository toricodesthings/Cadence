import { useOnChange } from "../../hooks/core/use-on-change";
import { useShallow } from "zustand/react/shallow";
import { lazyDialog, lazyNamed, lazyWarm } from "../shared/lazy-named";
import { Button } from "../primitives/Button";
import { Sidebar } from "../sidebar/Sidebar";
import { IconRail } from "../sidebar/IconRail";
import { NotificationPreview } from "../notifications/NotificationPreview";
import { MobileHeaderActions, MobileTabBar } from "./MobileNavigation";
import { AnimatePresence, m } from "framer-motion";
import { useNavigate, useLocation } from "react-router";
import * as Tooltip from "../primitives/Tooltip";
import { Download, Menu, PanelLeftClose, PanelLeftOpen, PanelRightClose } from "lucide-react";
import { useNavPanel } from "../../hooks/ui/use-nav-panel";
import { useAssistantStore } from "../../stores/assistant-store";
import { useAssistantReplyWatcher } from "../../hooks/ai/use-assistant-reply-watcher";
import { useRightPanelStore, type RailView } from "../../stores/right-panel-store";
import { ResponsiveOverlayPanel } from "../shared/ResponsiveOverlayPanel";
import { RailViewToggle } from "./RailViewToggle";
import { useKeyboardShortcuts } from "../../hooks/core/use-keyboard-shortcuts";
import { Loading } from "../shared/Loading";
import { AssistantPanelSkeleton } from "../shared/DetailPanelSkeleton";
import { DeferredMount } from "../shared/DeferredMount";
import { useFindTimeStore } from "../../stores/find-time-store";
import type { CSSProperties } from "react";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useOfflineWindow } from "../../hooks/core/use-offline-window";
import { useAuthState } from "../../hooks/auth/use-auth-state";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import { useDocumentTitle } from "../../hooks/core/use-document-title";
import { useFocusViews } from "../../hooks/core/use-focus-views";
import { useSettings } from "../../hooks/core/use-settings";
import { useNotificationCenter } from "../../hooks/notifications/use-notification-center";
import { useBrowserNotifications } from "../../hooks/notifications/use-browser-notifications";
import { useNotificationTapRouting } from "../../hooks/notifications/use-open-notification";
import { useInstalledApp } from "../../hooks/ui/use-installed-app";
import { useThemeSync } from "../../hooks/ui/use-theme-sync";
import { useViewMode } from "../../hooks/ui/use-view-mode";
import { useFocusViewStore } from "../../stores/focus-view-store";
import { useTaskSelectionStore } from "../../stores/task-selection-store";
import { useNoteRoomStore } from "../../stores/note-room-store";
import { useBatchStateTransition, useTrashTasks } from "../../hooks/tasks/use-batch-state";
import { CompactPageControls } from "../shared/CompactPageControls";
import { PAGE_HEADER_SURFACE, PageHeader, PageHeaderIdentity, PhonePageHeader } from "./PageHeader";
import { ContextualAddOrb } from "../shared/ContextualAddOrb";
import type { QuickAddTab } from "../quick-add/QuickAddSurface";
import { IS_DESKTOP_RUNTIME } from "../../platform/runtime";
import { useAvailableDesktopUpdate } from "../../platform/desktop-update-state";
import { DESKTOP_LAYOUT_SCALE_DEFAULT, useDesktopLayoutScale } from "../../hooks/ui/use-desktop-layout-scale";
import { HeaderMenuClaimProvider, HeaderScaleMenu } from "./LayoutScaleMenu";
import { LegalConsentGate } from "../legal/LegalConsentGate";
import { useWorkspaceMenuStore } from "../../stores/workspace-menu-store";
import { useWorkspaceSync } from "../../hooks/core/use-workspace-sync";
import type { Season } from "../../lib/themes/season";
import { useDesktopCommandPreferences } from "../../hooks/ui/use-desktop-command-preferences";
import { useDesktopShell } from "../../hooks/ui/use-desktop-shell";
import { CommandPaletteSkeleton, MobileSearchSkeleton } from "../command-palette/search-skeletons";
import { SyncInspectorSkeleton } from "../desktop/SyncInspectorSkeleton";
import { NotificationsSheet } from "../notifications/NotificationsSheet";
import { QuickAddSkeleton } from "../quick-add/QuickAddSkeleton";
import { SettingsDialog } from "../settings/SettingsDialog";
import { ShortcutReference } from "../shared/ShortcutReference";
import { FindTimeSkeleton } from "../tasks/FindTimeSkeleton";
import { TaskNoteRoom } from "../tasks/TaskNoteRoom";
import { WorkspaceMenuSkeleton } from "./WorkspaceMenuSkeleton";

const AssistantSidePanel = lazyNamed(() => import("../assistant/AssistantSidePanel"), "AssistantSidePanel");
const FindTimeSheet = lazyWarm(() => import("../tasks/FindTimeSheet"), "FindTimeSheet", FindTimeSkeleton);
const FloatingActionBar = lazyWarm(() => import("../tasks/FloatingActionBar"), "FloatingActionBar");
const QuickAddSurface = lazyWarm(() => import("../quick-add/QuickAddSurface"), "QuickAddSurface", QuickAddSkeleton);
const CommandPalette = lazyWarm(
    () => import("../command-palette/CommandPalette"),
    "CommandPalette",
    CommandPaletteSkeleton,
);
const MobileSearchSheet = lazyWarm(
    () => import("../command-palette/MobileSearchSheet"),
    "MobileSearchSheet",
    MobileSearchSkeleton,
);
const WorkspaceMenuSheet = lazyWarm(() => import("./WorkspaceMenuSheet"), "WorkspaceMenuSheet", WorkspaceMenuSkeleton);
const SyncInspectorDialog = lazyDialog(
    () => import("../desktop/SyncInspectorDialog"),
    "SyncInspectorDialog",
    SyncInspectorSkeleton,
);

const ASSISTANT_PANEL_MOTION = { duration: 0.26, ease: [0.16, 1, 0.3, 1] as const };

const RAIL_SWITCH_MOTION = { duration: 0.34, ease: [0.16, 1, 0.3, 1] as const };

const PAGE_TITLES: Record<string, string> = {
    "/": "Capture",
    "/today": "Today",
    "/schedule": "Schedule",
    "/events": "Events",
    "/upcoming": "Upcoming",
    "/completed": "Completed",
    "/trash": "Trash",
    "/routines": "Routines",
    "/weekly-review": "Weekly Reset",
};

function AssistantShell({ width }: { width?: number }) {
    return <AssistantPanelSkeleton width={width} />;
}

interface ShellHeaderConfig {
    title?: React.ReactNode;
    icon?: React.ReactNode;
    accentColor?: string;
}

type Shell = ReturnType<typeof useShellMode>;

function useLayoutOverlays() {
    const [commandOpen, setCommandOpen] = useState(false);
    const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
    const workspaceMenuOpen = useWorkspaceMenuStore((state) => state.open);
    const setWorkspaceMenuOpen = useWorkspaceMenuStore((state) => state.setOpen);
    const [shortcutsRefOpen, setShortcutsRefOpen] = useState(false);
    const [quickAddOpen, setQuickAddOpen] = useState(false);
    const [quickAddInitialTab, setQuickAddInitialTab] = useState<QuickAddTab>("task");
    const [syncInspectorOpen, setSyncInspectorOpen] = useState(false);
    const [forceLoading, setForceLoading] = useState(false);
    return {
        commandOpen,
        setCommandOpen,
        mobileSearchOpen,
        setMobileSearchOpen,
        workspaceMenuOpen,
        setWorkspaceMenuOpen,
        shortcutsRefOpen,
        setShortcutsRefOpen,
        quickAddOpen,
        setQuickAddOpen,
        quickAddInitialTab,
        setQuickAddInitialTab,
        syncInspectorOpen,
        setSyncInspectorOpen,
        forceLoading,
        setForceLoading,
    };
}

type Overlays = ReturnType<typeof useLayoutOverlays>;

function useHeaderMenuClaims() {
    const [headerMenus, setHeaderMenus] = useState(0);
    const claimHeaderMenu = useCallback(() => {
        setHeaderMenus((count) => count + 1);
        return () => setHeaderMenus((count) => count - 1);
    }, []);
    return { headerMenus, claimHeaderMenu };
}

function useShellAssistant(railOnly: boolean, navigate: ReturnType<typeof useNavigate>) {
    const {
        assistantPanelOpen,
        assistantPanelWidth,
        setAssistantPanelWidth,
        toggleAssistantPanel,
        assistantFullscreen,
        setAssistantFullscreen,
    } = useAssistantStore(
        useShallow((state) => ({
            assistantPanelOpen: state.assistantPanelOpen,
            assistantPanelWidth: state.assistantPanelWidth,
            setAssistantPanelWidth: state.setAssistantPanelWidth,
            toggleAssistantPanel: state.toggleAssistantPanel,
            assistantFullscreen: state.assistantFullscreen,
            setAssistantFullscreen: state.setAssistantFullscreen,
        })),
    );
    useAssistantReplyWatcher();
    const { railView, setRailView } = useRightPanelStore(
        useShallow((state) => ({ railView: state.railView, setRailView: state.setRailView })),
    );
    const handleAssistantToggle = useCallback(() => {
        if (railOnly) {
            navigate("/");
            if (assistantPanelOpen) return;
        }
        toggleAssistantPanel();
    }, [assistantPanelOpen, navigate, railOnly, toggleAssistantPanel]);

    useEffect(() => {
        setRailView(assistantPanelOpen ? "assistant" : "context");
    }, [assistantPanelOpen, setRailView]);

    return {
        assistantPanelOpen,
        assistantPanelWidth,
        setAssistantPanelWidth,
        toggleAssistantPanel,
        assistantFullscreen,
        setAssistantFullscreen,
        railView,
        setRailView,
        handleAssistantToggle,
    };
}

type Assistant = ReturnType<typeof useShellAssistant>;

function useContextPanelView(contextPanelPresent: boolean, setRailView: (view: RailView) => void) {
    useEffect(() => {
        if (contextPanelPresent) setRailView("context");
        else if (useAssistantStore.getState().assistantPanelOpen) setRailView("assistant");
    }, [contextPanelPresent, setRailView]);
}

function useDeepLinkTag(isCompact: boolean, search: string, navigate: ReturnType<typeof useNavigate>) {
    const deepLinkTag = isCompact ? new URLSearchParams(search).get("tag") : null;
    useEffect(() => {
        if (deepLinkTag) navigate(`/tag/${encodeURIComponent(deepLinkTag)}`, { replace: true });
    }, [deepLinkTag, navigate]);
}

function useDebugLoading(setForceLoading: (loading: boolean) => void) {
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        let realSeason: string | null | undefined;
        const root = document.documentElement;
        const restoreSeason = () => {
            if (realSeason === undefined) return;
            if (realSeason === null) root.removeAttribute("data-loading-season");
            else root.setAttribute("data-loading-season", realSeason);
            realSeason = undefined;
        };
        const hide = () => {
            setForceLoading(false);
            restoreSeason();
        };
        const handleDebugLoading = (e: Event) => {
            const detail = (e as CustomEvent<{ duration?: number; season?: Season } | undefined>).detail;
            if (detail?.season) {
                if (realSeason === undefined) realSeason = root.getAttribute("data-loading-season");
                root.setAttribute("data-loading-season", detail.season);
            } else {
                restoreSeason();
            }
            setForceLoading(true);
            clearTimeout(timer);
            if (detail?.duration) timer = setTimeout(hide, detail.duration);
        };
        const handleEscape = (e: KeyboardEvent) => {
            if (e.key === "Escape") hide();
        };
        window.addEventListener("debug:loading", handleDebugLoading);
        window.addEventListener("keydown", handleEscape);
        return () => {
            clearTimeout(timer);
            window.removeEventListener("debug:loading", handleDebugLoading);
            window.removeEventListener("keydown", handleEscape);
        };
    }, [setForceLoading]);
}

function useAssistantHotkey(handleAssistantToggle: () => void, pathname: string) {
    useEffect(() => {
        const handleAssistantHotkey = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "i") {
                if (pathname === "/weekly-review") return;
                e.preventDefault();
                handleAssistantToggle();
            }
        };
        window.addEventListener("keydown", handleAssistantHotkey);
        return () => window.removeEventListener("keydown", handleAssistantHotkey);
    }, [handleAssistantToggle, pathname]);
}

function useFocusViewGate(settings: ReturnType<typeof useSettings>["data"]) {
    const intelligence = settings?.tasks?.intelligence;
    const off = intelligence?.nlpEnabled === false || intelligence?.focusViewsEnabled === false;
    const active = useFocusViewStore((state) => state.activeDefinition !== null);
    const clear = useFocusViewStore((state) => state.clearActiveDefinition);
    useEffect(() => {
        if (off && active) clear();
    }, [off, active, clear]);
}

function pageTitleFor(pageTitle: string | undefined, pathname: string) {
    return pageTitle ?? (pathname.startsWith("/project/") ? "List" : (PAGE_TITLES[pathname] ?? "Cadence"));
}

function hasSidebarToggle(isPhone: boolean, pathname: string) {
    return isPhone || !["/schedule", "/routines", "/events"].includes(pathname);
}

function authGate({
    forceLoading,
    requireAuth,
    status,
    isAuthenticated,
    beginAuthRecovery,
    navigate,
}: {
    forceLoading: boolean;
    requireAuth: boolean;
    status: ReturnType<typeof useAuthState>["status"];
    isAuthenticated: boolean;
    beginAuthRecovery: ReturnType<typeof useAuthState>["beginAuthRecovery"];
    navigate: ReturnType<typeof useNavigate>;
}) {
    if (forceLoading || (requireAuth && (status === "bootstrapping" || status === "refreshing"))) {
        return <Loading />;
    }

    if (requireAuth && status === "recoverable_error") {
        return (
            <div className="min-h-screen flex items-center justify-center bg-twilight px-6">
                <div className="max-w-md rounded-3xl border border-twilight-border bg-twilight-surface/85 p-8 text-center">
                    <h1 className="font-display text-2xl text-twilight-text">Session expired</h1>
                    <p className="mt-3 text-sm text-twilight-text-muted">
                        Your session could not be restored automatically.
                    </p>
                    <div className="mt-6 flex items-center justify-center gap-3">
                        <button
                            onClick={() => void beginAuthRecovery()}
                            className="rounded-xl bg-accent-primary/15 px-4 py-2 text-sm font-medium text-accent-primary"
                        >
                            Retry
                        </button>
                        <button
                            onClick={() => void navigate("/auth/sign-in", { replace: true })}
                            className="rounded-xl border border-twilight-border px-4 py-2 text-sm text-twilight-text-soft"
                        >
                            Sign in
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    if (requireAuth && !isAuthenticated) {
        return <Loading />;
    }
    return null;
}

function canCloseRail(
    isWide: boolean,
    pathname: string,
    { assistantInRail }: { assistantInRail: boolean },
    sidePanelPresent: boolean,
    onCloseSidePanel: (() => void) | undefined,
) {
    return isWide && pathname !== "/" && (assistantInRail || (sidePanelPresent && Boolean(onCloseSidePanel)));
}

// The dock is a touch control; a narrow window with a mouse keeps the desktop's icon rail.
function hasDock(shell: Shell, railOnly: boolean) {
    return shell.isCompact && shell.isTouch && !railOnly;
}

function tabBar(dock: boolean) {
    return dock && <MobileTabBar />;
}

function shellClass(dock: boolean) {
    return `h-dvh overflow-hidden relative ${dock ? "compact-navigation-shell" : "pt-[env(safe-area-inset-top)]"}`;
}

function showsAddOrb(isPhone: boolean, railOnly: boolean, hidden: boolean, pathname: string) {
    const isUtilityPage = pathname === "/browse";
    return isPhone && !railOnly && !hidden && !isUtilityPage;
}

function headerIdentityOf(shellHeader: ShellHeaderConfig | undefined, pageTitle: string) {
    return {
        title: shellHeader?.title ?? pageTitle,
        icon: shellHeader?.icon,
        accentColor: shellHeader?.accentColor,
    };
}

function compactHeaderActions(openSearch: () => void, inline: boolean, headerRight: React.ReactNode) {
    return <MobileHeaderActions onSearch={openSearch}>{inline ? headerRight : null}</MobileHeaderActions>;
}

function railLayout(isWide: boolean, assistant: Assistant, sidePanelPresent: boolean) {
    const assistantInRail =
        isWide && assistant.assistantPanelOpen && (assistant.railView === "assistant" || !sidePanelPresent);
    return {
        assistantInRail,
        contextInRail: isWide && !assistantInRail,
        railToggleVisible: isWide && sidePanelPresent && !assistantInRail,
    };
}

function headerActionsFor({
    shell,
    navigate,
    desktopUpdate,
    headerMenus,
    headerCenter,
    headerRight,
    customSidebar,
    closeRailControl,
}: {
    shell: Shell;
    navigate: ReturnType<typeof useNavigate>;
    desktopUpdate: ReturnType<typeof useAvailableDesktopUpdate>;
    headerMenus: number;
    headerCenter: React.ReactNode;
    headerRight: React.ReactNode;
    customSidebar: React.ReactNode;
    closeRailControl: React.ReactNode;
}) {
    const desktopApp = IS_DESKTOP_RUNTIME && shell.isDesktop;
    const desktopStatus = desktopApp && desktopUpdate ? updateButton(desktopUpdate.version, navigate) : null;
    const scaleMenu = desktopApp && headerMenus === 0 ? <HeaderScaleMenu /> : null;

    return headerActionList({
        desktopStatus,
        scaleMenu,
        headerCenter,
        headerRight,
        previewSlot: shell.isLaptop && customSidebar !== undefined,
        closeRailControl,
    });
}

function updateButton(version: string, navigate: ReturnType<typeof useNavigate>) {
    return (
        <button
            type="button"
            onClick={() => void navigate("?settings=about")}
            className="hidden h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border surface-control-accent border-accent-primary/25 px-3 text-[13px] font-medium text-accent-primary transition-colors lg:flex"
        >
            <Download size={14} aria-hidden="true" />
            Update {version}
        </button>
    );
}

function headerActionList({
    desktopStatus,
    scaleMenu,
    headerCenter,
    headerRight,
    previewSlot,
    closeRailControl,
}: {
    desktopStatus: React.ReactNode;
    scaleMenu: React.ReactNode;
    headerCenter: React.ReactNode;
    headerRight: React.ReactNode;
    previewSlot: boolean;
    closeRailControl: React.ReactNode;
}) {
    const actions = [desktopStatus, headerCenter, headerRight, scaleMenu, previewSlot, closeRailControl];
    if (!actions.some(Boolean)) return null;
    return (
        <>
            {desktopStatus}
            {desktopStatus && (headerCenter || headerRight) ? (
                <div className="h-4 w-px bg-wash/[0.08]" aria-hidden="true" />
            ) : null}
            {headerCenter}
            {headerRight}
            {scaleMenu}
            {previewSlot && <NotificationPreview side="bottom" placement="header" />}
            {closeRailControl}
        </>
    );
}

function workspaceButton(leading: React.ReactNode, overlays: Overlays) {
    const { workspaceMenuOpen, setWorkspaceMenuOpen } = overlays;
    return (
        leading ?? (
            <Tooltip.Tip label="Workspace menu">
                <button
                    type="button"
                    onClick={() => setWorkspaceMenuOpen(true)}
                    aria-label="Open workspace menu"
                    aria-haspopup="dialog"
                    aria-expanded={workspaceMenuOpen}
                    className="mobile-icon-button shrink-0"
                >
                    <Menu size={20} aria-hidden="true" />
                </button>
            </Tooltip.Tip>
        )
    );
}

function compactPageControls(
    headerCenter: React.ReactNode,
    headerRight: React.ReactNode,
    compactHeaderRightInline: boolean,
) {
    if (!headerCenter && !(headerRight && !compactHeaderRightInline)) return null;
    return (
        <CompactPageControls
            primaryControl={headerCenter}
            secondaryControl={compactHeaderRightInline ? undefined : headerRight}
            sticky
            compressedOnScroll
        />
    );
}

function closeRailButton(
    canClose: boolean,
    assistantPanelOpen: boolean,
    toggleAssistantPanel: () => void,
    onCloseSidePanel?: () => void,
) {
    if (!canClose) return null;
    return (
        <Tooltip.Tip label="Close side panel" side="bottom">
            <Button
                variant="ghost"
                size="icon"
                type="button"
                aria-label="Close side panel"
                className="btn-icon rounded-2xl"
                onClick={() => {
                    onCloseSidePanel?.();
                    if (assistantPanelOpen) toggleAssistantPanel();
                }}
            >
                <PanelRightClose size={18} aria-hidden="true" />
            </Button>
        </Tooltip.Tip>
    );
}

function sideNavigation({
    railOnly,
    shell,
    customSidebar,
    openSearch,
    overlays,
    onAssistantOpen,
}: {
    railOnly: boolean;
    shell: Shell;
    customSidebar: React.ReactNode;
    openSearch: () => void;
    overlays: Overlays;
    onAssistantOpen: () => void;
}) {
    const { setQuickAddInitialTab, setQuickAddOpen } = overlays;
    const openQuickAdd = () => {
        setQuickAddInitialTab("task");
        setQuickAddOpen(true);
    };
    if (railOnly || (shell.isCompact && !shell.isTouch)) {
        return (
            <aside
                className="layer-shell-base h-full shrink-0 overflow-y-auto scrollbar-none safe-bottom"
                aria-label="Application navigation"
            >
                <IconRail
                    className="h-auto min-h-full"
                    onSearchOpen={openSearch}
                    // Beside a narrow window's add orb, which knows the page, a second + is a duplicate.
                    onQuickAddOpen={shell.isCompact && !railOnly ? undefined : openQuickAdd}
                    onAssistantOpen={onAssistantOpen}
                />
            </aside>
        );
    }
    if (shell.isCompact) return null;
    if (customSidebar !== undefined) return customSidebar;
    return <Sidebar mode={shell.mode} onSearchOpen={openSearch} onQuickAddOpen={openQuickAdd} />;
}

function sidebarToggle(navPanel: ReturnType<typeof useNavPanel>) {
    return (
        <Button
            variant="ghost"
            size="icon"
            onClick={navPanel.toggle}
            aria-label={navPanel.open ? "Collapse navigation" : "Expand navigation"}
            aria-expanded={navPanel.open}
            aria-controls="sidebar-panel"
            className="btn-icon -ml-2 rounded-2xl"
        >
            {!navPanel.open ? (
                <PanelLeftOpen size={18} aria-hidden="true" />
            ) : (
                <PanelLeftClose size={18} aria-hidden="true" />
            )}
        </Button>
    );
}

function pageHeader({
    hideHeader,
    railOnly,
    shell,
    navPanel,
    identity,
    menuButton,
    compactActions,
    compactControls,
    hasCustomSidebar,
    controlsSidebarPanel,
    actions,
}: {
    hideHeader: boolean;
    railOnly: boolean;
    shell: Shell;
    navPanel: ReturnType<typeof useNavPanel>;
    identity: { title: React.ReactNode; icon?: React.ReactNode; accentColor?: string };
    menuButton: React.ReactNode;
    compactActions: React.ReactNode;
    compactControls: React.ReactNode;
    hasCustomSidebar: boolean;
    controlsSidebarPanel: boolean;
    actions: React.ReactNode;
}) {
    if (hideHeader || railOnly) return null;
    if (shell.isPhone) {
        return (
            <PhonePageHeader title={identity.title} leading={menuButton} actions={compactActions}>
                {compactControls}
            </PhonePageHeader>
        );
    }
    if (shell.isCompact) {
        return (
            <header className={PAGE_HEADER_SURFACE}>
                <div className="safe-header-top px-4 pb-3">
                    <div className="flex w-full flex-col gap-2">
                        <div className="flex min-h-11 items-center justify-between gap-3 sm:min-h-12">
                            <div className="flex min-w-0 flex-1 items-center gap-2">
                                <span className="-ml-1">{menuButton}</span>
                                <PageHeaderIdentity {...identity} />
                            </div>
                            {compactActions}
                        </div>
                        {compactControls}
                    </div>
                </div>
            </header>
        );
    }
    const showToggle = !hasCustomSidebar && shell.isDesktop && controlsSidebarPanel;
    return <PageHeader {...identity} leading={showToggle ? sidebarToggle(navPanel) : undefined} actions={actions} />;
}

function contextRail(contextInRail: boolean, sidePanel: React.ReactNode) {
    return (
        <m.div
            initial={false}
            inert={!contextInRail}
            animate={{ opacity: contextInRail ? 1 : 0, x: contextInRail ? 0 : -16 }}
            transition={RAIL_SWITCH_MOTION}
            style={{
                position: contextInRail ? "relative" : "absolute",
                inset: contextInRail ? undefined : 0,
                zIndex: contextInRail ? 1 : 0,
                pointerEvents: contextInRail ? "auto" : "none",
                willChange: "transform, opacity",
            }}
            className="flex h-full self-stretch items-stretch"
        >
            {sidePanel}
        </m.div>
    );
}

function assistantRailPanel(assistant: Assistant, assistantInRail: boolean) {
    return (
        <m.div
            key="assistant-side-panel"
            inert={!assistantInRail}
            initial={{ width: 0 }}
            animate={{ width: assistant.assistantPanelWidth + 4 }}
            exit={{ width: 0 }}
            transition={ASSISTANT_PANEL_MOTION}
            style={{
                willChange: "width",
                overflow: "hidden",
                position: assistantInRail ? "relative" : "absolute",
                inset: assistantInRail ? undefined : 0,
                zIndex: assistantInRail ? 1 : 0,
                pointerEvents: assistantInRail ? "auto" : "none",
            }}
            className="flex h-full self-stretch shrink-0 items-stretch"
        >
            <m.div
                initial={{ x: 16, opacity: 0 }}
                animate={{ x: assistantInRail ? 0 : 16, opacity: assistantInRail ? 1 : 0 }}
                transition={RAIL_SWITCH_MOTION}
                style={{ willChange: "transform, opacity" }}
                className="flex h-full min-w-0 flex-1 items-stretch"
            >
                <Suspense fallback={<AssistantShell width={assistant.assistantPanelWidth + 4} />}>
                    <AssistantSidePanel
                        width={assistant.assistantPanelWidth}
                        onWidthChange={assistant.setAssistantPanelWidth}
                    />
                </Suspense>
            </m.div>
        </m.div>
    );
}

function desktopRail({
    isWide,
    railOnly,
    assistant,
    layout,
    sidePanel,
    sidePanelLabel,
    onRailViewChange,
}: {
    isWide: boolean;
    railOnly: boolean;
    assistant: Assistant;
    layout: ReturnType<typeof railLayout>;
    sidePanel: React.ReactNode;
    sidePanelLabel: string;
    onRailViewChange: (next: RailView) => void;
}) {
    const { assistantInRail, contextInRail, railToggleVisible } = layout;
    if (!isWide || railOnly) return null;
    return (
        <div
            className="relative flex h-full self-stretch shrink-0 items-stretch overflow-hidden"
            style={{ "--rail-toggle-reserve": railToggleVisible ? "5.5rem" : "0px" } as CSSProperties}
        >
            {railToggleVisible ? (
                <RailViewToggle view={assistant.railView} onChange={onRailViewChange} contextLabel={sidePanelLabel} />
            ) : null}

            {contextRail(contextInRail, sidePanel)}

            <AnimatePresence initial={false}>
                {assistant.assistantPanelOpen ? assistantRailPanel(assistant, assistantInRail) : null}
            </AnimatePresence>
        </div>
    );
}

function overlayAssistant(isWide: boolean, railOnly: boolean, assistant: Assistant) {
    if (isWide || railOnly) return null;
    return (
        <ResponsiveOverlayPanel
            ariaLabel="Cadence assistant"
            open={assistant.assistantPanelOpen}
            onClose={assistant.toggleAssistantPanel}
            fill
            mode={assistant.assistantFullscreen ? "focus" : "peek"}
            onExpand={() => assistant.setAssistantFullscreen(true)}
        >
            <Suspense fallback={<AssistantShell />}>
                <AssistantSidePanel width={400} isMobile />
            </Suspense>
        </ResponsiveOverlayPanel>
    );
}

function shellDialogs({
    overlays,
    railOnly,
    selectedCount,
    noteRoomOpen,
    findTimeOpen,
    search,
    showOrb,
    touch,
}: {
    overlays: Overlays;
    railOnly: boolean;
    selectedCount: number;
    noteRoomOpen: boolean;
    findTimeOpen: boolean;
    search: string;
    showOrb: boolean;
    touch: boolean;
}) {
    const { commandOpen, setCommandOpen, workspaceMenuOpen, setWorkspaceMenuOpen } = overlays;
    const { mobileSearchOpen, setMobileSearchOpen, shortcutsRefOpen, setShortcutsRefOpen } = overlays;
    const { quickAddOpen, setQuickAddOpen, quickAddInitialTab, setQuickAddInitialTab } = overlays;
    const { syncInspectorOpen, setSyncInspectorOpen } = overlays;
    return (
        <>
            <DeferredMount active={!railOnly && selectedCount > 0}>
                <FloatingActionBar />
            </DeferredMount>
            <DeferredMount active={!railOnly && noteRoomOpen}>
                <TaskNoteRoom />
            </DeferredMount>
            <DeferredMount active={findTimeOpen}>
                <FindTimeSheet />
            </DeferredMount>
            <DeferredMount active={commandOpen}>
                <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} />
            </DeferredMount>
            <DeferredMount active={workspaceMenuOpen && !touch}>
                <WorkspaceMenuSheet open={workspaceMenuOpen && !touch} onClose={() => setWorkspaceMenuOpen(false)} />
            </DeferredMount>
            <DeferredMount active={mobileSearchOpen}>
                <MobileSearchSheet open={mobileSearchOpen} onOpenChange={setMobileSearchOpen} />
            </DeferredMount>
            <DeferredMount active={shortcutsRefOpen}>
                <ShortcutReference open={shortcutsRefOpen} onOpenChange={setShortcutsRefOpen} />
            </DeferredMount>
            <DeferredMount active={quickAddOpen}>
                <QuickAddSurface open={quickAddOpen} onOpenChange={setQuickAddOpen} initialTab={quickAddInitialTab} />
            </DeferredMount>
            <DeferredMount active={new URLSearchParams(search).has("settings")}>
                <SettingsDialog />
            </DeferredMount>
            <LegalConsentGate />
            <DeferredMount active={new URLSearchParams(search).has("notifications")}>
                <NotificationsSheet />
            </DeferredMount>
            {IS_DESKTOP_RUNTIME ? (
                <SyncInspectorDialog open={syncInspectorOpen} onOpenChange={setSyncInspectorOpen} />
            ) : null}
            {showOrb ? (
                <ContextualAddOrb
                    onOpen={(tab) => {
                        setQuickAddInitialTab(tab);
                        setQuickAddOpen(true);
                    }}
                />
            ) : null}
        </>
    );
}

const isTouchCompact = (shell: Shell) => shell.isCompact && shell.isTouch;

export function MainLayout({
    children,
    requireAuth = false,
    sidePanel,
    sidePanelActive,
    onCloseSidePanel,
    sidePanelLabel = "Panel",
    headerCenter,
    headerRight,
    compactHeaderRightInline = false,
    compactHeaderLeading,
    customSidebar,
    hideHeader = false,
    hideContextualOrb = false,
    navigationMode = "workspace",
    pageTitle,
    shellHeader,
}: {
    children: React.ReactNode;
    requireAuth?: boolean;
    sidePanel?: React.ReactNode;
    sidePanelActive?: boolean;
    onCloseSidePanel?: () => void;
    sidePanelLabel?: string;
    headerCenter?: React.ReactNode;
    headerRight?: React.ReactNode;
    compactHeaderRightInline?: boolean;
    compactHeaderLeading?: React.ReactNode;
    customSidebar?: React.ReactNode;
    hideHeader?: boolean;
    hideContextualOrb?: boolean;
    navigationMode?: "workspace" | "rail";
    pageTitle?: string;
    shellHeader?: ShellHeaderConfig;
}) {
    const navigate = useNavigate();
    const location = useLocation();
    const navPanel = useNavPanel();
    const overlays = useLayoutOverlays();
    const { setCommandOpen, setMobileSearchOpen, setShortcutsRefOpen, setQuickAddOpen, setQuickAddInitialTab } =
        overlays;
    const { setSyncInspectorOpen, setForceLoading } = overlays;
    const { status, isAuthenticated, beginAuthRecovery } = useAuthState();
    const shell = useShellMode();
    const desktopUpdate = useAvailableDesktopUpdate();
    const { headerMenus, claimHeaderMenu } = useHeaderMenuClaims();
    const railOnly = navigationMode === "rail" && !shell.isCompact;
    const assistant = useShellAssistant(railOnly, navigate);
    const { assistantPanelOpen, toggleAssistantPanel, setRailView, handleAssistantToggle } = assistant;

    const contextPanelPresent = sidePanelActive ?? Boolean(sidePanel);
    useContextPanelView(contextPanelPresent, setRailView);

    useDeepLinkTag(shell.isCompact, location.search, navigate);
    useFocusViews();
    useOfflineWindow();
    const { data: settings } = useSettings();
    const { view, setView } = useViewMode();
    const { selectedTaskIds, clearSelection } = useTaskSelectionStore(
        useShallow((state) => ({ selectedTaskIds: state.selectedTaskIds, clearSelection: state.clearSelection })),
    );
    const noteRoomOpen = useNoteRoomStore((state) => state.taskId !== null);
    const findTimeOpen = useFindTimeStore((state) => state.request !== null);
    const batchState = useBatchStateTransition();
    const trashTasks = useTrashTasks();
    const { stepLayoutScale, setLayoutScale } = useDesktopLayoutScale();
    const { sync } = useWorkspaceSync();
    const { preferences } = useDesktopCommandPreferences();

    useDebugLoading(setForceLoading);

    useAssistantHotkey(handleAssistantToggle, location.pathname);

    const useTouchSearch = isTouchCompact(shell);

    const openSearch = useCallback(() => {
        if (useTouchSearch) {
            setMobileSearchOpen(true);
        } else {
            setCommandOpen(true);
        }
    }, [useTouchSearch, setCommandOpen, setMobileSearchOpen]);

    useKeyboardShortcuts({
        onCommandPalette: () => {
            if (useTouchSearch) {
                setMobileSearchOpen((open) => !open);
            } else {
                setCommandOpen((open) => !open);
            }
        },
        onQuickAdd: () => {
            setQuickAddInitialTab("task");
            setQuickAddOpen(true);
        },
        onFocusSearch: () => openSearch(),
        onToggleView: () => setView(view === "list" ? "kanban" : "list"),
        onCompleteTask: () => {
            const ids = Array.from(selectedTaskIds);
            if (ids.length === 0) return;
            batchState.mutate({ taskIds: ids, state: "COMPLETE" }, { onSuccess: clearSelection });
        },
        onArchiveTask: () => {
            const ids = Array.from(selectedTaskIds);
            if (ids.length === 0) return;
            trashTasks(ids, clearSelection);
        },
        onLayoutScaleIncrease: () => IS_DESKTOP_RUNTIME && void stepLayoutScale(1),
        onLayoutScaleDecrease: () => IS_DESKTOP_RUNTIME && void stepLayoutScale(-1),
        onLayoutScaleReset: () => IS_DESKTOP_RUNTIME && void setLayoutScale(DESKTOP_LAYOUT_SCALE_DEFAULT),
        onShortcutReference: () => setShortcutsRefOpen((o) => !o),
    });

    const { allNotifications, unreadCount } = useNotificationCenter();
    useBrowserNotifications(allNotifications);
    useNotificationTapRouting();
    useInstalledApp(unreadCount);

    useThemeSync();

    useFocusViewGate(settings);

    useOnChange(useTouchSearch, () => {
        setCommandOpen(false);
        setMobileSearchOpen(false);
    });

    useDesktopShell({
        setCommandOpen,
        setSyncInspectorOpen,
        sync,
        stepLayoutScale,
        setLayoutScale,
        quickCaptureShortcutEnabled: preferences.quickCaptureShortcutEnabled,
    });

    const controlsSidebarPanel = hasSidebarToggle(shell.isPhone, location.pathname);

    const resolvedPageTitle = pageTitleFor(pageTitle, location.pathname);
    useDocumentTitle(`${resolvedPageTitle} · Cadence`);

    const gate = authGate({
        forceLoading: overlays.forceLoading,
        requireAuth,
        status,
        isAuthenticated,
        beginAuthRecovery,
        navigate,
    });
    if (gate) return gate;

    const rail = railLayout(shell.isWide, assistant, contextPanelPresent);

    const handleRailViewChange = (next: RailView) => {
        if (next === "assistant" && !assistantPanelOpen) {
            toggleAssistantPanel();
            return;
        }
        setRailView(next);
    };

    const headerIdentity = headerIdentityOf(shellHeader, resolvedPageTitle);

    const menuButton = workspaceButton(compactHeaderLeading, overlays);
    const compactActions = compactHeaderActions(openSearch, compactHeaderRightInline, headerRight);
    const compactControls = compactPageControls(headerCenter, headerRight, compactHeaderRightInline);

    const closeRailControl = closeRailButton(
        canCloseRail(shell.isWide, location.pathname, rail, contextPanelPresent, onCloseSidePanel),
        assistantPanelOpen,
        toggleAssistantPanel,
        onCloseSidePanel,
    );

    const headerActions = headerActionsFor({
        shell,
        navigate,
        desktopUpdate,
        headerMenus,
        headerCenter,
        headerRight,
        customSidebar,
        closeRailControl,
    });

    return (
        <HeaderMenuClaimProvider value={claimHeaderMenu}>
            <div className={shellClass(hasDock(shell, railOnly))}>
                <div className="flex h-full relative">
                    {sideNavigation({
                        railOnly,
                        shell,
                        customSidebar,
                        openSearch,
                        overlays,
                        onAssistantOpen: handleAssistantToggle,
                    })}

                    <div className="flex min-w-0 flex-1 flex-col min-h-0">
                        {pageHeader({
                            hideHeader,
                            railOnly,
                            shell,
                            navPanel,
                            identity: headerIdentity,
                            menuButton,
                            compactActions,
                            compactControls,
                            hasCustomSidebar: customSidebar !== undefined,
                            controlsSidebarPanel,
                            actions: headerActions,
                        })}

                        <main className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</main>
                        {tabBar(hasDock(shell, railOnly))}
                    </div>

                    {desktopRail({
                        isWide: shell.isWide,
                        railOnly,
                        assistant,
                        layout: rail,
                        sidePanel,
                        sidePanelLabel,
                        onRailViewChange: handleRailViewChange,
                    })}

                    {overlayAssistant(shell.isWide, railOnly, assistant)}
                </div>
            </div>

            {shellDialogs({
                overlays,
                railOnly,
                selectedCount: selectedTaskIds.size,
                noteRoomOpen,
                findTimeOpen,
                search: location.search,
                touch: useTouchSearch,
                showOrb: showsAddOrb(shell.isPhone, railOnly, hideContextualOrb, location.pathname),
            })}
        </HeaderMenuClaimProvider>
    );
}
