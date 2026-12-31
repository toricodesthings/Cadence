import { DEFAULT_DEFINITION, type FocusViewDefinition } from "./index.js";

const STATES = ["ACTIVE", "WAITING", "COMPLETE", "ARCHIVED"];
const WINDOWS = ["overdue", "today", "this_week", "this_month"] as const;
export const DEFINITION_PARAMS = [
    "state",
    "list",
    "tags",
    "due",
    "pmin",
    "emin",
    "emax",
    "dmax",
    "waiting",
    "bare",
    "undated",
    "nolist",
] as const;

const D = DEFAULT_DEFINITION;
const list = (v: string | undefined) => (v ? v.split(",").filter(Boolean) : []);
const num = (v: string | undefined, min: number, max: number) => {
    const n = Number(v);
    return v !== undefined && Number.isInteger(n) && n >= min && n <= max ? n : null;
};

const flag = (on: boolean) => (on ? "1" : "");
const count = (value: number | null) => (value === null ? "" : String(value));

export function definitionToParams(d: FocusViewDefinition): Record<string, string> {
    const states = d.states.join(",");
    const params = {
        list: d.projectIds.join(","),
        tags: d.tagIds.join(","),
        due: d.dueWindow ?? "",
        pmin: count(d.priorityMin),
        emin: count(d.effortMin),
        emax: count(d.effortMax),
        dmax: count(d.durationMaxMinutes),
        waiting: flag(d.waitingOnly),
        bare: flag(d.missingStructureOnly),
        undated: flag(d.needsDate),
        nolist: flag(d.needsProject),
    };
    return {
        ...(states !== D.states.join(",") && { state: states.toLowerCase() }),
        ...Object.fromEntries(Object.entries(params).filter(([, value]) => value !== "")),
    };
}

export function definitionFromParams(p: URLSearchParams): FocusViewDefinition | null {
    if (!DEFINITION_PARAMS.some((k) => p.has(k))) return null;
    const get = (k: string) => p.get(k) ?? undefined;
    const states = list(get("state"))
        .map((s) => s.toUpperCase())
        .filter((s) => STATES.includes(s));
    return {
        ...D,
        states: states.length ? states : D.states,
        projectIds: list(get("list")),
        tagIds: list(get("tags")),
        dueWindow: WINDOWS.find((w) => w === get("due")) ?? null,
        priorityMin: num(get("pmin"), 0, 4),
        effortMin: num(get("emin"), 1, 3),
        effortMax: num(get("emax"), 1, 3),
        durationMaxMinutes: num(get("dmax"), 1, 100000),
        waitingOnly: get("waiting") === "1",
        missingStructureOnly: get("bare") === "1",
        needsDate: get("undated") === "1",
        needsProject: get("nolist") === "1",
    };
}
