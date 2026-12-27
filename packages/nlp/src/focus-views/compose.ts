import Fuse from "fuse.js";
import { DEFAULT_DEFINITION, FOCUS_VIEW_PRESETS, type FocusViewDefinition, type FocusViewPreset } from "./index.js";

interface PhraseRule {
    pattern: RegExp;
    apply: (def: FocusViewDefinition, match: RegExpMatchArray) => void;
}

const PHRASE_RULES: PhraseRule[] = [
    {
        pattern: /\boverdue\b/i,
        apply: (def) => {
            def.dueWindow = "overdue";
        },
    },
    {
        pattern: /\bdue\s+today\b/i,
        apply: (def) => {
            def.dueWindow = "today";
        },
    },
    {
        pattern: /\bdue\s+this\s+week\b/i,
        apply: (def) => {
            def.dueWindow = "this_week";
        },
    },
    {
        pattern: /\bno\s+(?:date|dates)\b/i,
        apply: (def) => {
            def.needsDate = true;
        },
    },
    {
        pattern: /\bno\s+(?:project|list)\b/i,
        apply: (def) => {
            def.needsProject = true;
        },
    },
    {
        pattern: /\bwaiting\b/i,
        apply: (def) => {
            def.waitingOnly = true;
            def.states = ["WAITING"];
        },
    },
    {
        pattern: /\bquick\b|\bshort\b|\bfast\b/i,
        apply: (def) => {
            def.durationMaxMinutes = 30;
        },
    },
    {
        pattern: /\beasy\b|\bsimple\b|\blight\b|\blow\s*effort\b/i,
        apply: (def) => {
            def.effortMax = 1;
        },
    },
    {
        pattern: /\bdemanding\b|\bhard\b|\bdeep\b|\bhigh\s*effort\b/i,
        apply: (def) => {
            def.effortMin = 3;
        },
    },
    {
        pattern: /\bhigh\s*prio(?:rity)?\b/i,
        apply: (def) => {
            def.priorityMin = 3;
        },
    },
    {
        pattern: /\burgent\b/i,
        apply: (def) => {
            def.priorityMin = 4;
        },
    },
    {
        pattern: /\bmissing\s+(?:structure|info)\b/i,
        apply: (def) => {
            def.missingStructureOnly = true;
        },
    },
];

export interface FocusViewComposerResult {
    definition: FocusViewDefinition;
    matchedRules: string[];
    matchedPreset: FocusViewPreset | null;
}

export function composeFocusView(
    phrase: string,
    context?: { projects: Array<{ id: string; name: string }> },
): FocusViewComposerResult {
    const presetFuse = new Fuse(FOCUS_VIEW_PRESETS, {
        includeScore: true,
        threshold: 0.3,
        keys: ["name", "description"],
    });
    const presetResults = presetFuse.search(phrase);
    if (presetResults.length > 0 && presetResults[0].score !== undefined && presetResults[0].score < 0.15) {
        return {
            definition: { ...presetResults[0].item.definition },
            matchedRules: [`Matched preset: ${presetResults[0].item.name}`],
            matchedPreset: presetResults[0].item,
        };
    }

    const definition = { ...DEFAULT_DEFINITION };
    const matchedRules: string[] = [];

    for (const rule of PHRASE_RULES) {
        const match = phrase.match(rule.pattern);
        if (match) {
            rule.apply(definition, match);
            matchedRules.push(match[0]);
        }
    }

    if (context?.projects && context.projects.length > 0) {
        const projectFuse = new Fuse(context.projects, {
            includeScore: true,
            threshold: 0.3,
            keys: ["name"],
        });

        const projectMatch = phrase.match(/\b(?:in|for|from)\s+(\w[\w\s]*)/i);
        if (projectMatch) {
            const results = projectFuse.search(projectMatch[1].trim());
            if (results.length > 0 && results[0].score !== undefined && results[0].score < 0.2) {
                definition.projectIds = [results[0].item.id];
                matchedRules.push(`List: ${results[0].item.name}`);
            }
        }
    }

    return {
        definition,
        matchedRules,
        matchedPreset: null,
    };
}
