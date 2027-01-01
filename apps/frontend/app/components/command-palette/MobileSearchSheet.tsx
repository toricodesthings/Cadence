import React, { useCallback, useState, type ReactNode } from "react";
import { Clock, LayoutGrid, ListFilter, X } from "lucide-react";
import * as DropdownMenu from "../primitives/DropdownMenu";
import { FullPanel } from "../primitives/FullPanel";
import { SearchField } from "../primitives/SearchField";
import { useOnChange } from "../../hooks/core/use-on-change";
import { useSettings } from "../../hooks/core/use-settings";
import { useSearchNavigation } from "../../hooks/search/use-search-navigation";
import { useSearchSession } from "../../hooks/search/use-search-session";
import { STATIC_PAGES, type SearchResult } from "../../hooks/search/use-universal-search";
import { pushRecentSearch, readRecentSearches } from "../../lib/utils/recent-searches";
import { SharedMark } from "../sharing/SharedMark";
import { DidYouMean } from "./DidYouMean";
import { GROUP_ICONS, GROUP_LABELS, GROUP_ORDER, SearchResultIcon } from "./search-groups";

interface MobileSearchSheetProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

type Filter = "all" | (typeof GROUP_ORDER)[number];

const ROUND = "mobile-icon-button glass-button shrink-0 rounded-full bg-twilight-surface/70";

// A second line only when it says something the heading above doesn't.
function detailOf(item: SearchResult, group: string) {
    if (item.kind === "page" || item.context === group || item.context === "List") return null;
    return item.context?.replace(/^(Capture|Routines)( · Thought)?( · )?/, "") || null;
}

function Heading({ children }: { children: ReactNode }) {
    return <h3 className="px-2 pb-1 pt-4 text-sm font-semibold text-twilight-text-muted">{children}</h3>;
}

function Row({
    icon,
    title,
    detail,
    trailing,
    onClick,
}: {
    icon: ReactNode;
    title: string;
    detail?: string | null;
    trailing?: ReactNode;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-2 py-2 text-left active:bg-wash/[0.06]"
        >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-twilight-border-light text-twilight-text-soft [corner-shape:round]">
                {icon}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-base text-twilight-text">{title}</span>
                {detail ? <span className="truncate text-sm text-twilight-text-muted">{detail}</span> : null}
            </span>
            {trailing}
        </button>
    );
}

function FilterMenu({
    filter,
    onChange,
    onDone,
}: {
    filter: Filter;
    onChange: (filter: Filter) => void;
    onDone: () => void;
}) {
    const choices = [
        { key: "all" as const, label: "Everything", Icon: LayoutGrid },
        ...GROUP_ORDER.map((key) => ({ key, label: GROUP_LABELS[key], Icon: GROUP_ICONS[key] })),
    ];
    return (
        <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
                <button
                    type="button"
                    aria-label="Filter results"
                    className={`${ROUND} ${filter === "all" ? "" : "text-accent-primary"}`}
                >
                    <ListFilter size={20} aria-hidden="true" />
                </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content
                side="top"
                align="start"
                onCloseAutoFocus={(event) => {
                    event.preventDefault();
                    onDone();
                }}
            >
                {choices.map(({ key, label, Icon }) => (
                    <DropdownMenu.CheckItem
                        key={key}
                        icon={Icon}
                        label={label}
                        checked={filter === key}
                        onSelect={() => onChange(key)}
                    />
                ))}
            </DropdownMenu.Content>
        </DropdownMenu.Root>
    );
}

export function MobileSearchSheet({ open, onOpenChange }: MobileSearchSheetProps) {
    const { rawQuery, setRawQuery, inputRef, query, groups } = useSearchSession(open, "touch");
    const [stored, setStored] = useState(readRecentSearches);
    const [filter, setFilter] = useState<Filter>("all");
    const navigateToResult = useSearchNavigation();
    const keepRecent = useSettings().data?.privacy?.storeRecentSearches ?? true;

    const recent = keepRecent ? stored : [];
    const shown = filter === "all" ? groups : groups.filter((group) => group.key === filter);
    const close = () => onOpenChange(false);
    const focusInput = () => requestAnimationFrame(() => inputRef.current?.focus());

    useOnChange(open, () => {
        if (!open) return;
        setStored(readRecentSearches());
        setFilter("all");
    });

    const handleSelect = useCallback(
        (result: SearchResult) => {
            if (query && keepRecent) setStored(pushRecentSearch(query));
            navigateToResult(result, () => onOpenChange(false));
        },
        [keepRecent, query, navigateToResult, onOpenChange],
    );

    const handleSubmit = (e: React.SubmitEvent) => {
        e.preventDefault();
        const top = shown[0]?.items[0];
        if (top) handleSelect(top);
    };

    const results = shown.map(({ key, label, items }) => (
        <div key={key} role="group" aria-label={label}>
            <Heading>{label}</Heading>
            {items.map((item) => (
                <Row
                    key={item.id}
                    icon={<SearchResultIcon result={item} size={18} />}
                    title={item.title}
                    detail={detailOf(item, label)}
                    trailing={item.task && <SharedMark task={item.task} interactive={false} size={16} />}
                    onClick={() => handleSelect(item)}
                />
            ))}
        </div>
    ));

    const start = recent.length ? (
        <>
            <Heading>Recent</Heading>
            {recent.map((q) => (
                <Row
                    key={q}
                    icon={<Clock size={18} aria-hidden="true" />}
                    title={q}
                    onClick={() => {
                        setRawQuery(q);
                        focusInput();
                    }}
                />
            ))}
        </>
    ) : (
        <>
            <Heading>Go to</Heading>
            {STATIC_PAGES.map((page) => (
                <Row
                    key={page.id}
                    icon={<SearchResultIcon result={page} size={18} />}
                    title={page.title}
                    onClick={() => handleSelect(page)}
                />
            ))}
        </>
    );

    const none = (
        <div className="px-2 py-16 text-center">
            <p className="text-sm text-twilight-text-soft">No matches for &ldquo;{query}&rdquo;</p>
            <DidYouMean query={query} onOpen={close} />
        </div>
    );

    return (
        <FullPanel
            title="Search workspace"
            open={open}
            onClose={close}
            bar={
                <>
                    <FilterMenu filter={filter} onChange={setFilter} onDone={focusInput} />
                    <form
                        onSubmit={handleSubmit}
                        data-focus-container
                        className="glass glass-edge relative flex h-12 min-w-0 flex-1 items-center rounded-full px-4"
                    >
                        <SearchField
                            ref={inputRef}
                            variant="bare"
                            value={rawQuery}
                            onValueChange={setRawQuery}
                            placeholder="Search"
                            aria-label="Search workspace"
                            className="min-h-0 flex-1 px-0"
                        />
                    </form>
                    <button type="button" aria-label="Close search" onClick={close} className={ROUND}>
                        <X size={20} aria-hidden="true" />
                    </button>
                </>
            }
        >
            {!query ? start : results.length ? results : none}
        </FullPanel>
    );
}
