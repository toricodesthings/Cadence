import {
    CheckSquare,
    Flame,
    FolderOpen,
    Navigation,
    type LucideIcon,
    MessageSquare,
    StickyNote,
    Zap,
} from "lucide-react";
import type { SearchResult, SearchResultKind } from "../../hooks/search/use-universal-search";

const KIND_ICON: Record<SearchResultKind, LucideIcon> = {
    task: CheckSquare,
    habit: Flame,
    inbox: MessageSquare,
    project: FolderOpen,
    "focus-view": Zap,
    page: Navigation,
};

export const GROUP_LABELS: Record<string, string> = {
    pages: "Pages",
    tasks: "Tasks",
    habits: "Routines",
    captures: "Thoughts",
    projects: "Lists",
    focusViews: "Focus Views",
};

export const GROUP_ICONS: Record<(typeof GROUP_ORDER)[number], LucideIcon> = {
    pages: KIND_ICON.page,
    tasks: KIND_ICON.task,
    habits: KIND_ICON.habit,
    captures: KIND_ICON.inbox,
    projects: KIND_ICON.project,
    focusViews: KIND_ICON["focus-view"],
};

export const GROUP_ORDER = ["pages", "tasks", "habits", "captures", "projects", "focusViews"] as const;

export function SearchResultIcon({ result, size }: { result: SearchResult; size: number }) {
    const Icon = result.noteAction ? StickyNote : KIND_ICON[result.kind];
    return <Icon size={size} aria-hidden="true" />;
}

export function groupSearchResults(results: Partial<Record<(typeof GROUP_ORDER)[number], SearchResult[]>>) {
    return GROUP_ORDER.flatMap((key) => {
        const items = results[key] ?? [];
        return items.length > 0 ? [{ key, label: GROUP_LABELS[key], items }] : [];
    });
}
