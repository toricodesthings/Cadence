export interface FocusViewDefinition {
    states: string[];
    projectIds: string[];
    tagIds: string[];
    needsDate: boolean;
    needsProject: boolean;
    priorityMin: number | null;
    effortMin: number | null;
    effortMax: number | null;
    durationMaxMinutes: number | null;
    dueWindow: "overdue" | "today" | "this_week" | "this_month" | null;
    waitingOnly: boolean;
    missingStructureOnly: boolean;
    sortMode: "smart" | "priority" | "manual";
}

export interface FocusViewPreset {
    id: string;
    name: string;
    description: string;
    icon: string;
    definition: FocusViewDefinition;
}

export const DEFAULT_DEFINITION: FocusViewDefinition = {
    states: ["ACTIVE"],
    projectIds: [],
    tagIds: [],
    needsDate: false,
    needsProject: false,
    priorityMin: null,
    effortMin: null,
    effortMax: null,
    durationMaxMinutes: null,
    dueWindow: null,
    waitingOnly: false,
    missingStructureOnly: false,
    sortMode: "smart",
};

export const FOCUS_VIEW_PRESETS: FocusViewPreset[] = [
    {
        id: "quick-wins",
        name: "Quick Wins",
        description: "Easy tasks you can knock out fast",
        icon: "Zap",
        definition: {
            ...DEFAULT_DEFINITION,
            effortMax: 1,
            sortMode: "smart",
        },
    },
    {
        id: "due-soon",
        name: "Due Soon",
        description: "Tasks due today or overdue",
        icon: "Clock",
        definition: {
            ...DEFAULT_DEFINITION,
            dueWindow: "today",
            sortMode: "priority",
        },
    },
    {
        id: "needs-dates",
        name: "Needs Dates",
        description: "Tasks with no date set",
        icon: "CalendarX",
        definition: {
            ...DEFAULT_DEFINITION,
            needsDate: true,
        },
    },
    {
        id: "waiting",
        name: "Waiting",
        description: "Tasks waiting on someone else",
        icon: "UserCheck",
        definition: {
            ...DEFAULT_DEFINITION,
            waitingOnly: true,
            states: ["WAITING"],
        },
    },
    {
        id: "deep-focus",
        name: "Deep Focus",
        description: "High-effort tasks that need concentration",
        icon: "Brain",
        definition: {
            ...DEFAULT_DEFINITION,
            effortMin: 3,
            sortMode: "priority",
        },
    },
    {
        id: "clear-the-fog",
        name: "Clear the Fog",
        description: "Tasks missing dates, lists, or structure",
        icon: "CloudFog",
        definition: {
            ...DEFAULT_DEFINITION,
            missingStructureOnly: true,
        },
    },
];
