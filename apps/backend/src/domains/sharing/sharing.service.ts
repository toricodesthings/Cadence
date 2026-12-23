import { and, count, eq, gt, inArray, isNotNull, lte, sql } from "drizzle-orm";
import type { LiveChange } from "@cadence/contracts/live";
import type { InvitePreview, Joined, ListPerson, RoutineShareWay, ShareRole } from "@cadence/contracts/sharing";
import {
    eventMembers,
    habits,
    habitTurnOrder,
    listMembers,
    routineMembers,
    shareInvites,
    tasks,
} from "../../db/schema";
import { toBase64Url } from "../../platform/auth";
import { AppError } from "../../platform/errors";
import {
    noteAudience,
    noteChange,
    ownerChange,
    requireOwner,
    SHARE_CEILINGS,
    type EventAccess,
    type ListAccess,
    type ListRole,
    type RoutineAccess,
    type ShareWhat,
} from "../../platform/list-access";
import { withCallerRls } from "../../platform/rls";
import type { AppContext } from "../../platform/types";
import type { Tx } from "../../types/db";
import { appOrigin } from "../../types/env";

export type InviteTarget = { listId: string } | { eventId: string } | { routineId: string };

const targetWhere = (target: InviteTarget) => {
    if ("listId" in target) return eq(shareInvites.listId, target.listId);
    if ("eventId" in target) return eq(shareInvites.eventId, target.eventId);
    return eq(shareInvites.routineId, target.routineId);
};

const expired = () => new AppError(410, "LINK_EXPIRED", "This link has expired or was reset. Ask for a new one.");
const full = (message: string) => new AppError(413, "SHARE_LIMIT", message);

export function newInviteToken(): string {
    return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function hashToken(token: string): Promise<string> {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function createInvite(tx: Tx, userId: string, target: InviteTarget, role: ShareRole = "view") {
    const scope = targetWhere(target);
    await tx
        .delete(shareInvites)
        .where(and(scope, eq(shareInvites.createdBy, userId), lte(shareInvites.expiresAt, sql`now()`)));
    const [{ live }] = await tx
        .select({ live: count() })
        .from(shareInvites)
        .where(and(scope, gt(shareInvites.expiresAt, sql`now()`)));
    if (live >= SHARE_CEILINGS.links) {
        const what = "listId" in target ? "list" : "eventId" in target ? "date" : "routine";
        throw full(`This ${what} has a lot of links out. Reset links to start fresh.`);
    }
    const token = newInviteToken();
    const [row] = await tx
        .insert(shareInvites)
        .values({
            tokenHash: await hashToken(token),
            role,
            ...target,
            createdBy: userId,
            expiresAt: sql`now() + interval '7 days'`,
        })
        .returning({ expiresAt: shareInvites.expiresAt });
    return { token, expiresAt: row.expiresAt };
}

export async function resetInvites(tx: Tx, userId: string, target: InviteTarget) {
    await tx.delete(shareInvites).where(and(targetWhere(target), eq(shareInvites.createdBy, userId)));
}

export async function previewInvite(tx: Tx, token: string): Promise<InvitePreview> {
    const hash = await hashToken(token);
    const [listRow] = await tx
        .select({
            listId: sql<string>`r.list_id`,
            name: sql<string>`r.name`,
            emoji: sql<string | null>`r.emoji`,
            colorAccent: sql<string | null>`r.color_accent`,
            ownerId: sql<string>`r.owner_id`,
            ownerName: sql<string | null>`r.owner_name`,
            ownerImage: sql<string | null>`r.owner_image`,
        })
        .from(sql`cadence_invite_preview(${hash}) AS r`);
    if (listRow) return { kind: "list", ...listRow };

    const [eventRow] = await tx
        .select({
            eventId: sql<string>`r.event_id`,
            label: sql<string>`r.label`,
            emoji: sql<string | null>`r.emoji`,
            monthDay: sql<string>`r.month_day`,
            startedOn: sql<string | null>`r.started_on::text`,
            color: sql<string | null>`r.color`,
            ownerId: sql<string>`r.owner_id`,
            ownerName: sql<string | null>`r.owner_name`,
            ownerImage: sql<string | null>`r.owner_image`,
        })
        .from(sql`cadence_event_invite_preview(${hash}) AS r`);
    if (eventRow) return { kind: "event", ...eventRow };

    const [routineRow] = await tx
        .select({
            routineId: sql<string>`r.routine_id`,
            title: sql<string>`r.title`,
            emoji: sql<string | null>`r.emoji`,
            colorAccent: sql<string | null>`r.color_accent`,
            recurrenceRule: sql<string>`r.recurrence_rule`,
            targetTime: sql<string | null>`r.target_time`,
            times: sql<string[] | null>`r.times`,
            linkRole: sql<string>`r.link_role`,
            shareMode: sql<string | null>`r.share_mode`,
            ownerId: sql<string>`r.owner_id`,
            ownerName: sql<string | null>`r.owner_name`,
            ownerImage: sql<string | null>`r.owner_image`,
            people: sql<Array<{ name: string | null; image: string | null }>>`r.people`,
        })
        .from(sql`cadence_routine_invite_preview(${hash}) AS r`);
    if (routineRow) {
        const way: RoutineShareWay =
            routineRow.linkRole === "view" ? "cheering" : routineRow.shareMode === "turns" ? "turns" : "together";
        return {
            kind: "routine",
            routineId: routineRow.routineId,
            title: routineRow.title,
            emoji: routineRow.emoji,
            colorAccent: routineRow.colorAccent,
            recurrenceRule: routineRow.recurrenceRule,
            targetTime: routineRow.targetTime,
            times: routineRow.times,
            way,
            ownerId: routineRow.ownerId,
            ownerName: routineRow.ownerName,
            ownerImage: routineRow.ownerImage,
            people: routineRow.people ?? [],
        };
    }

    throw expired();
}

async function assertJoinCapacity(
    tx: Tx,
    countsQuery: ReturnType<typeof sql>,
    maxJoined: number,
    peopleMessage: string,
    joinedMessage: string,
) {
    const [{ people, joined }] = await tx
        .select({
            people: sql<number>`r.people`.mapWith(Number),
            joined: sql<number>`r.joined`.mapWith(Number),
        })
        .from(countsQuery);
    if (people + 1 >= SHARE_CEILINGS.people) throw full(peopleMessage);
    if (joined >= maxJoined) throw full(joinedMessage);
}

const JOIN_SPEC = {
    list: {
        maxJoined: SHARE_CEILINGS.listsJoined,
        peopleMsg: "This list has as many people as it can hold.",
        joinedMsg: "You have joined as many lists as an account can hold.",
        idOf: (p: InvitePreview) => (p as { listId: string }).listId,
        already: (tx: Tx, id: string, userId: string) =>
            tx
                .select({ role: listMembers.role })
                .from(listMembers)
                .where(and(eq(listMembers.listId, id), eq(listMembers.userId, userId))),
        counts: (id: string) => sql`cadence_join_counts(${id}::uuid) AS r`,
        join: (hash: string) => sql`cadence_join_list(${hash}) AS r(id)`,
        out: (id: string): Joined => ({ kind: "list", listId: id }),
    },
    event: {
        maxJoined: SHARE_CEILINGS.eventsJoined,
        peopleMsg: "This date is shared with as many people as it can hold.",
        joinedMsg: "You've added as many shared dates as an account can hold.",
        idOf: (p: InvitePreview) => (p as { eventId: string }).eventId,
        already: (tx: Tx, id: string, userId: string) =>
            tx
                .select({ role: eventMembers.role })
                .from(eventMembers)
                .where(and(eq(eventMembers.eventId, id), eq(eventMembers.userId, userId))),
        counts: (id: string) => sql`cadence_event_join_counts(${id}::uuid) AS r`,
        join: (hash: string) => sql`cadence_join_event(${hash}) AS r(id)`,
        out: (id: string): Joined => ({ kind: "event", eventId: id }),
    },
    routine: {
        maxJoined: SHARE_CEILINGS.routinesJoined,
        peopleMsg: "This routine is shared with as many people as it can hold.",
        joinedMsg: "You've joined as many shared routines as an account can hold.",
        idOf: (p: InvitePreview) => (p as { routineId: string }).routineId,
        already: (tx: Tx, id: string, userId: string) =>
            tx
                .select({ role: routineMembers.role })
                .from(routineMembers)
                .where(and(eq(routineMembers.habitId, id), eq(routineMembers.userId, userId))),
        counts: (id: string) => sql`cadence_routine_join_counts(${id}::uuid) AS r`,
        join: (hash: string) => sql`cadence_join_routine(${hash}) AS r(id)`,
        out: (id: string): Joined => ({ kind: "routine", routineId: id }),
    },
} as const;

export async function joinInvite(tx: Tx, userId: string, token: string): Promise<Joined> {
    const preview = await previewInvite(tx, token);
    const spec = JOIN_SPEC[preview.kind];
    const targetId = spec.idOf(preview);
    if (preview.ownerId !== userId) {
        const [already] = await spec.already(tx, targetId, userId);
        if (!already) {
            await assertJoinCapacity(tx, spec.counts(targetId), spec.maxJoined, spec.peopleMsg, spec.joinedMsg);
        }
    }
    const [row] = await tx.select({ id: sql<string | null>`r.id` }).from(spec.join(await hashToken(token)));
    if (!row?.id) throw expired();
    return spec.out(row.id);
}

async function clearTakes(tx: Tx, ownerId: string, listId: string, userIds?: string[]) {
    await tx
        .update(tasks)
        .set({ takenBy: null })
        .where(
            and(
                eq(tasks.userId, ownerId),
                eq(tasks.projectId, listId),
                userIds ? inArray(tasks.takenBy, userIds) : isNotNull(tasks.takenBy),
            ),
        );
}

export async function setMemberRole(tx: Tx, ownerId: string, listId: string, memberId: string, role: ShareRole) {
    const [row] = await tx
        .update(listMembers)
        .set({ role })
        .where(and(eq(listMembers.listId, listId), eq(listMembers.userId, memberId)))
        .returning({ userId: listMembers.userId, role: listMembers.role, invitedBy: listMembers.invitedBy });
    if (!row) throw new AppError(404, "NOT_FOUND", "Person not found in this list");
    if (role === "view") await clearTakes(tx, ownerId, listId, [memberId]);
    return row;
}

export async function removeMember(tx: Tx, access: ListAccess, memberId: string) {
    if (access.role !== "view") await clearTakes(tx, access.ownerId, access.listId, [memberId]);
    const rows = await tx
        .delete(listMembers)
        .where(and(eq(listMembers.listId, access.listId), eq(listMembers.userId, memberId)))
        .returning({ userId: listMembers.userId });
    if (!rows.length) throw new AppError(404, "NOT_FOUND", "Person not found in this list");
}

export async function stopSharing(tx: Tx, userId: string, access: ListAccess) {
    await clearTakes(tx, userId, access.listId);
    await tx.delete(listMembers).where(eq(listMembers.listId, access.listId));
    await resetInvites(tx, userId, { listId: access.listId });
}

export async function removeEventMember(tx: Tx, access: EventAccess, memberId: string) {
    const rows = await tx
        .delete(eventMembers)
        .where(and(eq(eventMembers.eventId, access.eventId), eq(eventMembers.userId, memberId)))
        .returning({ userId: eventMembers.userId });
    if (!rows.length) throw new AppError(404, "NOT_FOUND", "Person not found on this event");
}

export async function stopSharingEvent(tx: Tx, userId: string, access: EventAccess) {
    await tx.delete(eventMembers).where(eq(eventMembers.eventId, access.eventId));
    await resetInvites(tx, userId, { eventId: access.eventId });
}

export async function removeRoutineMember(tx: Tx, access: RoutineAccess, memberId: string) {
    const rows = await tx
        .delete(routineMembers)
        .where(and(eq(routineMembers.habitId, access.habitId), eq(routineMembers.userId, memberId)))
        .returning({ userId: routineMembers.userId });
    if (!rows.length) throw new AppError(404, "NOT_FOUND", "Person not found on this routine");
}

export async function stopSharingRoutine(tx: Tx, userId: string, access: RoutineAccess) {
    await tx.delete(routineMembers).where(eq(routineMembers.habitId, access.habitId));
    await tx.delete(habitTurnOrder).where(eq(habitTurnOrder.habitId, access.habitId));
    await resetInvites(tx, userId, { routineId: access.habitId });
    await tx
        .update(habits)
        .set({ shareMode: null, turnsFrom: null })
        .where(and(eq(habits.id, access.habitId), eq(habits.userId, userId)));
}

export async function transferList(tx: Tx, listId: string, toUserId: string) {
    const [row] = await tx
        .select({ ok: sql<boolean>`r.ok` })
        .from(sql`cadence_transfer_list(${listId}::uuid, ${toUserId}::uuid) AS r(ok)`);
    if (!row?.ok) throw new AppError(404, "NOT_FOUND", "Person not found in this list");
}

const peopleColumns = {
    userId: sql<string>`r.user_id`,
    name: sql<string | null>`r.name`,
    image: sql<string | null>`r.image`,
    pronouns: sql<string | null>`r.pronouns`,
    role: sql<ListPerson["role"]>`r.role`,
};

export const listPeople = (tx: Tx, listId: string): Promise<ListPerson[]> =>
    tx.select(peopleColumns).from(sql`cadence_list_people(${listId}::uuid) AS r`);

export const eventPeople = (tx: Tx, eventId: string): Promise<ListPerson[]> =>
    tx.select(peopleColumns).from(sql`cadence_event_people(${eventId}::uuid) AS r`);

export const routinePeople = (tx: Tx, habitId: string): Promise<ListPerson[]> =>
    tx.select(peopleColumns).from(sql`cadence_routine_people(${habitId}::uuid) AS r`);

const uuidArray = (ids: string[]) =>
    sql.join(
        ids.map((id) => sql`${id}::uuid`),
        sql`, `,
    );

const nameMap = (rows: Array<{ id: string; name: string | null }>) =>
    new Map(rows.filter((r): r is { id: string; name: string } => Boolean(r.name)).map((r) => [r.id, r.name]));

export async function eventOwnerNames(tx: Tx, eventIds: string[]): Promise<Map<string, string>> {
    if (eventIds.length === 0) return new Map();
    const rows = await tx
        .select({ id: sql<string>`r.event_id`, name: sql<string | null>`r.owner_name` })
        .from(sql`cadence_event_owner_names(ARRAY[${uuidArray(eventIds)}]) AS r`);
    return nameMap(rows);
}

export async function routinePersonNames(tx: Tx, userIds: string[]): Promise<Map<string, string>> {
    if (userIds.length === 0) return new Map();
    const rows = await tx
        .select({ id: sql<string>`r.user_id`, name: sql<string | null>`r.name` })
        .from(sql`cadence_routine_person_names(ARRAY[${uuidArray(userIds)}]) AS r`);
    return nameMap(rows);
}

export function inviteCreated(c: AppContext, token: string, expiresAt: string) {
    return c.json({ data: { url: `${appOrigin(c.env)}/join/${token}`, expiresAt } }, 201);
}

export function assertCanRemoveMember(access: { role: ListRole }, callerId: string, memberId: string, what: ShareWhat) {
    if (memberId !== callerId) requireOwner(access, what);
    else if (access.role === "owner") throw new AppError(403, "OWNER_ONLY", "The owner can stop sharing, not leave.");
}

export async function peopleResponse<T>(
    c: AppContext,
    id: string,
    checkAccess: (tx: Tx, userId: string, id: string) => Promise<unknown>,
    load: (tx: Tx, id: string) => Promise<T>,
) {
    const people = await withCallerRls(c, async (tx, userId) => {
        await checkAccess(tx, userId, id);
        return load(tx, id);
    });
    c.header("Cache-Control", "private, no-store");
    return c.json({ data: people });
}

export async function removeMemberResponse<A extends { role: ListRole; audience: string[] }>(
    c: AppContext,
    memberId: string,
    loadAccess: (tx: Tx, userId: string) => Promise<A>,
    remove: (tx: Tx, access: A) => Promise<unknown>,
    change: LiveChange,
    what: ShareWhat,
) {
    const access = await withCallerRls(c, async (tx, userId) => {
        const access = await loadAccess(tx, userId);
        assertCanRemoveMember(access, userId, memberId, what);
        await remove(tx, access);
        return access;
    });
    noteAudience(c, access);
    noteChange(c, change);
    return c.json({ data: { success: true } });
}

export async function stopSharingResponse<A extends { role: ListRole; audience: string[] }>(
    c: AppContext,
    loadAccess: (tx: Tx, userId: string) => Promise<A>,
    stop: (tx: Tx, userId: string, access: A) => Promise<unknown>,
    change: LiveChange,
    what: ShareWhat,
) {
    await ownerChange(c, loadAccess, stop, change, what);
    return c.json({ data: { success: true } });
}

export async function resetInvitesResponse(
    c: AppContext,
    id: string,
    checkAccess: (tx: Tx, userId: string, id: string) => Promise<{ role: ListRole }>,
    what: ShareWhat,
) {
    const target: InviteTarget = { list: { listId: id }, event: { eventId: id }, routine: { routineId: id } }[what];
    await withCallerRls(c, async (tx, userId) => {
        requireOwner(await checkAccess(tx, userId, id), what);
        await resetInvites(tx, userId, target);
    });
    return c.json({ data: { success: true } });
}
