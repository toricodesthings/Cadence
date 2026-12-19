import {
    and,
    asc,
    desc,
    eq,
    gt,
    gte,
    inArray,
    isNull,
    lt,
    ne,
    notInArray,
    or,
    sql,
    type SQLWrapper,
} from "drizzle-orm";
import { daysBetween } from "@cadence/domain/time";
import {
    FULL_ONLY_KINDS,
    MEMORY_LABEL_MAX,
    MEMORY_PAGE_SIZE,
    type MemoryFact,
    type MemoryKind,
    type MemoryMode,
} from "@cadence/contracts/memory";
import {
    aiConversations,
    aiMemories,
    aiMemoryWhenBuckets,
    aiMessages,
    durationReports,
    planningRecords,
} from "../../../db/schema";
import type { TimeOfDay } from "@cadence/domain/find-time";
import type { Tx } from "../../../types/db";
import { setGroupReportsHidden } from "./duration";

export const UNDO_WINDOW_MINUTES = 10;

export async function contentHash(text: string): Promise<string> {
    const normalized = text.toLowerCase().replace(/\s+/g, " ").trim();
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalized));
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export type FactRow = typeof aiMemories.$inferSelect;

const FACT_COLUMNS = {
    id: aiMemories.id,
    kind: aiMemories.kind,
    content: aiMemories.content,
    saidOn: aiMemories.saidOn,
    lastSeenOn: aiMemories.lastSeenOn,
    seenCount: aiMemories.seenCount,
    validThrough: aiMemories.validThrough,
    source: aiMemories.source,
    confidence: aiMemories.confidence,
    sensitive: aiMemories.sensitive,
    pinned: aiMemories.pinned,
    conversationId: aiMemories.sourceConversationId,
};

export const toFact = (
    row: Pick<FactRow, Exclude<keyof MemoryFact, "conversationId"> | "sourceConversationId">,
): MemoryFact => ({
    id: row.id,
    kind: row.kind,
    content: row.content,
    saidOn: row.saidOn,
    lastSeenOn: row.lastSeenOn,
    seenCount: row.seenCount,
    validThrough: row.validThrough,
    source: row.source,
    confidence: row.confidence,
    sensitive: row.sensitive,
    pinned: row.pinned,
    conversationId: row.sourceConversationId,
});

const active = (userId: string) => and(eq(aiMemories.userId, userId), eq(aiMemories.status, "active"));

const BASIC_SOURCES = ["explicit", "chat"] as const;

export const usableBy = (userId: string, mode: MemoryMode | null) =>
    mode === "full"
        ? active(userId)
        : and(
              active(userId),
              inArray(aiMemories.source, [...BASIC_SOURCES]),
              notInArray(aiMemories.kind, [...FULL_ONLY_KINDS]),
          );

const usableSql = (mode: MemoryMode | null) =>
    mode === "full"
        ? sql`TRUE`
        : sql`source IN ('explicit', 'chat') AND kind NOT IN (${sql.join(
              FULL_ONLY_KINDS.map((k) => sql`${k}`),
              sql`, `,
          )})`;

export interface NewFact {
    kind: MemoryKind;
    content: string;
    value?: Record<string, unknown> | null;
    embedding?: number[] | null;
    embeddingModel?: string | null;
    saidOn: string;
    validThrough?: string | null;
    source: FactRow["source"];
    confidence: FactRow["confidence"];
    sensitive?: boolean;
    pinned?: boolean;
    conversationId?: string | null;
    messageId?: string | null;
    key?: string;
}

type AvoidOffer = (typeof aiMemories.$inferInsert)["avoidOffer"];
type DerivedSignalKind = (typeof aiMemories.$inferInsert)["derivedSignalKind"];

const VALID_TIME_OF_DAY = new Set<string>(["early", "morning", "afternoon", "evening", "late"]);
const asStrVal = (v: unknown) => (typeof v === "string" ? v : undefined);
const asIntVal = (v: unknown) => (typeof v === "number" ? Math.trunc(v) : undefined);

function unpackWhenField(raw: unknown): { about?: string | null; buckets?: TimeOfDay[] } {
    if (!raw || typeof raw !== "object") return {};
    const w = raw as { buckets?: unknown; about?: unknown };
    const buckets = Array.isArray(w.buckets)
        ? w.buckets.filter((b): b is TimeOfDay => VALID_TIME_OF_DAY.has(String(b)))
        : undefined;
    return { about: typeof w.about === "string" ? w.about : null, buckets };
}

function setTyped<K extends keyof typeof aiMemories.$inferInsert>(
    target: Partial<typeof aiMemories.$inferInsert>,
    key: K,
    value: (typeof aiMemories.$inferInsert)[K] | undefined,
) {
    if (value !== undefined) target[key] = value;
}

function unpackMemoryValue(value: Record<string, unknown> | null | undefined): {
    cols: Partial<typeof aiMemories.$inferInsert>;
    whenBuckets: TimeOfDay[] | undefined;
} {
    if (!value) return { cols: {}, whenBuckets: undefined };
    const when = unpackWhenField(value.when);
    const cols: Partial<typeof aiMemories.$inferInsert> = {};
    setTyped(cols, "forgetLabel", asStrVal(value.label));
    setTyped(cols, "derivedGroupKey", asStrVal(value.group));
    setTyped(
        cols,
        "avoidOffer",
        value.avoid === "steps" || value.avoid === "later" ? (value.avoid as AvoidOffer) : undefined,
    );
    setTyped(cols, "derivedSignalKind", asStrVal(value.signal) as DerivedSignalKind | undefined);
    setTyped(cols, "derivedBucket", asStrVal(value.bucket));
    setTyped(cols, "derivedNumerator", asIntVal(value.numerator));
    setTyped(cols, "derivedDenominator", asIntVal(value.denominator));
    setTyped(cols, "derivedSampleCount", asIntVal(value.n));
    setTyped(cols, "derivedMedianMinutes", asIntVal(value.medianMinutes));
    setTyped(cols, "derivedWindowFrom", asStrVal(value.from));
    setTyped(cols, "derivedWindowTo", asStrVal(value.to));
    setTyped(cols, "whenAbout", when.about);
    return { cols, whenBuckets: when.buckets };
}

async function syncWhenBuckets(tx: Tx, memoryId: string, buckets: TimeOfDay[] | undefined): Promise<void> {
    if (buckets === undefined) return;
    await tx.delete(aiMemoryWhenBuckets).where(eq(aiMemoryWhenBuckets.memoryId, memoryId));
    const unique = [...new Set(buckets)];
    if (unique.length > 0) {
        await tx
            .insert(aiMemoryWhenBuckets)
            .values(unique.map((bucket) => ({ memoryId, bucket })))
            .onConflictDoNothing();
    }
}

function provenanceOf(source: FactRow["source"], conversationId: string | null, messageId: string | null) {
    if (source === "note") {
        return { sourceConversationId: null, sourceMessageId: null, sourceNoteTaskId: messageId };
    }
    return {
        sourceConversationId: conversationId,
        sourceMessageId: conversationId ? messageId : null,
        sourceNoteTaskId: null,
    };
}

function newFactRow(userId: string, fact: NewFact, hash: string) {
    const embedding = fact.embedding ?? null;
    const { cols, whenBuckets } = unpackMemoryValue(fact.value ?? null);
    return {
        row: {
            userId,
            kind: fact.kind,
            content: fact.content,
            ...cols,
            embedding,
            embeddingModel: embedding ? (fact.embeddingModel ?? null) : null,
            contentHash: hash,
            saidOn: fact.saidOn,
            lastSeenOn: fact.saidOn,
            validThrough: fact.validThrough ?? null,
            source: fact.source,
            confidence: fact.confidence,
            sensitive: fact.sensitive ?? false,
            pinned: fact.pinned ?? false,
            ...provenanceOf(fact.source, fact.conversationId ?? null, fact.messageId ?? null),
        },
        whenBuckets,
    };
}

async function factWithHash(tx: Tx, userId: string, hash: string, exceptId?: string) {
    const [same] = await tx
        .select({ id: aiMemories.id, status: aiMemories.status })
        .from(aiMemories)
        .where(
            and(
                eq(aiMemories.userId, userId),
                eq(aiMemories.contentHash, hash),
                exceptId ? sql`${aiMemories.id} <> ${exceptId}` : undefined,
            ),
        )
        .orderBy(asc(aiMemories.status))
        .limit(1);
    return same;
}

export async function insertFact(
    tx: Tx,
    userId: string,
    fact: NewFact,
): Promise<{ id: string; created: boolean } | null> {
    const hash = await contentHash(fact.key ?? fact.content);
    const same = await factWithHash(tx, userId, hash);
    if (same?.status === "forgotten") return null;
    if (same) {
        await reinforceFact(tx, userId, same.id, fact.saidOn);
        return { id: same.id, created: false };
    }
    const { row: values, whenBuckets } = newFactRow(userId, fact, hash);
    const [row] = await tx
        .insert(aiMemories)
        .values(values)
        .onConflictDoNothing({
            target: [aiMemories.userId, aiMemories.contentHash],
            where: sql`${aiMemories.status} = 'active'`,
        })
        .returning({ id: aiMemories.id });
    if (row) {
        await syncWhenBuckets(tx, row.id, whenBuckets);
        return { id: row.id, created: true };
    }
    const [winner] = await tx
        .select({ id: aiMemories.id })
        .from(aiMemories)
        .where(and(active(userId), eq(aiMemories.contentHash, hash)));
    if (!winner) return null;
    await reinforceFact(tx, userId, winner.id, fact.saidOn);
    return { id: winner.id, created: false };
}

export async function reinforceFact(tx: Tx, userId: string, id: string, today: string): Promise<void> {
    await tx
        .update(aiMemories)
        .set({ seenCount: sql`${aiMemories.seenCount} + 1`, lastSeenOn: today, updatedAt: sql`now()` })
        .where(and(eq(aiMemories.userId, userId), eq(aiMemories.id, id), eq(aiMemories.status, "active")));
}

function factUpdateSet(
    patch: {
        content: string;
        embedding?: number[] | null;
        embeddingModel?: string | null;
        today: string;
        validThrough?: string | null;
    },
    hash: string,
    cols: Partial<typeof aiMemories.$inferInsert>,
) {
    const embedding = patch.embedding ?? null;
    return {
        content: patch.content,
        contentHash: hash,
        ...cols,
        ...(patch.validThrough !== undefined && { validThrough: patch.validThrough }),
        embedding,
        embeddingModel: embedding ? (patch.embeddingModel ?? null) : null,
        lastSeenOn: patch.today,
        seenCount: sql`${aiMemories.seenCount} + 1`,
        updatedAt: sql`now()`,
    };
}

export async function updateFact(
    tx: Tx,
    userId: string,
    id: string,
    patch: {
        content: string;
        value?: Record<string, unknown> | null;
        embedding?: number[] | null;
        embeddingModel?: string | null;
        today: string;
        validThrough?: string | null;
    },
): Promise<boolean> {
    const hash = await contentHash(patch.content);
    const same = await factWithHash(tx, userId, hash, id);
    if (same?.status === "forgotten") return false;
    if (same) {
        const gone = await tx
            .delete(aiMemories)
            .where(and(active(userId), eq(aiMemories.id, id)))
            .returning({ id: aiMemories.id });
        if (gone.length > 0) await reinforceFact(tx, userId, same.id, patch.today);
        return gone.length > 0;
    }
    const unpacked = patch.value !== undefined ? unpackMemoryValue(patch.value) : null;
    const rows = await tx
        .update(aiMemories)
        .set(factUpdateSet(patch, hash, unpacked?.cols ?? {}))
        .where(and(eq(aiMemories.userId, userId), eq(aiMemories.id, id), eq(aiMemories.status, "active")))
        .returning({ id: aiMemories.id });
    if (rows.length > 0) await syncWhenBuckets(tx, id, unpacked?.whenBuckets);
    return rows.length > 0;
}

const encodeCursor = (row: { lastSeenOn: string; createdAt: string; id: string }) =>
    btoa(JSON.stringify([row.lastSeenOn, row.createdAt, row.id]))
        .replaceAll("+", "-")
        .replaceAll("/", "_")
        .replaceAll("=", "");
function decodeCursor(cursor: string): [string, string, string] | null {
    try {
        const parts = JSON.parse(atob(cursor.replaceAll("-", "+").replaceAll("_", "/")));
        return Array.isArray(parts) && parts.length === 3 && parts.every((p) => typeof p === "string")
            ? (parts as [string, string, string])
            : null;
    } catch {
        return null;
    }
}

export async function listFacts(
    tx: Tx,
    userId: string,
    cursor?: string,
): Promise<{ facts: MemoryFact[]; nextCursor: string | null }> {
    const after = cursor ? decodeCursor(cursor) : null;
    const createdAt = sql<string>`to_json(${aiMemories.createdAt}) #>> '{}'`;
    const rows = await tx
        .select({ ...FACT_COLUMNS, createdAt })
        .from(aiMemories)
        .where(
            and(
                active(userId),
                after
                    ? sql`(${aiMemories.lastSeenOn}, ${aiMemories.createdAt}, ${aiMemories.id}) < (${after[0]}::date, ${after[1]}::timestamptz, ${after[2]}::uuid)`
                    : undefined,
            ),
        )
        .orderBy(desc(aiMemories.lastSeenOn), desc(aiMemories.createdAt), desc(aiMemories.id))
        .limit(MEMORY_PAGE_SIZE + 1);
    const page = rows.slice(0, MEMORY_PAGE_SIZE);
    return {
        facts: page.map(({ createdAt: _createdAt, ...fact }) => fact),
        nextCursor: rows.length > MEMORY_PAGE_SIZE ? encodeCursor(page[page.length - 1]) : null,
    };
}

export async function listForgotten(tx: Tx, userId: string): Promise<{ id: string; label: string }[]> {
    const rows = await tx
        .select({ id: aiMemories.id, label: aiMemories.content })
        .from(aiMemories)
        .where(and(eq(aiMemories.userId, userId), eq(aiMemories.status, "forgotten")))
        .orderBy(desc(aiMemories.forgottenAt));
    return rows;
}

const undoCutoff = (col: unknown) => sql`${col} <= now() - make_interval(mins => ${UNDO_WINDOW_MINUTES})`;

async function setPlanningGroupHidden(tx: Tx, userId: string, group: string, hidden: boolean): Promise<void> {
    const list = group.slice("slot:".length);
    await tx
        .update(planningRecords)
        .set({ forgottenAt: hidden ? sql`now()` : null })
        .where(
            and(
                eq(planningRecords.userId, userId),
                eq(planningRecords.kind, "slot"),
                list === "all" ? undefined : eq(planningRecords.projectId, list),
                hidden ? sql`${planningRecords.forgottenAt} IS NULL` : sql`${planningRecords.forgottenAt} IS NOT NULL`,
            ),
        );
}

async function toggleDerivedGroup(tx: Tx, userId: string, kind: MemoryKind, group: string | null, hidden: boolean) {
    if (!group) return;
    if (kind === "duration") return setGroupReportsHidden(tx, userId, group, hidden);
    if (kind === "pattern" && group.startsWith("slot:")) return setPlanningGroupHidden(tx, userId, group, hidden);
}

export async function forgetFact(
    tx: Tx,
    userId: string,
    id: string,
    label?: string,
): Promise<{ id: string; content: string } | null> {
    const [row] = await tx
        .update(aiMemories)
        .set({
            status: "forgotten",
            forgottenAt: sql`now()`,
            forgetLabel: label ?? null,
            updatedAt: sql`now()`,
        })
        .where(and(active(userId), eq(aiMemories.id, id)))
        .returning({
            id: aiMemories.id,
            content: aiMemories.content,
            kind: aiMemories.kind,
            group: aiMemories.derivedGroupKey,
        });
    if (!row) return null;
    await toggleDerivedGroup(tx, userId, row.kind, row.group, true);
    return { id: row.id, content: row.content };
}

export async function restoreFact(tx: Tx, userId: string, id: string): Promise<MemoryFact | null> {
    const [row] = await tx
        .update(aiMemories)
        .set({
            status: "active",
            forgottenAt: null,
            forgetLabel: null,
            updatedAt: sql`now()`,
        })
        .where(
            and(
                eq(aiMemories.userId, userId),
                eq(aiMemories.id, id),
                eq(aiMemories.status, "forgotten"),
                isNull(aiMemories.scrubbedAt),
                sql`${aiMemories.forgottenAt} > now() - make_interval(mins => ${UNDO_WINDOW_MINUTES})`,
            ),
        )
        .returning({ ...FACT_COLUMNS, group: aiMemories.derivedGroupKey });
    if (!row) return null;
    const { group, ...fact } = row;
    await toggleDerivedGroup(tx, userId, fact.kind, group, false);
    return fact;
}

export async function deleteFact(tx: Tx, userId: string, id: string): Promise<boolean> {
    const rows = await tx
        .delete(aiMemories)
        .where(and(eq(aiMemories.userId, userId), eq(aiMemories.id, id)))
        .returning({ id: aiMemories.id });
    return rows.length > 0;
}

export async function dropChatFacts(tx: Tx, userId: string, conversations: string[] | SQLWrapper): Promise<void> {
    const from = inArray(aiMemories.sourceConversationId, conversations);
    await tx.delete(aiMemories).where(and(active(userId), eq(aiMemories.seenCount, 1), from));
    await tx
        .update(aiMemories)
        .set({ sourceConversationId: null })
        .where(and(eq(aiMemories.userId, userId), from));
}

export async function dropOrphanedFacts(tx: Tx, userId: string): Promise<number> {
    const rows = await tx
        .delete(aiMemories)
        .where(
            and(
                active(userId),
                eq(aiMemories.seenCount, 1),
                or(
                    and(eq(aiMemories.source, "note"), isNull(aiMemories.sourceNoteTaskId)),
                    and(eq(aiMemories.source, "backfill"), isNull(aiMemories.sourceMessageId)),
                ),
            ),
        )
        .returning({ id: aiMemories.id });
    return rows.length;
}

const KIND_LABEL: Record<MemoryKind, string> = {
    preference: "a preference",
    quirk: "a quirk",
    life: "something about your life",
    constraint: "protected time",
    pattern: "a pattern",
    duration: "how long something takes",
    assist: "what helps",
};

export async function scrubForgotten(tx: Tx, userId: string): Promise<number> {
    for (const table of [durationReports, planningRecords] as const) {
        await tx.delete(table).where(and(eq(table.userId, userId), undoCutoff(table.forgottenAt)));
    }
    const expired = undoCutoff(aiMemories.forgottenAt);
    await tx
        .delete(aiMemories)
        .where(
            and(
                eq(aiMemories.userId, userId),
                eq(aiMemories.status, "forgotten"),
                eq(aiMemories.kind, "pattern"),
                sql`${aiMemories.derivedGroupKey} LIKE 'slot:%'`,
                expired,
            ),
        );
    const labelCase = sql.join(
        Object.entries(KIND_LABEL).map(([kind, label]) => sql`WHEN ${kind} THEN ${label}`),
        sql` `,
    );
    const rows = await tx
        .update(aiMemories)
        .set({
            content: sql`left(coalesce(${aiMemories.forgetLabel}, CASE ${aiMemories.kind} ${labelCase} END), ${MEMORY_LABEL_MAX})`,
            forgetLabel: null,
            derivedGroupKey: null,
            avoidOffer: null,
            whenAbout: null,
            derivedSignalKind: null,
            derivedBucket: null,
            derivedNumerator: null,
            derivedDenominator: null,
            derivedSampleCount: null,
            derivedMedianMinutes: null,
            derivedWindowFrom: null,
            derivedWindowTo: null,
            scrubbedAt: sql`now()`,
        })
        .where(
            and(
                eq(aiMemories.userId, userId),
                eq(aiMemories.status, "forgotten"),
                expired,
                isNull(aiMemories.scrubbedAt),
            ),
        )
        .returning({ id: aiMemories.id });
    if (rows.length > 0) {
        await tx.delete(aiMemoryWhenBuckets).where(
            inArray(
                aiMemoryWhenBuckets.memoryId,
                rows.map((r) => r.id),
            ),
        );
    }
    return rows.length;
}

export async function usableFactIds(tx: Tx, userId: string, mode: MemoryMode, ids: string[]): Promise<string[]> {
    if (!ids.length) return [];
    const rows = await tx
        .select({ id: aiMemories.id })
        .from(aiMemories)
        .where(and(usableBy(userId, mode), inArray(aiMemories.id, ids)));
    return rows.map((r) => r.id);
}

export async function changedFacts(
    tx: Tx,
    userId: string,
    since: string,
): Promise<{ id: string; kind: MemoryKind; embedding: number[]; embeddingModel: string }[]> {
    const rows = await tx
        .select({
            id: aiMemories.id,
            kind: aiMemories.kind,
            embedding: aiMemories.embedding,
            embeddingModel: aiMemories.embeddingModel,
        })
        .from(aiMemories)
        .where(
            and(
                active(userId),
                gt(aiMemories.updatedAt, since),
                sql`${aiMemories.embedding} IS NOT NULL`,
                sql`${aiMemories.embeddingModel} IS NOT NULL`,
            ),
        );
    return rows.map((r) => ({ id: r.id, kind: r.kind, embedding: r.embedding!, embeddingModel: r.embeddingModel! }));
}

export async function mergeFacts(tx: Tx, userId: string, keepId: string, dropId: string): Promise<boolean> {
    const rows = await tx
        .select({
            id: aiMemories.id,
            saidOn: aiMemories.saidOn,
            seenCount: aiMemories.seenCount,
            pinned: aiMemories.pinned,
        })
        .from(aiMemories)
        .where(and(active(userId), inArray(aiMemories.id, [keepId, dropId])));
    const keep = rows.find((r) => r.id === keepId);
    const drop = rows.find((r) => r.id === dropId);
    if (!keep || !drop) return false;
    await tx.delete(aiMemories).where(and(eq(aiMemories.userId, userId), eq(aiMemories.id, dropId)));
    await tx
        .update(aiMemories)
        .set({
            saidOn: [keep.saidOn, drop.saidOn].sort()[0],
            seenCount: keep.seenCount + drop.seenCount,
            pinned: keep.pinned || drop.pinned,
            updatedAt: sql`now()`,
        })
        .where(and(eq(aiMemories.userId, userId), eq(aiMemories.id, keepId)));
    return true;
}

export async function syncActivityFacts(
    tx: Tx,
    userId: string,
    derived: {
        kind: "pattern" | "duration";
        key: string;
        content: string;
        value: Record<string, unknown>;
        embedding: number[] | null;
        embeddingModel: string;
    }[],
    today: string,
): Promise<number> {
    const wanted = derived.slice(0, 60);
    const hashes = await Promise.all(wanted.map((d) => contentHash(d.key)));
    const current = await tx
        .select({ id: aiMemories.id, contentHash: aiMemories.contentHash, content: aiMemories.content })
        .from(aiMemories)
        .where(
            and(active(userId), eq(aiMemories.source, "activity"), inArray(aiMemories.kind, ["pattern", "duration"])),
        );
    const keep = new Set(hashes);
    const stale = current.filter((row) => !row.contentHash || !keep.has(row.contentHash));
    let changed = 0;
    if (stale.length) {
        await tx.delete(aiMemories).where(
            and(
                eq(aiMemories.userId, userId),
                inArray(
                    aiMemories.id,
                    stale.map((r) => r.id),
                ),
            ),
        );
        changed += stale.length;
    }
    const have = new Map(current.map((r) => [r.contentHash, r]));
    for (const [i, fact] of wanted.entries()) {
        const row = have.get(hashes[i]);
        if (row) {
            if (row.content === fact.content) continue;
            const unpacked = unpackMemoryValue(fact.value);
            await tx
                .update(aiMemories)
                .set({
                    content: fact.content,
                    ...unpacked.cols,
                    embedding: fact.embedding,
                    embeddingModel: fact.embedding ? fact.embeddingModel : null,
                    lastSeenOn: today,
                    updatedAt: sql`now()`,
                })
                .where(and(eq(aiMemories.userId, userId), eq(aiMemories.id, row.id)));
            await syncWhenBuckets(tx, row.id, unpacked.whenBuckets);
            changed++;
            continue;
        }
        const saved = await insertFact(tx, userId, {
            kind: fact.kind,
            key: fact.key,
            content: fact.content,
            value: fact.value,
            embedding: fact.embedding,
            embeddingModel: fact.embeddingModel,
            saidOn: today,
            source: "activity",
            confidence: "observed",
        });
        if (saved?.created) changed++;
    }
    return changed;
}

export async function deleteDecayed(tx: Tx, userId: string, today: string): Promise<number> {
    const rows = await tx
        .delete(aiMemories)
        .where(
            and(
                active(userId),
                ne(aiMemories.confidence, "stated"),
                ne(aiMemories.source, "activity"),
                eq(aiMemories.pinned, false),
                lt(aiMemories.lastSeenOn, sql`(${today}::date - 60)`),
            ),
        )
        .returning({ id: aiMemories.id });
    return rows.length;
}

export async function deleteExpired(tx: Tx, userId: string, today: string): Promise<number> {
    const rows = await tx
        .delete(aiMemories)
        .where(
            and(
                eq(aiMemories.userId, userId),
                eq(aiMemories.status, "active"),
                lt(aiMemories.validThrough, sql`(${today}::date - 1)`),
            ),
        )
        .returning({ id: aiMemories.id });
    return rows.length;
}

export interface NearFact {
    id: string;
    kind: MemoryKind;
    content: string;
    distance: number;
}

const cosineDistance = (embedding: number[]) =>
    sql<number>`(${aiMemories.embedding} <=> ${`[${embedding.join(",")}]`}::halfvec)`;

export async function nearestFacts(
    tx: Tx,
    userId: string,
    embedding: number[],
    embeddingModel: string,
    kind: MemoryKind | null,
    limit = 8,
    mode?: MemoryMode | null,
): Promise<NearFact[]> {
    const distance = cosineDistance(embedding);
    const rows = await tx
        .select({ id: aiMemories.id, kind: aiMemories.kind, content: aiMemories.content, distance })
        .from(aiMemories)
        .where(
            and(
                mode === undefined ? active(userId) : usableBy(userId, mode),
                kind ? eq(aiMemories.kind, kind) : undefined,
                eq(aiMemories.embeddingModel, embeddingModel),
            ),
        )
        .orderBy(distance)
        .limit(limit);
    return rows.map((row) => ({ ...row, distance: Number(row.distance) }));
}

export const FORGOTTEN_DISTANCE = 0.15;
export async function isForgotten(
    tx: Tx,
    userId: string,
    embedding: number[] | null,
    embeddingModel: string,
    kind: MemoryKind,
): Promise<string | null> {
    if (!embedding) return null;
    const distance = cosineDistance(embedding);
    const [row] = await tx
        .select({ id: aiMemories.id, distance })
        .from(aiMemories)
        .where(
            and(
                eq(aiMemories.userId, userId),
                eq(aiMemories.status, "forgotten"),
                eq(aiMemories.kind, kind),
                eq(aiMemories.embeddingModel, embeddingModel),
                sql`${aiMemories.embedding} IS NOT NULL`,
            ),
        )
        .orderBy(distance)
        .limit(1);
    return row && Number(row.distance) <= FORGOTTEN_DISTANCE ? row.id : null;
}

export const PROFILE_CHAR_BUDGET = 2_000;
const PROFILE_LIFE_WINDOW_DAYS = 30;
const STALE_AFTER_DAYS = 365;

export interface ProfileLine {
    id: string;
    content: string;
    saidOn: string;
    sensitive: boolean;
    stale?: boolean;
}

export async function loadProfile(
    tx: Tx,
    userId: string,
    today: string,
    mode: MemoryMode | null,
): Promise<ProfileLine[]> {
    return (await loadProfileCoverage(tx, userId, today, mode)).lines;
}

type ProfileRow = Pick<FactRow, "id" | "content" | "saidOn" | "lastSeenOn" | "sensitive">;

export async function loadProfileCoverage(
    tx: Tx,
    userId: string,
    today: string,
    mode: MemoryMode | null,
): Promise<{ lines: ProfileLine[]; hasRecallCandidates: boolean }> {
    const fields = sql`jsonb_build_object('id', id, 'content', content, 'saidOn', said_on, 'lastSeenOn', last_seen_on, 'sensitive', sensitive)`;
    const [row] = await tx.select({
        core: sql<ProfileRow[]>`core`,
        rest: sql<ProfileRow[]>`rest`,
        eligible_count: sql<number>`eligible_count`,
    }).from(sql`(
        WITH eligible AS MATERIALIZED (
            SELECT id, kind, pinned, content, said_on, last_seen_on, sensitive, valid_through
            FROM ${aiMemories}
            WHERE user_id = ${userId} AND status = 'active' AND ${usableSql(mode)}
                AND (valid_through IS NULL OR valid_through >= ${today}::date)
        ), core AS (
            SELECT * FROM eligible
            WHERE pinned OR kind IN ('preference', 'quirk', 'constraint')
                OR (kind = 'life' AND valid_through <= ${today}::date + ${PROFILE_LIFE_WINDOW_DAYS}::int)
            ORDER BY pinned DESC, last_seen_on DESC
        ), rest AS (
            SELECT * FROM eligible WHERE kind IN ('life', 'assist')
            ORDER BY last_seen_on DESC LIMIT 60
        )
        SELECT
            (SELECT coalesce(jsonb_agg(${fields} ORDER BY pinned DESC, last_seen_on DESC), '[]'::jsonb) FROM core) AS core,
            (SELECT coalesce(jsonb_agg(${fields} ORDER BY last_seen_on DESC), '[]'::jsonb) FROM rest) AS rest,
            (SELECT count(*)::int FROM eligible) AS eligible_count
    ) AS coverage`);
    const lines = withinBudget(row.core, today);
    const used = lines.reduce((n, l) => n + l.content.length, 0);
    if (used < PROFILE_CHAR_BUDGET) {
        const taken = new Set(row.core.map((r) => r.id));
        lines.push(
            ...withinBudget(
                row.rest.filter((r) => !taken.has(r.id)),
                today,
                PROFILE_CHAR_BUDGET - used,
            ),
        );
    }
    return { lines, hasRecallCandidates: row.eligible_count > lines.length };
}

function activeFactsByIds(tx: Tx, userId: string, ids: string[], today: string, mode: MemoryMode | null) {
    return tx
        .select({
            id: aiMemories.id,
            content: aiMemories.content,
            saidOn: aiMemories.saidOn,
            lastSeenOn: aiMemories.lastSeenOn,
            sensitive: aiMemories.sensitive,
            seenCount: aiMemories.seenCount,
            validThrough: aiMemories.validThrough,
        })
        .from(aiMemories)
        .where(
            and(
                usableBy(userId, mode),
                inArray(aiMemories.id, ids),
                or(isNull(aiMemories.validThrough), sql`${aiMemories.validThrough} >= ${today}::date`),
            ),
        );
}

export async function loadContextFacts(
    tx: Tx,
    userId: string,
    ids: string[],
    today: string,
    mode: MemoryMode | null,
): Promise<ProfileLine[]> {
    if (!ids.length) return [];
    const rows = await activeFactsByIds(tx, userId, ids, today, mode);
    return withinBudget(rows, today, Number.POSITIVE_INFINITY);
}

function withinBudget(
    rows: { id: string; content: string; saidOn: string; lastSeenOn: string; sensitive: boolean }[],
    today: string,
    budget = PROFILE_CHAR_BUDGET,
): ProfileLine[] {
    const lines: ProfileLine[] = [];
    let used = 0;
    for (const row of rows) {
        if (used + row.content.length > budget) continue;
        used += row.content.length;
        lines.push({
            id: row.id,
            content: row.content,
            saidOn: row.saidOn,
            sensitive: row.sensitive,
            ...(daysBetween(row.lastSeenOn, today) > STALE_AFTER_DAYS && { stale: true }),
        });
    }
    return lines;
}

const RRF_K = 60;
const FUSED_FROM_EACH = 20;

export async function recallFacts(
    tx: Tx,
    userId: string,
    input: {
        text: string;
        embedding: number[] | null;
        model: string;
        today: string;
        exclude: ReadonlySet<string>;
        mode: MemoryMode | null;
        limit?: number;
    },
): Promise<ProfileLine[]> {
    const { text, embedding, model, today, exclude, mode, limit = 8 } = input;
    const terms = [...new Set(text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])].slice(0, 24).join(" | ");
    const words = terms
        ? await tx
              .select({ id: aiMemories.id })
              .from(aiMemories)
              .where(and(usableBy(userId, mode), sql`${aiMemories.search} @@ to_tsquery('english', ${terms})`))
              .orderBy(sql`ts_rank(${aiMemories.search}, to_tsquery('english', ${terms})) DESC`)
              .limit(FUSED_FROM_EACH)
        : [];
    const dense = embedding ? await nearestFacts(tx, userId, embedding, model, null, FUSED_FROM_EACH, mode) : [];

    const score = new Map<string, number>();
    const add = (ids: string[]) =>
        ids.forEach((id, rank) => score.set(id, (score.get(id) ?? 0) + 1 / (RRF_K + rank + 1)));
    add(words.map((w) => w.id));
    add(dense.map((d) => d.id));
    const ids = [...score.keys()].filter((id) => !exclude.has(id));
    if (ids.length === 0) return [];

    const rows = await activeFactsByIds(tx, userId, ids, today, mode);
    const boosted = rows.map((row) => {
        const soon = row.validThrough && daysBetween(today, row.validThrough) <= PROFILE_LIFE_WINDOW_DAYS ? 0.01 : 0;
        return { row, score: (score.get(row.id) ?? 0) + Math.min(row.seenCount, 5) * 0.001 + soon };
    });
    boosted.sort((a, b) => b.score - a.score);
    return withinBudget(
        boosted.slice(0, limit).map((b) => b.row),
        today,
    );
}

export interface PastChatHit {
    conversationId: string;
    title: string | null;
    at: string;
    snippet: string;
}

export async function searchPastChats(
    tx: Tx,
    userId: string,
    input: { query: string; after?: string; before?: string; limit?: number },
): Promise<PastChatHit[]> {
    const query = sql`websearch_to_tsquery('english', ${input.query})`;
    const document = sql`to_tsvector('english', coalesce(${aiMessages.searchText}, ''))`;
    const rows = await tx
        .select({
            conversationId: aiMessages.conversationId,
            title: aiConversations.title,
            at: aiMessages.createdAt,
            snippet: sql<string>`ts_headline('english', ${aiMessages.searchText}, ${query}, 'StartSel=, StopSel=, MaxWords=35, MinWords=12')`,
        })
        .from(aiMessages)
        .innerJoin(aiConversations, eq(aiConversations.id, aiMessages.conversationId))
        .where(
            and(
                eq(aiMessages.userId, userId),
                eq(aiMessages.role, "user"),
                sql`${document} @@ ${query}`,
                input.after ? gte(aiMessages.createdAt, input.after) : undefined,
                input.before ? lt(aiMessages.createdAt, input.before) : undefined,
            ),
        )
        .orderBy(sql`ts_rank(${document}, ${query}) DESC`, desc(aiMessages.createdAt))
        .limit(input.limit ?? 8);
    return rows;
}
