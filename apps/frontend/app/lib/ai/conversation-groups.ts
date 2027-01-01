import type { ConversationListItem } from "@cadence/contracts/ai";
import { formatInZone } from "@cadence/domain/time";

export const CONVERSATION_SORTS = ["newest", "oldest", "title"] as const;
export type ConversationSort = (typeof CONVERSATION_SORTS)[number];

export const toConversationSort = (saved: string | null): ConversationSort =>
    CONVERSATION_SORTS.find((sort) => sort === saved) ?? "newest";

export function sortConversations(list: ConversationListItem[], sort: ConversationSort) {
    return [...list].sort((a, b) => {
        if (sort === "title") return (a.title ?? "").localeCompare(b.title ?? "");
        const newest = (b.lastMessageAt ?? "").localeCompare(a.lastMessageAt ?? "");
        return sort === "oldest" ? -newest : newest;
    });
}

export function groupByMonth(list: ConversationListItem[], zone: string, now = new Date().toISOString()) {
    const thisYear = formatInZone(now, zone, { year: "numeric" });
    const groups: { label: string; items: ConversationListItem[] }[] = [];
    for (const item of list) {
        const at = item.lastMessageAt ?? now;
        const year = formatInZone(at, zone, { year: "numeric" });
        const month = formatInZone(at, zone, { month: "long" });
        const label = year === thisYear ? month : `${month} ${year}`;
        const last = groups.at(-1);
        if (last?.label === label) last.items.push(item);
        else groups.push({ label, items: [item] });
    }
    return groups;
}
