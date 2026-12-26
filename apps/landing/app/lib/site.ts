export const SITE_URL = "https://cadenceapp.cloud";
export const APP_URL = "https://dashboard.cadenceapp.cloud";
export const SIGN_IN_URL = `${APP_URL}/auth/sign-in`;
export const SIGN_UP_URL = `${APP_URL}/auth/sign-up`;
export const PRIVACY_PATH = "/privacy";
export const TERMS_PATH = "/terms";
export const CHANGELOG_PATH = "/changelog";

export const SPECULATION_RULES = JSON.stringify({
    prefetch: [
        {
            where: { href_matches: ["/", TERMS_PATH, PRIVACY_PATH, CHANGELOG_PATH] },
            eagerness: "moderate",
        },
    ],
});
export const REPO_URL = "https://github.com/toricodesthings/Cadence";
export const ISSUES_URL = `${REPO_URL}/issues`;

export const SITE_NAME = "Cadence";
export const SITE_TAGLINE = "A planner for the life you have";
export const HERO_SENTENCE = "A planner that bends with you,\nfor the life you have.";
export const SITE_DESCRIPTION =
    "Cadence is a free, open-source planner for tasks, routines and your calendar. Miss a day? Start again from today.";
export const SIGN_UP_LABEL = "Start free";

export type Season = "spring" | "summer" | "autumn" | "winter";

export const PRELUDE = {
    lead: "Some days you plan a whole chapter. Some days you turn one page.",
    line: "Cadence is made for the",
    year: "whole year",
};

export type ChapterCopy = {
    id: string;
    season?: Season;
    panel: "left" | "right";
    title: string;
    accent: string;
    body: string;
    glints: readonly string[];
};

export const CHAPTERS = {
    capture: {
        id: "capture",
        season: "spring",
        panel: "right",
        title: "Set it down. Sort it later",
        accent: "Sort it later",
        body: "No list, no date, no deciding. Catch the thought before it goes, and Cadence suggests a home for it when you're ready.",
        glints: ["Tick it off without ever filing it", "Drag it straight onto a day", "Sort the whole pile in one tap"],
    },
    plan: {
        id: "plan",
        season: "summer",
        panel: "left",
        title: "Big plans. Small beginnings",
        accent: "Small beginnings",
        body: "A title is enough. Add more only when it helps. Due Friday, doing it Wednesday? Cadence keeps both.",
        glints: [
            "A list or a board, your choice",
            "Waiting on someone? Set a check-in",
            "Out of sight until the day it matters",
        ],
    },
    time: {
        id: "time",
        season: "autumn",
        panel: "right",
        title: "See where the day has room",
        accent: "day has room",
        body: "Classes, shifts, tasks and routines on one calendar. Spot an open hour and drag something in.",
        glints: [
            "Enter a class timetable once a term",
            "Keep a date without choosing an hour",
            "Fit today's tasks into the gaps",
        ],
    },
    rhythm: {
        id: "rhythm",
        season: "winter",
        panel: "left",
        title: "A rhythm you can return to",
        accent: "rhythm",
        body: "A morning in small steps, or a dose three times a day. Skip one, or pause for a while. Your history stays.",
        glints: ["Forgot to tick one? Log it later", "Do it together, or take turns", "Streaks you can switch off"],
    },
    today: {
        id: "today",
        panel: "right",
        title: "Lost\u00a0a\u00a0week? Start from today",
        accent: "Start from today",
        body: "Missed routines simply pass. Unfinished tasks wait quietly, and a two-minute weekly Reset gives each a next step.",
        glints: ["Rearrange the week by chatting", "Stuck on a task? Make it smaller", "The Reset is always optional"],
    },
} satisfies Record<string, ChapterCopy>;

export const EMILIE = {
    title: "Say it as it comes",
    accent: "as it comes",
    body: "Ramble, or snap your syllabus. Emilie, your AI companion, turns it into a plan, and you choose what\u00a0she\u00a0may\u00a0change.",
    glints: [
        "Remembers you. Erase any of it.",
        "Learns how long things really take",
        "Bring Claude or other AI apps too",
    ],
};

export const CONSTELLATION = {
    title: "Small things, thought through",
    accent: "thought through",
    stars: [
        { name: "Focus views", gloss: "Only what matters now" },
        { name: "Reminders", gloss: "A nudge. Then quiet." },
        { name: "Search", gloss: "Finds it, typos and all" },
        { name: "Task notes", gloss: "Room for the messy bits" },
        { name: "Events", gloss: "Birthdays, counted down" },
        { name: "Offline edits", gloss: "No signal? Keep going." },
        { name: "Undo", gloss: "Take back almost anything" },
        { name: "Appearance", gloss: "Make the twilight yours" },
        { name: "Desktop", gloss: "Capture from any app" },
    ],
};

export const FINALE = {
    title: "And then, it's spring again",
    body: "Start with one thought. The rest can wait.",
    invite: SIGN_UP_LABEL,
    reassurance: "No paid tier. Open source.",
};

export const NOT_FOUND = {
    title: "Page not found",
    line: "There's nothing at this address. The bough doesn't reach this far.",
    back: "Back to the beginning",
};

export const FOOTER = {
    line: "Built with care for the beautifully inconsistent.",
    sign: "The lamps stay on. Come back whenever.",
    top: "Back to the top",
};
