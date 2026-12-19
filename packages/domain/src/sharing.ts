import type { LiveChange } from "@cadence/contracts/live";
import type { ListRole, ShareRole } from "@cadence/contracts/sharing";

export type ListAccessInfo = { role: ListRole; isShared: boolean; canEdit: boolean; isOwner: boolean };

type Member = { userId: string; role: ShareRole };
type ListLike = { access?: ListRole; members?: readonly { userId: string }[] };

export function roleIn(callerId: string, ownerId: string, members: readonly Member[]): ListRole | null {
    if (callerId === ownerId) return "owner";
    return members.find((member) => member.userId === callerId)?.role ?? null;
}

export function audienceOf(ownerId: string, members: readonly Member[]): string[] {
    return [...new Set([ownerId, ...members.map((member) => member.userId)])];
}

export function shapeFor(change: LiveChange, recipientId: string): LiveChange {
    if (change.type !== "task" || change.task.userId === recipientId) return change;
    return { ...change, task: { ...change.task, tagIds: [], reminderAt: null, reminderSilenced: false } };
}

export const isOwnList = (project: Pick<ListLike, "access">) => !project.access || project.access === "owner";

export const isSharedList = (project: ListLike) => !isOwnList(project) || (project.members?.length ?? 0) > 0;

const OWN: ListAccessInfo = { role: "owner", isShared: false, canEdit: true, isOwner: true };

export function accessOf(project: ListLike | undefined): ListAccessInfo {
    if (!project) return OWN;
    const role = project.access ?? "owner";
    return {
        role,
        isShared: role !== "owner" || (project.members?.length ?? 0) > 0,
        canEdit: role !== "view",
        isOwner: role === "owner",
    };
}

export const memberIdsOf = (project: { userId: string; members?: readonly { userId: string }[] }) =>
    [project.userId, ...(project.members ?? []).map((member) => member.userId)].sort();
