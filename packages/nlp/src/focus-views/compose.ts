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

function bestMatch<T>(items: T[], keys: string[], text: string, maxScore: number): T | null {
    const [best] = new Fuse(items, { includeScore: true, threshold: 0.3, keys }).search(text);
    return best?.score !== undefined && best.score < maxScore ? best.item : null;
}

function projectIn(phrase: string, projects: Array<{ id: string; name: string }> = []) {
    const mention = projects.length ? phrase.match(/\b(?:in|for|from)\s+(\w[\w\s]*)/i) : null;
    return mention && bestMatch(projects, ["name"], mention[1].trim(), 0.2);
}

export function composeFocusView(
    phrase: string,
    context?: { projects: Array<{ id: string; name: string }> },
): FocusViewComposerResult {
    const preset = bestMatch(FOCUS_VIEW_PRESETS, ["name", "description"], phrase, 0.15);
    if (preset)
        return {
            definition: { ...preset.definition },
            matchedRules: [`Matched preset: ${preset.name}`],
            matchedPreset: preset,
        };

    const definition = { ...DEFAULT_DEFINITION };
    const matchedRules: string[] = [];

    for (const rule of PHRASE_RULES) {
        const match = phrase.match(rule.pattern);
        if (match) {
            rule.apply(definition, match);
            matchedRules.push(match[0]);
        }
    }

    const project = projectIn(phrase, context?.projects);
    if (project) {
        definition.projectIds = [project.id];
        matchedRules.push(`List: ${project.name}`);
    }

    return {
        definition,
        matchedRules,
        matchedPreset: null,
    };
}
