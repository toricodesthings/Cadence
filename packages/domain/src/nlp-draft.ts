import type { CanonicalNlpSnapshot, DateValue, EntityOf, ParsedEntity, RelativeReminderValue } from "@cadence/nlp/core";
import { cleanTitle } from "@cadence/nlp/title";
import { addDays, atLocal, type Instant, type LocalDate, type WallTime, type Zone } from "./time";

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

type DateLike = EntityOf<"due_date"> | EntityOf<"scheduled_start">;

function unfitMonthDay(e: ParsedEntity, scope: DraftScope): e is DateLike {
    if (!scope.ctx.monthDayOnly || "dueDate" in scope.manual || scope.dismissed.has(e.id)) return false;
    if (e.type !== "due_date" && e.type !== "scheduled_start") return false;
    return e.normalizedValue.hasTime || /\b(?:19|20)\d{2}\b/.test(e.sourceText);
}

interface DraftScope {
    ctx: DraftContext;
    manual: Partial<DraftFields>;
    dismissed: ReadonlySet<string>;
    accepted: ReadonlySet<string>;
    filled: Set<DraftField>;
    removed: Array<{ start: number; end: number }>;
    relative: RelativeReminder[];
}

function applyToDraft(out: Draft, e: ParsedEntity, field: DraftField, { ctx, manual, filled, removed }: DraftScope) {
    if (e.type === "tag") {
        const id = idOf(e.normalizedValue);
        if (!out.fields.tagIds.includes(id)) out.fields.tagIds.push(id);
    } else {
        filled.add(field);
        applyEntity(out.fields, e, ctx, manual);
    }
    out.applied.push(e.id);
    removed.push(e.consumed ?? e);
}

function yieldToManual(e: ParsedEntity, field: DraftField, { manual, filled, removed }: DraftScope) {
    if (!isNone(manual[field]) && manual[field] !== 0 && !filled.has(field)) removed.push(e.consumed ?? e);
    filled.add(field);
}

function readEntity(out: Draft, e: ParsedEntity, scope: DraftScope) {
    if (unfitMonthDay(e, scope)) {
        if (!out.unfit.some((u) => u.start === e.start)) out.unfit.push(e);
        return;
    }
    const field = fieldOf(e, scope.ctx);
    if (!field || scope.dismissed.has(e.id) || !scope.ctx.capabilities.has(field)) return;
    if (field in scope.manual) yieldToManual(e, field, scope);
    else if (field === "tagIds" || !scope.filled.has(field)) placeEntity(out, e, field, scope);
}

function placeEntity(out: Draft, e: ParsedEntity, field: DraftField, scope: DraftScope) {
    if (!scope.accepted.has(e.id) && !appliesWithoutChoice(e)) out.suggestions.push(e);
    else if (isRelativeReminder(e)) scope.relative.push(e);
    else applyToDraft(out, e, field, scope);
}

function applyRelativeReminders(out: Draft, { relative, filled, removed }: DraftScope) {
    for (const e of relative) {
        if (!out.fields.scheduledStart || filled.has("reminderAt")) continue;
        filled.add("reminderAt");
        out.fields.reminderAt = new Date(
            Date.parse(out.fields.scheduledStart) - e.normalizedValue.beforeMinutes * 60_000,
        ).toISOString();
        out.applied.push(e.id);
        removed.push(e.consumed ?? e);
    }
}

export function resolveDraft(
    rawInput: string,
    entities: readonly ParsedEntity[],
    decisions: DraftDecisions,
    ctx: DraftContext,
): Draft {
    const manual = decisions.manual ?? {};
    const fields: DraftFields = { ...EMPTY_DRAFT_FIELDS, ...manual, tagIds: [...(manual.tagIds ?? [])] };
    const out: Draft = { fields, title: rawInput.trim(), applied: [], suggestions: [], unfit: [] };
    if (decisions.literal) return out;

    const scope: DraftScope = {
        ctx,
        manual,
        dismissed: new Set(decisions.dismissed),
        accepted: new Set(decisions.accepted),
        filled: new Set(),
        removed: [],
        relative: [],
    };
    for (const e of entities) readEntity(out, e, scope);
    applyRelativeReminders(out, scope);
    out.title = cleanTitle(rawInput, scope.removed) || rawInput.trim();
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
    if (v.endTime && !("scheduledEnd" in manual) && ctx.capabilities.has("scheduledEnd"))
        fields.scheduledEnd = endAfter(fields.scheduledStart, v.endDate ?? v.date, v.endTime, ctx.zone);
}

function endAfter(start: Instant, endDay: LocalDate, endTime: WallTime, zone: Zone): Instant {
    const end = atLocal(endDay, endTime, zone);
    return end <= start ? atLocal(addDays(endDay, 1), endTime, zone) : end;
}

const idOf = (value: { id: string; resolvedId?: string }) => value.resolvedId || value.id;

const reminderField = (v: EntityOf<"reminder">["normalizedValue"], zone: Zone): Partial<DraftFields> =>
    "beforeMinutes" in v || !v.time ? {} : { reminderAt: atLocal(v.date, v.time, zone) };

function applyEntity(
    fields: DraftFields,
    e: Exclude<ParsedEntity, EntityOf<"tag">>,
    ctx: DraftContext,
    manual: Partial<DraftFields>,
) {
    switch (e.type) {
        case "due_date":
        case "scheduled_start":
            applyDate(fields, e.type, e.normalizedValue, ctx, manual);
            break;
        case "not_before":
            fields.notBefore = e.normalizedValue.date;
            break;
        case "reminder":
            Object.assign(fields, reminderField(e.normalizedValue, ctx.zone));
            break;
        case "recurrence":
            fields.recurrenceRule = e.normalizedValue.rrule;
            break;
        case "priority":
            fields.priority = e.normalizedValue;
            break;
        case "project":
            fields.projectId = idOf(e.normalizedValue);
            break;
        case "waiting_on":
            fields.waitingOn = e.normalizedValue.person;
            break;
        case "duration":
            fields.durationMinutes = e.normalizedValue.minutes;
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

export interface InferredTaskFields extends Omit<ExplicitTaskFields, "tagIds" | "scheduledDay"> {
    tagIds: string[];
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
