import { describe, expect, it } from "vitest";
import type { ConversationListItem } from "@cadence/contracts/ai";
import { groupByMonth, sortConversations } from "../../../app/lib/ai/conversation-groups";

const chat = (title: string, lastMessageAt: string) => ({ id: title, title, lastMessageAt }) as ConversationListItem;

describe("conversation list order", () => {
    const list = [
        chat("b", "2025-12-05T12:00:00Z"),
        chat("c", "2026-12-01T03:00:00Z"),
        chat("a", "2026-12-20T12:00:00Z"),
    ];

    it("groups newest first by month in the user's zone, naming other years", () => {
        const groups = groupByMonth(sortConversations(list, "newest"), "America/Toronto", "2026-12-31T12:00:00Z");
        expect(groups.map((g) => [g.label, g.items.map((i) => i.title)])).toEqual([
            ["December", ["a"]],
            ["November", ["c"]],
            ["December 2025", ["b"]],
        ]);
    });

    it("sorts oldest first and by title", () => {
        expect(sortConversations(list, "oldest").map((c) => c.title)).toEqual(["b", "c", "a"]);
        expect(sortConversations(list, "title").map((c) => c.title)).toEqual(["a", "b", "c"]);
    });
});
