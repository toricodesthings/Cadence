import { createElement, type ComponentType } from "react";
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
import type { TabId } from "./settings-categories";

const VIEWS: Record<TabId, ComponentType> = {
    about: AboutTab,
    account: AccountTab,
    appearance: AppearanceTab,
    notifications: NotificationsTab,
    datetime: DateTimeTab,
    tasks: TasksTab,
    shortcuts: ShortcutsTab,
    assistant: AssistantTab,
    integrations: IntegrationsTab,
    location: LocationTab,
    privacy: DataPrivacyTab,
};

export function SettingsContent({ activeTab }: { activeTab: string }) {
    const view = VIEWS[activeTab as TabId] ?? AccountTab;
    return createElement(view);
}
