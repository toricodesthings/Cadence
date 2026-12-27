import * as React from "react";
import { useSearchParams } from "react-router";
import { LayoutGrid, X, type LucideIcon } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../primitives/Dialog";
import { SearchField } from "../primitives/SearchField";
import { Tip } from "../primitives/Tooltip";
import { cn } from "../../lib/utils";
import { flushAllPendingSettingsMutations } from "../../hooks/core/use-settings";

import { SETTINGS_CATEGORIES, settingsTab, type TabId } from "./settings-categories";
import { LazySettingsContent } from "./LazySettingsContent";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import { SettingsSheet } from "./SettingsSheet";
import { ChipScroller } from "../shared/ChipScroller";

interface OverviewItem {
    id: string;
    label: string;
    icon: LucideIcon;
    summary: string;
}

interface OverviewGroup {
    label: string;
    items: OverviewItem[];
}

function overviewSummary(keywords: readonly string[] | undefined): string {
    if (!keywords?.length) return "";
    return keywords
        .slice(0, 3)
        .map((k) => k.charAt(0).toUpperCase() + k.slice(1))
        .join(" · ");
}

function buildOverviewGroups(needle: string): OverviewGroup[] {
    const groups: OverviewGroup[] = [];
    for (const item of SETTINGS_CATEGORIES) {
        if (item.isHeader) {
            groups.push({ label: item.label, items: [] });
            continue;
        }
        if (!item.id || !item.icon) continue;
        if (needle && ![item.label, ...(item.keywords ?? [])].some((t) => t.toLowerCase().includes(needle))) continue;
        groups.at(-1)?.items.push({
            id: item.id,
            label: item.label,
            icon: item.icon,
            summary: overviewSummary(item.keywords),
        });
    }
    return groups.filter((group) => group.items.length > 0);
}

function SettingsOverview({
    activeTab,
    needle,
    searchQuery,
    onSelect,
}: {
    activeTab: string;
    needle: string;
    searchQuery: string;
    onSelect: (tabId: string) => void;
}) {
    const groups = buildOverviewGroups(needle);
    if (groups.length === 0) {
        return (
            <p className="py-8 text-center text-sm text-twilight-text-soft">
                No settings match “{searchQuery.trim()}”.
            </p>
        );
    }
    return (
        <div className="space-y-6">
            {groups.map((group) => (
                <section key={group.label} aria-label={group.label} className="space-y-2">
                    <h3 className="px-1 text-xs font-semibold uppercase tracking-[0.18em] text-twilight-text-soft">
                        {group.label}
                    </h3>
                    <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
                        {group.items.map((item) => {
                            const Icon = item.icon;
                            const isActive = activeTab === item.id;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => onSelect(item.id)}
                                    className={cn(
                                        "group flex items-start gap-3 rounded-2xl border p-3 text-left transition-colors cursor-pointer",
                                        isActive
                                            ? "border-accent-primary/35 bg-accent-primary/10 text-twilight-text"
                                            : "border-twilight-border/50 bg-wash/[0.03] text-twilight-text hover:border-twilight-border-light hover:bg-wash/[0.06]",
                                    )}
                                >
                                    <span
                                        className={cn(
                                            "flex size-9 shrink-0 items-center justify-center rounded-xl border",
                                            isActive
                                                ? "border-accent-primary/30 bg-accent-primary/15 text-accent-primary"
                                                : "border-wash/[0.06] bg-wash/[0.04] text-twilight-text-muted group-hover:text-twilight-text",
                                        )}
                                    >
                                        <Icon size={17} aria-hidden="true" />
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm font-medium">{item.label}</span>
                                        {item.summary ? (
                                            <span className="mt-0.5 block truncate text-xs text-twilight-text-muted">
                                                {item.summary}
                                            </span>
                                        ) : null}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </section>
            ))}
        </div>
    );
}

type SettingsCategoryItem = (typeof SETTINGS_CATEGORIES)[number];

function StackedSettingsBar({
    searchQuery,
    onSearchChange,
    matches,
    activeTab,
    showOverview,
    onToggleOverview,
    onSelectTab,
    onClose,
}: {
    searchQuery: string;
    onSearchChange: (value: string) => void;
    matches: SettingsCategoryItem[];
    activeTab: string;
    showOverview: boolean;
    onToggleOverview: () => void;
    onSelectTab: (tabId: string) => void;
    onClose: () => void;
}) {
    return (
        <div className="flex shrink-0 flex-col gap-4 border-b border-twilight-border/70 bg-twilight-surface-muted/70 px-6 pb-4 pt-6">
            <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                    <SearchField
                        placeholder="Search settings"
                        aria-label="Search settings"
                        value={searchQuery}
                        onValueChange={onSearchChange}
                    />
                </div>
                <button
                    type="button"
                    className="btn-icon shrink-0 rounded-full border border-twilight-border-light text-twilight-text-soft hover:bg-wash/[0.06] hover:text-twilight-text cursor-pointer"
                    onClick={onClose}
                    aria-label="Close settings"
                >
                    <X className="h-4 w-4" aria-hidden="true" />
                </button>
            </div>
            <nav aria-label="Settings sections" className="flex items-start gap-2">
                <Tip label="All settings" side="bottom">
                    <button
                        type="button"
                        onClick={onToggleOverview}
                        aria-label="All settings"
                        aria-pressed={showOverview}
                        className={cn(
                            "flex h-9 shrink-0 items-center justify-center rounded-full border px-3 text-sm transition-colors cursor-pointer",
                            showOverview
                                ? "border-accent-primary/40 bg-accent-primary/15 text-accent-primary"
                                : "border-twilight-border/60 bg-wash/[0.04] text-twilight-text-soft hover:bg-wash/[0.08] hover:text-twilight-text",
                        )}
                    >
                        <LayoutGrid size={16} aria-hidden="true" />
                    </button>
                </Tip>
                <span aria-hidden="true" className="mt-2 h-5 w-px shrink-0 bg-twilight-border/60" />
                <ChipScroller showScrollbar className="min-w-0 flex-1 pb-1">
                    {matches.map((item) => {
                        const Icon = item.icon;
                        if (!Icon || !item.id) return null;
                        const isActive = !showOverview && activeTab === item.id;
                        return (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => onSelectTab(item.id!)}
                                className={cn(
                                    "flex shrink-0 items-center gap-2 rounded-full px-3 py-2 text-sm transition-colors cursor-pointer",
                                    isActive
                                        ? "bg-wash/[0.1] text-twilight-text font-medium"
                                        : "text-twilight-text-soft hover:bg-wash/[0.05] hover:text-twilight-text",
                                )}
                            >
                                <Icon
                                    className={cn(
                                        "h-4 w-4",
                                        isActive ? "text-accent-primary" : "text-twilight-text-muted",
                                    )}
                                    aria-hidden="true"
                                />
                                {item.label}
                            </button>
                        );
                    })}
                </ChipScroller>
            </nav>
        </div>
    );
}

function DesktopSettingsSidebar({
    searchQuery,
    onSearchChange,
    needle,
    matches,
    activeTab,
    onSelectTab,
}: {
    searchQuery: string;
    onSearchChange: (value: string) => void;
    needle: string;
    matches: SettingsCategoryItem[];
    activeTab: string;
    onSelectTab: (tabId: string) => void;
}) {
    return (
        <div
            data-settings-sidebar
            className="flex w-[clamp(14rem,23%,16.5rem)] shrink-0 flex-col gap-6 overflow-y-auto border-r border-twilight-border/70 bg-twilight-surface-muted/70 px-4 py-8"
        >
            <div className="px-2">
                <SearchField
                    placeholder="Search settings"
                    aria-label="Search settings"
                    value={searchQuery}
                    onValueChange={onSearchChange}
                />
            </div>

            <nav className="flex flex-col gap-1 pr-2">
                {needle && matches.length === 0 && (
                    <p className="px-3 py-2 text-sm text-twilight-text-soft">
                        No settings match “{searchQuery.trim()}”.
                    </p>
                )}
                {SETTINGS_CATEGORIES.map((item, i) => {
                    if (item.isHeader) {
                        if (needle) return null;
                        return (
                            <div
                                key={`header-${i}`}
                                className="mt-4 mb-1 px-3 text-xs font-semibold uppercase tracking-[0.18em] text-twilight-text-soft"
                            >
                                {item.label}
                            </div>
                        );
                    }

                    if (needle && !matches.includes(item)) return null;

                    const Icon = item.icon;
                    if (!Icon || !item.id) return null;
                    const isActive = activeTab === item.id;

                    return (
                        <button
                            key={item.id}
                            type="button"
                            onClick={() => onSelectTab(item.id!)}
                            className={cn(
                                "flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm transition-colors cursor-pointer",
                                isActive
                                    ? "bg-wash/[0.08] text-twilight-text font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]"
                                    : "text-twilight-text-soft hover:bg-wash/[0.05] hover:text-twilight-text",
                            )}
                        >
                            <Icon
                                className={cn(
                                    "h-4 w-4",
                                    isActive ? "h-5 w-5 text-accent-primary" : "text-twilight-text-muted",
                                )}
                            />
                            {item.label}
                        </button>
                    );
                })}
            </nav>
        </div>
    );
}

export function SettingsDialog() {
    const shell = useShellMode();
    const [searchParams, setSearchParams] = useSearchParams();
    const activeTab = settingsTab(searchParams.get("settings")) as TabId | null;

    const [searchQuery, setSearchQuery] = React.useState("");
    const [showOverview, setShowOverview] = React.useState(false);
    const needle = searchQuery.trim().toLowerCase();
    const matches = SETTINGS_CATEGORIES.filter(
        (item) =>
            !item.isHeader &&
            [item.label, ...(item.keywords ?? [])].some((text) => text.toLowerCase().includes(needle)),
    );

    const handleClose = async () => {
        setShowOverview(false);
        await flushAllPendingSettingsMutations();
        const nextParams = new URLSearchParams(searchParams);
        nextParams.delete("settings");
        setSearchParams(nextParams);
    };

    const handleTabChange = async (tabId: string) => {
        setShowOverview(false);
        await flushAllPendingSettingsMutations();
        const nextParams = new URLSearchParams(searchParams);
        nextParams.set("settings", tabId);
        setSearchParams(nextParams);
    };

    if (shell.isCompact && shell.isTouch) return <SettingsSheet />;
    if (!activeTab) return null;

    const stacked = shell.isCompact;

    return (
        <Dialog open={!!activeTab} onOpenChange={(open) => !open && void handleClose()}>
            <DialogContent
                size="workspace"
                className="block !bg-panel-raised ![backdrop-filter:none] ![-webkit-backdrop-filter:none] gap-0 overflow-hidden rounded-4xl p-0"
                hideCloseButton
            >
                <DialogTitle className="sr-only">Settings</DialogTitle>
                <DialogDescription className="sr-only">
                    Modify your account and application preferences.
                </DialogDescription>

                {!stacked && (
                    <button
                        type="button"
                        className="group absolute right-5 top-5 z-10 flex flex-col items-center gap-2 cursor-pointer"
                        onClick={() => void handleClose()}
                        aria-label="Close settings"
                    >
                        <div className="btn-icon rounded-full border border-twilight-border-light bg-panel-raised/80 text-twilight-text-soft group-hover:bg-wash/[0.06] group-hover:text-twilight-text">
                            <X className="w-5 h-5" />
                        </div>
                        <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-twilight-text-muted">
                            ESC
                        </span>
                    </button>
                )}

                <div className={cn("flex h-full w-full", stacked ? "flex-col" : "flex-row")}>
                    {stacked ? (
                        <StackedSettingsBar
                            searchQuery={searchQuery}
                            onSearchChange={setSearchQuery}
                            matches={matches}
                            activeTab={activeTab}
                            showOverview={showOverview}
                            onToggleOverview={() => setShowOverview((prev) => !prev)}
                            onSelectTab={(tabId) => void handleTabChange(tabId)}
                            onClose={() => void handleClose()}
                        />
                    ) : (
                        <DesktopSettingsSidebar
                            searchQuery={searchQuery}
                            onSearchChange={setSearchQuery}
                            needle={needle}
                            matches={matches}
                            activeTab={activeTab}
                            onSelectTab={(tabId) => void handleTabChange(tabId)}
                        />
                    )}

                    <div className="settings-content-bg relative flex min-h-0 min-w-0 flex-1 flex-col items-stretch overflow-y-auto">
                        <div
                            className={cn(
                                "mx-auto min-h-full w-full max-w-[46rem]",
                                stacked ? "px-6 py-7" : "px-8 py-12 md:px-10",
                            )}
                        >
                            {stacked && showOverview ? (
                                <SettingsOverview
                                    activeTab={activeTab}
                                    needle={needle}
                                    searchQuery={searchQuery}
                                    onSelect={(tabId) => void handleTabChange(tabId)}
                                />
                            ) : (
                                <LazySettingsContent activeTab={activeTab} />
                            )}
                        </div>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
