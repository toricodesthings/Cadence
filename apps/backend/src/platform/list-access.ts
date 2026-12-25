import { and, asc, count, eq, inArray, notInArray } from "drizzle-orm";
import type { LiveChange } from "@cadence/contracts/live";
import type { RoutineShareMode } from "@cadence/contracts/habit";
import { SHARE_CEILINGS, type ListRole, type ShareWhat } from "@cadence/contracts/sharing";
import { audienceOf, roleIn, shapeFor } from "@cadence/domain/sharing";
import {
    eventMembers,
    habits,
    habitTurnOrder,
    listMembers,
    personalEvents,
    projects,
    routineMembers,
    tasks,
} from "../db/schema";
import { withCallerRls } from "./rls";
import { AppError } from "./errors";
import type { AppContext } from "./types";
import type { Tx } from "../types/db";

export { audienceOf, roleIn, shapeFor, SHARE_CEILINGS, type ListRole, type ShareWhat };
export type ListAccess = { listId: string; ownerId: string; role: ListRole; audience: string[] };
export type EventAccess = { eventId: string; ownerId: string; role: ListRole; audience: string[] };
export type RoutineAccess = {
    habitId: string;
    ownerId: string;
    role: ListRole;
    audience: string[];
    participants: string[];
    shareMode: RoutineShareMode | null;
    turnOrder: string[] | null;
    turnsFrom: string | null;
    recurrenceRule: string;
    createdAt: string;
};

export async function listAccesses(tx: Tx, callerId: string, listIds: string[]): Promise<Map<string, ListAccess>> {
    const ids = [...new Set(listIds)];
    const result = new Map<string, ListAccess>();
    if (!ids.length) return result;
    const lists = await tx
        .select({ id: projects.id, ownerId: projects.userId })
        .from(projects)
        .where(inArray(projects.id, ids));
    if (lists.length !== ids.length) throw new AppError(404, "NOT_FOUND", "List not found");
    const members = await tx
        .select({ listId: listMembers.listId, userId: listMembers.userId, role: listMembers.role })
        .from(listMembers)
        .where(inArray(listMembers.listId, ids));
    for (const list of lists) {
        const here = members.filter((member) => member.listId === list.id);
        const role = roleIn(callerId, list.ownerId, here);
        if (!role) throw new AppError(404, "NOT_FOUND", "List not found");
        result.set(list.id, { listId: list.id, ownerId: list.ownerId, role, audience: audienceOf(list.ownerId, here) });
    }
    return result;
}

export async function listAccess(tx: Tx, callerId: string, listId: string): Promise<ListAccess> {
    return (await listAccesses(tx, callerId, [listId])).get(listId)!;
}

export async function eventAccess(tx: Tx, callerId: string, eventId: string): Promise<EventAccess> {
    const [event] = await tx
        .select({ id: personalEvents.id, ownerId: personalEvents.userId })
        .from(personalEvents)
        .where(eq(personalEvents.id, eventId));
    if (!event) throw new AppError(404, "NOT_FOUND", "Event not found");
    const members = await tx
        .select({ userId: eventMembers.userId, role: eventMembers.role })
        .from(eventMembers)
        .where(eq(eventMembers.eventId, eventId));
    const role = roleIn(callerId, event.ownerId, members);
    if (!role) throw new AppError(404, "NOT_FOUND", "Event not found");
    return { eventId: event.id, ownerId: event.ownerId, role, audience: audienceOf(event.ownerId, members) };
}

export async function routineAccess(tx: Tx, callerId: string, habitId: string): Promise<RoutineAccess> {
    const [habit] = await tx
        .select({
            id: habits.id,
            ownerId: habits.userId,
            shareMode: habits.shareMode,
            turnsFrom: habits.turnsFrom,
            recurrenceRule: habits.recurrenceRule,
            createdAt: habits.createdAt,
        })
        .from(habits)
        .where(eq(habits.id, habitId));
    if (!habit) throw new AppError(404, "NOT_FOUND", "Routine not found");
    const [members, turnRows] = await Promise.all([
        tx
            .select({ userId: routineMembers.userId, role: routineMembers.role })
            .from(routineMembers)
            .where(eq(routineMembers.habitId, habitId))
            .orderBy(asc(routineMembers.joinedAt)),
        tx
            .select({ userId: habitTurnOrder.userId })
            .from(habitTurnOrder)
            .where(eq(habitTurnOrder.habitId, habitId))
            .orderBy(asc(habitTurnOrder.position)),
    ]);
    const role = roleIn(callerId, habit.ownerId, members);
    if (!role) throw new AppError(404, "NOT_FOUND", "Routine not found");
    const participants = [
        habit.ownerId,
        ...members.filter((m) => m.role === "edit" && m.userId !== habit.ownerId).map((m) => m.userId),
    ];
    return {
        habitId: habit.id,
        ownerId: habit.ownerId,
        role,
        audience: audienceOf(habit.ownerId, members),
        participants,
        shareMode: habit.shareMode,
        turnOrder: turnRows.length > 0 ? turnRows.map((r) => r.userId) : null,
        turnsFrom: habit.turnsFrom,
        recurrenceRule: habit.recurrenceRule,
        createdAt: habit.createdAt,
    };
}

export async function tasksByOwner(
    tx: Tx,
    callerId: string,
    taskIds: string[],
    { skipMissing = false }: { skipMissing?: boolean } = {},
): Promise<{ access: ListAccess | null; ids: string[] }[]> {
    const unique = [...new Set(taskIds)];
    const rows = unique.length
        ? await tx
              .select({ id: tasks.id, userId: tasks.userId, projectId: tasks.projectId })
              .from(tasks)
              .where(inArray(tasks.id, unique))
        : [];
    if (!skipMissing && rows.length !== unique.length) throw new AppError(404, "NOT_FOUND", "Task not found");
    if (rows.some((row) => row.userId !== callerId && !row.projectId))
        throw new AppError(404, "NOT_FOUND", "Task not found");
    const access = await listAccesses(
        tx,
        callerId,
        rows.flatMap((row) => (row.projectId ? [row.projectId] : [])),
    );
    return groupByList(rows, access);
}

function groupByList(rows: { id: string; projectId: string | null }[], access: Map<string, ListAccess>) {
    const groups = new Map<string, { access: ListAccess | null; ids: string[] }>();
    for (const row of rows) {
        const found = row.projectId ? access.get(row.projectId)! : null;
        const group = groups.get(found?.listId ?? "none") ?? { access: found, ids: [] };
        group.ids.push(row.id);
        groups.set(found?.listId ?? "none", group);
    }
    return [...groups.values()];
}

export async function taskAccess(tx: Tx, callerId: string, taskId: string): Promise<ListAccess | null> {
    return (await tasksByOwner(tx, callerId, [taskId]))[0].access;
}

export function requireEdit(access: ListAccess | null): void {
    if (access?.role === "view") throw new AppError(403, "VIEW_ONLY", "You can view this list, not change it.");
}

export function requireOwner(access: { role: ListRole } | null, what: ShareWhat = "list"): void {
    if (access && access.role !== "owner") {
        const message =
            what === "list"
                ? "Only the owner of this list can do that."
                : `Only the person who shared this ${what} can do that.`;
        throw new AppError(403, "OWNER_ONLY", message);
    }
}

export function noteAudience(c: AppContext, ...accesses: ({ audience: string[] } | null)[]): void {
    const ids = new Set(c.get("liveAudience") ?? []);
    for (const access of accesses) for (const id of access?.audience ?? []) ids.add(id);
    c.set("liveAudience", [...ids]);
}

export function noteChange(c: AppContext, change: LiveChange): void {
    c.set("liveChanges", [...(c.get("liveChanges") ?? []), change]);
}

export async function ownerChange<A extends { audience: string[]; role: ListRole }, T>(
    c: AppContext,
    resolve: (tx: Tx, userId: string) => Promise<A>,
    change: (tx: Tx, userId: string, access: A) => Promise<T>,
    liveChange: LiveChange,
    what: ShareWhat = "list",
) {
    const { result, access } = await withCallerRls(c, async (tx, userId) => {
        const access = await resolve(tx, userId);
        requireOwner(access, what);
        return { result: await change(tx, userId, access), access };
    });
    noteAudience(c, access);
    noteChange(c, liveChange);
    return { result, access };
}

export async function assertListRoom(tx: Tx, listId: string, adding: number | string[] = 1): Promise<void> {
    const [moving, added] = Array.isArray(adding) ? [adding, adding.length] : [[], adding];
    const [{ n }] = await tx
        .select({ n: count() })
        .from(tasks)
        .where(and(eq(tasks.projectId, listId), moving.length ? notInArray(tasks.id, moving) : undefined));
    if (n + added > SHARE_CEILINGS.tasksPerList)
        throw new AppError(
            413,
            "STORAGE_FULL",
            "This list has reached its size ceiling. Remove some tasks to add more.",
        );
}
