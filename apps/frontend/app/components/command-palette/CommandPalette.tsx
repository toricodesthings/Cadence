import React, { useState, useEffect, useRef, useMemo } from "react";
import { Dialog, DialogCloseButton, DialogContent } from "../primitives/Dialog";
import { SearchField } from "../primitives/SearchField";
import { Search } from "lucide-react";
import { useUniversalSearch, type SearchResult } from "../../hooks/search/use-universal-search";
import { useSearchNavigation } from "../../hooks/search/use-search-navigation";
import { trackUsageEvent } from "../../lib/api/track-event";
import { DidYouMean } from "./DidYouMean";
import { groupSearchResults, SearchResultIcon } from "./search-groups";
import { SharedMark } from "../sharing/SharedMark";

interface CommandPaletteProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
    const [rawQuery, setRawQuery] = useState("");
    const [selectedIndex, setSelectedIndex] = useState(0);
    const listRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    const { results, query } = useUniversalSearch(rawQuery, open);

    useEffect(() => {
        if (open) {
            setRawQuery("");
            setSelectedIndex(0);
            requestAnimationFrame(() => inputRef.current?.focus());
            trackUsageEvent("command_palette.opened", { input_method: "keyboard" });
        }
    }, [open]);

    const groups = useMemo(() => groupSearchResults(results), [results]);
    const flatResults = groups.flatMap((group) => group.items);

    useEffect(() => {
        setSelectedIndex(0);
    }, [flatResults.length, query]);

    const searchNavigate = useSearchNavigation();
    const navigateToResult = (result: SearchResult) => searchNavigate(result, () => onOpenChange(false));

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === "ArrowDown") {
            e.preventDefault();
            setSelectedIndex((i) => Math.min(i + 1, flatResults.length - 1));
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setSelectedIndex((i) => Math.max(i - 1, 0));
        } else if (e.key === "Enter" && flatResults[selectedIndex]) {
            e.preventDefault();
            navigateToResult(flatResults[selectedIndex]);
        }
    };

    useEffect(() => {
        const el = listRef.current?.querySelector(`[data-index="${selectedIndex}"]`);
        el?.scrollIntoView({ block: "nearest" });
    }, [selectedIndex]);

    const hasQuery = query.length > 0;
    const hasResults = flatResults.length > 0;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                size="wide"
                hideCloseButton
                instant
                className="top-[min(14svh,8rem)] flex translate-y-0 flex-col gap-0 overflow-hidden p-0"
                onKeyDown={handleKeyDown}
            >
                <div
                    data-focus-container
                    className="flex min-h-18 items-center gap-3 border-b border-twilight-border px-6 py-4 transition-colors focus-within:border-accent-primary/50"
                >
                    <SearchField
                        ref={inputRef}
                        autoFocus
                        variant="bare"
                        size="lg"
                        value={rawQuery}
                        onValueChange={setRawQuery}
                        placeholder="Search tasks, routines, thoughts, pages…"
                        aria-label="Search workspace"
                        aria-controls="command-results"
                        aria-activedescendant={hasResults ? `command-option-${selectedIndex}` : undefined}
                        className="min-h-0 flex-1"
                    />
                    <DialogCloseButton className="-mr-2" aria-label="Close search" />
                </div>

                <div
                    ref={listRef}
                    id="command-results"
                    className="max-h-[min(60svh,32rem)] overflow-y-auto px-3 pb-3 pt-1 scrollbar-thin"
                    role="listbox"
                    aria-label="Search results"
                >
                    {!hasResults ? (
                        <div className="py-14 text-center">
                            {hasQuery ? (
                                <div className="text-sm text-twilight-text-muted">
                                    No results for &ldquo;{query}&rdquo;
                                    <DidYouMean query={query} onOpen={() => onOpenChange(false)} />
                                </div>
                            ) : (
                                <div className="flex flex-col items-center gap-2 text-twilight-text-muted">
                                    <Search size={28} className="mb-1 text-accent-primary" aria-hidden="true" />
                                    <p className="text-sm">Start typing to search your workspace</p>
                                    <p className="text-xs text-twilight-text-muted">
                                        Tasks, routines, captures, lists, and pages
                                    </p>
                                </div>
                            )}
                        </div>
                    ) : (
                        groups.map(({ key, label, items }) => (
                            <div key={key} role="group" aria-label={label}>
                                <div className="px-3 pb-2 pt-4 text-[11px] font-semibold uppercase tracking-[0.16em] text-twilight-text-muted">
                                    {label}
                                </div>
                                {items.map((item) => {
                                    const flatIndex = flatResults.indexOf(item);
                                    return (
                                        <button
                                            key={item.id}
                                            data-index={flatIndex}
                                            id={`command-option-${flatIndex}`}
                                            role="option"
                                            aria-selected={flatIndex === selectedIndex}
                                            onClick={() => navigateToResult(item)}
                                            className={`flex min-h-14 w-full cursor-pointer items-center gap-3.5 rounded-2xl px-3 py-2.5 text-[15px] text-twilight-text transition-colors
                                            ${flatIndex === selectedIndex ? "bg-accent-primary/10" : "hover:bg-wash/[0.04]"}
                                        `}
                                        >
                                            <div
                                                className={`flex size-9 shrink-0 items-center justify-center rounded-xl border border-wash/[0.06] bg-wash/[0.03] ${flatIndex === selectedIndex ? "text-accent-primary" : "text-twilight-text-muted"}`}
                                            >
                                                <SearchResultIcon result={item} size={16} />
                                            </div>
                                            <div className="flex-1 min-w-0 text-left">
                                                <span className="truncate block">{item.title}</span>
                                                {item.context && (
                                                    <span className="mt-0.5 block truncate text-[13px] text-twilight-text-muted">
                                                        {item.context}
                                                    </span>
                                                )}
                                            </div>
                                            {item.task && <SharedMark task={item.task} interactive={false} size={16} />}
                                        </button>
                                    );
                                })}
                            </div>
                        ))
                    )}
                </div>

                <div className="flex items-center gap-5 border-t border-twilight-border px-6 py-3.5 text-xs text-twilight-text-muted">
                    {(
                        [
                            ["↑↓", "Navigate"],
                            ["↵", "Open"],
                            ["Esc", "Close"],
                        ] as const
                    ).map(([key, label]) => (
                        <span key={label} className="flex items-center gap-1.5">
                            <kbd className="rounded-md border border-twilight-border bg-wash/[0.04] px-1.5 py-0.5 font-sans text-[11px]">
                                {key}
                            </kbd>
                            {label}
                        </span>
                    ))}
                </div>
            </DialogContent>
        </Dialog>
    );
}
