import { describe, expect, it } from "vitest";
import { HELP_TOPICS, helpTools } from "../../../../../src/domains/ai/tools/help";
import { PROMPT_BLOCKS } from "../../../../../src/domains/ai/prompt/prompt";

const ROUTES = [
    "/",
    "/today",
    "/schedule",
    "/events",
    "/upcoming",
    "/completed",
    "/trash",
    "/routines",
    "/weekly-review",
    "/help-feedback",
    "/changelog",
];
const SETTINGS_TABS = [
    "menu",
    "about",
    "account",
    "appearance",
    "notifications",
    "datetime",
    "tasks",
    "shortcuts",
    "assistant",
    "integrations",
    "ai",
    "location",
    "privacy",
];

const links = (text: string) => [...text.matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1]);

describe("get_cadence_help", () => {
    it("returns the topic's text", async () => {
        const tool = helpTools().get_cadence_help;
        const out = await tool.execute({ topic: "repeats" }, {
            toolCallId: "t",
            messages: [],
            context: undefined,
        } as never);
        expect(out).toEqual({ topic: "repeats", text: HELP_TOPICS.repeats });
    });

    it("uses current List names and describes the reversible Capture lifecycle", () => {
        expect(HELP_TOPICS.organizing).toContain("**Lists**");
        expect(HELP_TOPICS.organizing).toContain("**Rows**");
        expect(HELP_TOPICS.capture).toContain("Keep with no day never infers a day");
        expect(HELP_TOPICS.capture).toContain("Notes stay notes");
        expect(HELP_TOPICS.capture).toContain("Undo brings it back to Capture");
        expect(PROMPT_BLOCKS.base.join("\n")).toContain("Lists (`project`)");
    });

    it("links only to real in-app places (guide + primer)", () => {
        const all = [...Object.values(HELP_TOPICS), PROMPT_BLOCKS.base.join("\n")].flatMap(links);
        expect(all.length).toBeGreaterThan(20);
        const known = (href: string) =>
            href.startsWith("?settings=")
                ? (SETTINGS_TABS as readonly string[]).includes(href.slice("?settings=".length))
                : (ROUTES as readonly string[]).includes(href.split("?")[0]);
        expect(all.filter((href) => !known(href))).toEqual([]);
    });
});
