import { createElement } from "react";
import {
    UserRound,
    Bell,
    Clock,
    Paintbrush,
    Keyboard,
    CheckSquare,
    Blocks,
    ShieldCheck,
    Info,
    Sparkles,
    MapPin,
} from "lucide-react";

import { AccountTab } from "./tabs/AccountTab";
import { NotificationsTab } from "./tabs/NotificationsTab";
import { DateTimeTab } from "./tabs/DateTimeTab";
import { AppearanceTab } from "./tabs/AppearanceTab";
import { ShortcutsTab } from "./tabs/ShortcutsTab";
import { TasksTab } from "./tabs/TasksTab";
import { IntegrationsTab } from "./tabs/IntegrationsTab";
import { DataPrivacyTab } from "./tabs/DataPrivacyTab";
import { LocationTab } from "./tabs/LocationTab";
import { AboutTab } from "./tabs/AboutTab";
import { AssistantTab } from "./tabs/AssistantTab";

export type TabId =
    | "about"
    | "account"
    | "notifications"
    | "datetime"
    | "assistant"
    | "appearance"
    | "shortcuts"
    | "tasks"
    | "integrations"
    | "location"
    | "privacy";

const MOVED_TABS: Record<string, TabId> = { ai: "tasks" };

export function settingsTab(value: string | null): string | null {
    return value ? (MOVED_TABS[value] ?? value) : value;
}

export const SETTINGS_CATEGORIES = [
    { label: "Account", isHeader: true },
    {
        id: "about",
        view: AboutTab,
        label: "About Cadence",
        icon: Info,
        keywords: ["version", "updates", "changelog", "help", "feedback", "terms", "reload fresh"],
    },
    {
        id: "account",
        view: AccountTab,
        label: "Profile & Security",
        icon: UserRound,
        keywords: [
            "username",
            "name",
            "photo",
            "pronouns",
            "email",
            "birthday",
            "mistwood",
            "sign-in",
            "connected apps",
            "delete account",
            "sign out",
        ],
    },

    { label: "Preferences", isHeader: true },
    {
        id: "appearance",
        view: AppearanceTab,
        label: "Appearance",
        icon: Paintbrush,
        keywords: [
            "theme",
            "daylight",
            "twilight",
            "dark",
            "light",
            "palette",
            "accent",
            "intensity",
            "background",
            "photo",
            "loading screen",
            "motion",
            "animation",
            "low stimulation",
            "density",
            "compact",
            "scale",
        ],
    },
    {
        id: "notifications",
        view: NotificationsTab,
        label: "Notifications",
        icon: Bell,
        keywords: [
            "reminders",
            "alerts",
            "push",
            "devices",
            "due dates",
            "overdue",
            "follow-ups",
            "blocks",
            "routines",
            "dot",
            "yearly events",
            "pause",
            "quiet hours",
            "morning",
            "evening",
            "background",
        ],
    },
    {
        id: "datetime",
        view: DateTimeTab,
        label: "Calendar & Time",
        icon: Clock,
        keywords: [
            "time zone",
            "12-hour",
            "24-hour",
            "date format",
            "week starts",
            "calendar view",
            "timeline",
            "all-day",
            "fixed",
            "routines",
            "holidays",
            "yearly events",
        ],
    },
    {
        id: "tasks",
        view: TasksTab,
        label: "Tasks & Routines",
        icon: CheckSquare,
        keywords: [
            "tag by list and section",
            "auto-tag",
            "due date",
            "priority",
            "placement",
            "rows",
            "board",
            "kanban",
            "completed",
            "trash",
            "celebration",
            "streaks",
            "quick add",
            "tray",
            "smart features",
            "effort",
            "captures",
            "focus views",
            "intelligence",
        ],
    },
    {
        id: "shortcuts",
        view: ShortcutsTab,
        label: "Keyboard Shortcuts",
        icon: Keyboard,
        keywords: ["keys", "bindings", "hotkeys", "command palette", "quick capture"],
    },

    { label: "Workspace", isHeader: true },
    {
        id: "assistant",
        view: AssistantTab,
        label: "Cadence Assistant",
        icon: Sparkles,
        keywords: [
            "name",
            "nickname",
            "persona",
            "voice",
            "tone",
            "suggestions",
            "emoji",
            "memory",
            "instructions",
            "conversations",
            "archive",
            "usage",
        ],
    },
    {
        id: "integrations",
        view: IntegrationsTab,
        label: "Integrations",
        icon: Blocks,
        keywords: [
            "connected assistants",
            "mcp",
            "claude",
            "sync",
            "google calendar",
            "apple calendar",
            "notion",
            "obsidian",
            "ics",
        ],
    },

    { label: "Privacy & Control", isHeader: true },
    {
        id: "location",
        view: LocationTab,
        label: "Location & Weather",
        icon: MapPin,
        keywords: ["city", "country", "region", "precise", "approximate", "weather", "forget"],
    },
    {
        id: "privacy",
        view: DataPrivacyTab,
        label: "Data & Privacy",
        icon: ShieldCheck,
        keywords: [
            "diagnostics",
            "crash reports",
            "recent searches",
            "intelligence history",
            "export",
            "email my data",
        ],
    },
];

export function SettingsContent({ activeTab }: { activeTab: string }) {
    const tab = SETTINGS_CATEGORIES.find((item) => item.id === activeTab)?.view ?? AccountTab;
    return createElement(tab);
}
