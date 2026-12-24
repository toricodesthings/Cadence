import type { UserSettings } from "../../types/settings";

export function smartSuggestionsOn(settings: UserSettings | undefined): boolean {
    return !!settings && settings.tasks.intelligence?.smartPlacement !== false;
}
