import type { CanonicalNlpSnapshot, DateValue, EntityOf, ParsedEntity, RelativeReminderValue } from "@cadence/nlp/core";
import { cleanTitle } from "@cadence/nlp/title";
import { addDays, atLocal, type Instant, type WallTime, type Zone } from "./time";

export type DraftField =
    | "dueDate"
    | "scheduledStart"
    | "scheduledEnd"
    | "timeOfDay"
    | "recurrenceRule"
    | "priority"
    | "projectId"
    | "tagIds"
    | "waitingOn"
    | "durationMinutes"
    | "notBefore"
    | "reminderAt";

export interface DraftFields {
    dueDate: string | null;
    scheduledStart: Instant | null;
    scheduledEnd: Instant | null;
    timeOfDay: WallTime | null;
    recurrenceRule: string | null;
    priority: number;
    projectId: string | null;
    tagIds: string[];
    waitingOn: string | null;
    durationMinutes: number | null;
    notBefore: string | null;
    reminderAt: Instant | null;
}

export const EMPTY_DRAFT_FIELDS: DraftFields = {
    dueDate: null,
    scheduledStart: null,
    scheduledEnd: null,
    timeOfDay: null,
    recurrenceRule: null,
    priority: 0,
    projectId: null,
    tagIds: [],
    waitingOn: null,
    durationMinutes: null,
    notBefore: null,
    reminderAt: null,
};

export interface DraftDecisions {
    dismissed?: readonly string[];
    accepted?: readonly string[];
    manual?: Partial<DraftFields>;
    literal?: boolean;
}

export interface DraftContext {
    zone: Zone;
    capabilities: ReadonlySet<DraftField>;
    monthDayOnly?: boolean;
}

export interface Draft {
    fields: DraftFields;
    title: string;
    applied: string[];
    suggestions: ParsedEntity[];
    unfit: ParsedEntity[];
}

export function appliesWithoutChoice(e: { type: string; confidence?: "high" | "medium" | "low" }): boolean {
    if ((e.type === "project" || e.type === "tag") && e.confidence !== "high") return false;
    return e.confidence === "high" || e.confidence === "medium";
}

const isNone = (v: unknown) => v === null || v === undefined || (Array.isArray(v) && v.length === 0);

const TIME_ONLY = /^\s*(?:at\s+)?\d{1,2}(?::\d{2})?(?:\s*(?:am|pm))?\s*$/i;

const FIELD_OF: Record<Exclude<ParsedEntity["type"], "scheduled_start">, DraftField> = {
    due_date: "dueDate",
    recurrence: "recurrenceRule",
    priority: "priority",
    project: "projectId",
    tag: "tagIds",
    waiting_on: "waitingOn",
    duration: "durationMinutes",
    not_before: "notBefore",
    reminder: "reminderAt",
};

function startFieldOf(e: EntityOf<"scheduled_start">, ctx: DraftContext): DraftField | null {
    const v = e.normalizedValue;
    if (!v.hasTime || !v.time) return "dueDate";
    if (!ctx.capabilities.has("timeOfDay") || ctx.capabilities.has("scheduledStart")) return "scheduledStart";
    return TIME_ONLY.test(e.sourceText) ? "timeOfDay" : null;
}

function fieldOf(e: ParsedEntity, ctx: DraftContext): DraftField | null {
    return e.type === "scheduled_start" ? startFieldOf(e, ctx) : FIELD_OF[e.type];
}

export function resolveDraft(
    rawInput: string,
    entities: readonly ParsedEntity[],
    decisions: DraftDecisions,
    ctx: DraftContext,
): Draft {
    const fields: DraftFields = {
        ...EMPTY_DRAFT_FIELDS,
        ...decisions.manual,
        tagIds: [...(decisions.manual?.tagIds ?? [])],
    };
    const manual = decisions.manual ?? {};
    const out: Draft = { fields, title: rawInput.trim(), applied: [], suggestions: [], unfit: [] };
    if (decisions.literal) return out;

    const dismissed = new Set(decisions.dismissed ?? []);
    const accepted = new Set(decisions.accepted ?? []);
    const filled = new Set<DraftField>();
    const removed: Array<{ start: number; end: number }> = [];
    const take = (e: ParsedEntity) => removed.push(e.consumed ?? e);
    const relative: RelativeReminder[] = [];

    for (const e of entities) {
        if (
            ctx.monthDayOnly &&
            (e.type === "due_date" || e.type === "scheduled_start") &&
            !dismissed.has(e.id) &&
            !("dueDate" in manual)
        ) {
            const v = e.normalizedValue;
            if (v.hasTime || /\b(?:19|20)\d{2}\b/.test(e.sourceText)) {
                if (!out.unfit.some((u) => u.start === e.start)) out.unfit.push(e);
                continue;
            }
        }
        const field = fieldOf(e, ctx);
        if (!field || dismissed.has(e.id) || !ctx.capabilities.has(field)) continue;

        if (field in manual) {
            if (!isNone(manual[field]) && manual[field] !== 0 && !filled.has(field)) take(e);
            filled.add(field);
            continue;
        }
        if (field !== "tagIds" && filled.has(field)) continue;

        if (!accepted.has(e.id) && !appliesWithoutChoice(e)) {
            out.suggestions.push(e);
            continue;
        }

        if (isRelativeReminder(e)) {
            relative.push(e);
            continue;
        }

        if (e.type === "tag") {
            const id = e.normalizedValue.resolvedId || e.normalizedValue.id;
            if (!fields.tagIds.includes(id)) fields.tagIds.push(id);
        } else {
            filled.add(field);
            applyEntity(fields, e, ctx, manual);
        }
        out.applied.push(e.id);
        take(e);
    }

    for (const e of relative) {
        if (!fields.scheduledStart || filled.has("reminderAt")) continue;
        filled.add("reminderAt");
        fields.reminderAt = new Date(
            Date.parse(fields.scheduledStart) - e.normalizedValue.beforeMinutes * 60_000,
        ).toISOString();
        out.applied.push(e.id);
        take(e);
    }

    out.title = cleanTitle(rawInput, removed) || rawInput.trim();
    return out;
}

type RelativeReminder = EntityOf<"reminder"> & { normalizedValue: RelativeReminderValue };

const isRelativeReminder = (e: ParsedEntity): e is RelativeReminder =>
    e.type === "reminder" && "beforeMinutes" in e.normalizedValue;

function applyDate(
    fields: DraftFields,
    type: "due_date" | "scheduled_start",
    v: DateValue,
    ctx: DraftContext,
    manual: Partial<DraftFields>,
) {
    if (ctx.capabilities.has("timeOfDay") && !ctx.capabilities.has("scheduledStart")) {
        fields.timeOfDay = v.time;
        return;
    }
    if (type !== "scheduled_start" || !v.hasTime || !v.time) {
        fields.dueDate = v.date;
        return;
    }
    fields.scheduledStart = atLocal(v.date, v.time, ctx.zone);
    if (!v.endTime || "scheduledEnd" in manual || !ctx.capabilities.has("scheduledEnd")) return;
    const endDay = v.endDate ?? v.date;
    const end = atLocal(endDay, v.endTime, ctx.zone);
    fields.scheduledEnd = end <= fields.scheduledStart ? atLocal(addDays(endDay, 1), v.endTime, ctx.zone) : end;
}

function applyEntity(fields: DraftFields, e: ParsedEntity, ctx: DraftContext, manual: Partial<DraftFields>) {
    switch (e.type) {
        case "due_date":
        case "scheduled_start":
            applyDate(fields, e.type, e.normalizedValue, ctx, manual);
            break;
        case "not_before":
            fields.notBefore = e.normalizedValue.date;
            break;
        case "reminder": {
            const v = e.normalizedValue;
            if (!("beforeMinutes" in v) && v.time) fields.reminderAt = atLocal(v.date, v.time, ctx.zone);
            break;
        }
        case "recurrence":
            fields.recurrenceRule = e.normalizedValue.rrule;
            break;
        case "priority":
            fields.priority = e.normalizedValue;
            break;
        case "project":
            fields.projectId = e.normalizedValue.resolvedId || e.normalizedValue.id;
            break;
        case "waiting_on":
            fields.waitingOn = e.normalizedValue.person;
            break;
        case "duration":
            fields.durationMinutes = e.normalizedValue.minutes;
            break;
        case "tag":
            break;
        default: {
            const unhandled: never = e;
            throw new Error(`Unhandled entity type: ${(unhandled as ParsedEntity).type}`);
        }
    }
}

export interface ExplicitTaskFields {
    projectId?: string | null;
    tagIds?: string[];
    priority?: number;
    durationEstimate?: number | null;
    waitingOn?: string | null;
    recurrenceRule?: string | null;
    dueDate?: string | null;
    scheduledStart?: string | null;
    scheduledEnd?: string | null;
    scheduledDay?: string | null;
    notBefore?: string | null;
    reminderAt?: Instant | null;
}

export interface InferredTaskFields {
    projectId?: string | null;
    tagIds: string[];
    priority?: number;
    durationEstimate?: number | null;
    waitingOn?: string | null;
    recurrenceRule?: string | null;
    dueDate?: string | null;
    scheduledStart?: string | null;
    scheduledEnd?: string | null;
    notBefore?: string | null;
    reminderAt?: Instant | null;
}

const BASE_INFER_FIELDS: readonly DraftField[] = [
    "projectId",
    "tagIds",
    "priority",
    "durationMinutes",
    "waitingOn",
    "recurrenceRule",
    "notBefore",
    "reminderAt",
];

export function inferTaskFieldsFromParse(
    parsed: CanonicalNlpSnapshot,
    explicit: ExplicitTaskFields,
    zone: Zone,
): InferredTaskFields {
    const placed = [explicit.dueDate, explicit.scheduledStart, explicit.scheduledEnd, explicit.scheduledDay].some(
        (field) => field !== undefined,
    );
    const capabilities = new Set<DraftField>(
        placed ? BASE_INFER_FIELDS : [...BASE_INFER_FIELDS, "dueDate", "scheduledStart", "scheduledEnd"],
    );
    const draft = resolveDraft(parsed.rawInput, parsed.entities, {}, { zone, capabilities });
    const applied = new Set(draft.applied);
    const entitiesById = new Map(parsed.entities.map((e) => [e.id, e]));
    const hasField = (predicate: (e: ParsedEntity) => boolean) => {
        for (const id of applied) {
            const entity = entitiesById.get(id);
            if (entity && predicate(entity)) return true;
        }
        return false;
    };

    const pick = <T, P>(givenValue: T | undefined, present: boolean, inferred: P): T | P | undefined =>
        givenValue !== undefined ? givenValue : present ? inferred : undefined;

    return {
        projectId: pick(
            explicit.projectId,
            hasField((e) => e.type === "project"),
            draft.fields.projectId,
        ),
        tagIds: explicit.tagIds !== undefined ? explicit.tagIds : draft.fields.tagIds,
        priority: pick(
            explicit.priority,
            hasField((e) => e.type === "priority"),
            draft.fields.priority,
        ),
        durationEstimate: pick(
            explicit.durationEstimate,
            hasField((e) => e.type === "duration"),
            draft.fields.durationMinutes,
        ),
        waitingOn: pick(
            explicit.waitingOn,
            hasField((e) => e.type === "waiting_on"),
            draft.fields.waitingOn,
        ),
        recurrenceRule: pick(
            explicit.recurrenceRule,
            hasField((e) => e.type === "recurrence"),
            draft.fields.recurrenceRule,
        ),
        dueDate: placed
            ? explicit.dueDate
            : pick(undefined, draft.fields.dueDate !== null, draft.fields.dueDate ?? undefined),
        scheduledStart: placed
            ? explicit.scheduledStart
            : pick(undefined, draft.fields.scheduledStart !== null, draft.fields.scheduledStart ?? undefined),
        scheduledEnd: placed
            ? explicit.scheduledEnd
            : pick(undefined, draft.fields.scheduledEnd !== null, draft.fields.scheduledEnd ?? undefined),
        notBefore: pick(
            explicit.notBefore,
            hasField((e) => e.type === "not_before"),
            draft.fields.notBefore,
        ),
        reminderAt: pick(
            explicit.reminderAt,
            hasField((e) => e.type === "reminder"),
            draft.fields.reminderAt,
        ),
    };
}
