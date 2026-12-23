import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import type { ListPerson, ShareRole } from "@cadence/contracts/sharing";
import type { Project } from "@cadence/contracts/project";
import { useApiClient } from "../auth/use-api-client";
import { useAuthState } from "../auth/use-auth-state";
import { unwrapResponse } from "../../lib/api/helpers";
import { queryKeys, STALE_TIMES } from "../../lib/api/query-keys";
import { toastError } from "../../lib/utils/error-toast";
import { toastName } from "../../lib/utils/undo-toast";
import { projectCache } from "../projects/optimistic-helpers";

export function useSharedPeopleQuery(
    key: (id: string, memberIds: string[]) => readonly unknown[],
    item: { id: string; members?: { userId: string }[] } | undefined,
    shared: boolean,
    fetchPeople: (id: string) => Promise<ListPerson[]>,
) {
    const { authReady, isAuthenticated } = useAuthState();
    const memberIds = useMemo(() => (item?.members ? item.members.map((m) => m.userId).sort() : []), [item]);
    return useQuery({
        queryKey: key(item?.id ?? "", memberIds),
        enabled: Boolean(item) && shared && authReady && isAuthenticated,
        staleTime: STALE_TIMES.PEOPLE,
        meta: { persist: false },
        queryFn: () => fetchPeople(item!.id),
    });
}

const withMembers = (items: Project[], id: string, change: (members: Project["members"]) => Project["members"]) =>
    items.map((project) => (project.id === id ? { ...project, members: change(project.members) } : project));

export async function copyInviteUrl(url: string) {
    const copied = await navigator.clipboard.writeText(url).then(
        () => true,
        () => false,
    );
    return { url, copied };
}

export function toastUncopiedLink({ url, copied }: { url: string; copied: boolean }) {
    if (!copied) toast.message("Here's your link. It works for 7 days.", { description: url, duration: 20_000 });
}

/** Make an invite link, copy it, and show it if the clipboard refused. */
export function useCreateLinkMutation<V>(create: (variables: V) => Promise<{ url: string }>, done?: () => void) {
    return useMutation({
        mutationFn: async (variables: V) => copyInviteUrl((await create(variables)).url),
        onSuccess: (result) => {
            toastUncopiedLink(result);
            done?.();
        },
        onError: (err) => toastError(err, "Couldn't make a link"),
    });
}

export function useCreateInvite() {
    const client = useApiClient();
    return useCreateLinkMutation(async ({ listId, role }: { listId: string; role: ShareRole }) =>
        unwrapResponse(await client.api.lists[":id"].invites.$post({ param: { id: listId }, json: { role } })),
    );
}

export function useResetLinksMutation(
    reset: (id: string) => Promise<unknown>,
    success = "Links reset. The old ones no longer work.",
    error = "Couldn't reset links",
) {
    return useMutation({
        mutationFn: reset,
        onSuccess: () => toast.success(success),
        onError: (err) => toastError(err, error),
    });
}

export function useResetInvites() {
    const client = useApiClient();
    return useResetLinksMutation(async (listId) =>
        unwrapResponse(await client.api.lists[":id"].invites.$delete({ param: { id: listId } })),
    );
}

function useMembershipMutation<V extends { listId: string }>(
    mutationFn: (variables: V) => Promise<unknown>,
    edit: (variables: V) => (items: Project[]) => Project[],
    failed: string,
    onSuccess?: (variables: V) => void,
) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn,
        onMutate: (variables: V) => projectCache.edit(queryClient, edit(variables)),
        onSuccess: (_data, variables) => onSuccess?.(variables),
        onError: (err, _variables, context) => {
            if (context) projectCache.rollback(queryClient, context.snapshot);
            toastError(err, failed);
        },
        onSettled: () => projectCache.invalidate(queryClient),
    });
}

export function useSetMemberRole() {
    const client = useApiClient();
    return useMembershipMutation(
        async ({ listId, userId, role }: { listId: string; userId: string; role: ShareRole }) =>
            unwrapResponse(
                await client.api.lists[":id"].members[":userId"].$patch({
                    param: { id: listId, userId },
                    json: { role },
                }),
            ),
        ({ listId, userId, role }) =>
            (items) =>
                withMembers(items, listId, (members) =>
                    members.map((member) => (member.userId === userId ? { ...member, role } : member)),
                ),
        "Couldn't change that",
    );
}

export function useRemoveMember() {
    const client = useApiClient();
    return useMembershipMutation(
        async ({ listId, userId }: { listId: string; userId: string }) =>
            unwrapResponse(await client.api.lists[":id"].members[":userId"].$delete({ param: { id: listId, userId } })),
        ({ listId, userId }) =>
            (items) =>
                withMembers(items, listId, (members) => members.filter((member) => member.userId !== userId)),
        "Couldn't remove them",
    );
}

export function useLeaveList() {
    const client = useApiClient();
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const { session } = useAuthState();
    return useMembershipMutation(
        async ({ listId }: { listId: string; name: string }) =>
            unwrapResponse(
                await client.api.lists[":id"].members[":userId"].$delete({
                    param: { id: listId, userId: session!.user.id },
                }),
            ),
        ({ listId }) =>
            (items) =>
                items.filter((project) => project.id !== listId),
        "Couldn't leave the list",
        ({ name }) => {
            toast.success(`Left ${toastName(name)}`);
            void queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all });
            navigate("/today");
        },
    );
}

export function useStopSharing() {
    const client = useApiClient();
    return useMembershipMutation(
        async ({ listId }: { listId: string }) =>
            unwrapResponse(await client.api.lists[":id"].members.$delete({ param: { id: listId } })),
        ({ listId }) =>
            (items) =>
                withMembers(items, listId, () => []),
        "Couldn't stop sharing",
        () => toast.success("Not shared any more."),
    );
}

export function useTransferList() {
    const client = useApiClient();
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ listId, userId }: { listId: string; userId: string; name: string }) =>
            unwrapResponse(await client.api.lists[":id"].transfer.$post({ param: { id: listId }, json: { userId } })),
        onSuccess: (_data, { name }) => {
            toast.success(`Made ${name} the owner.`);
            void queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
            void queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all });
        },
        onError: (err) => toastError(err, "Couldn't transfer ownership"),
    });
}

export function useInvitePreview(token: string | undefined) {
    const client = useApiClient();
    const { authReady, isAuthenticated } = useAuthState();
    return useQuery({
        queryKey: queryKeys.invitePreview(token ?? ""),
        enabled: Boolean(token) && authReady && isAuthenticated,
        retry: false,
        staleTime: Infinity,
        meta: { persist: false },
        queryFn: async () =>
            unwrapResponse(await client.api.lists["invite-preview"].$get({ query: { token: token! } })),
    });
}

export function useJoinInvite() {
    const client = useApiClient();
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (token: string) => unwrapResponse(await client.api.lists.join.$post({ json: { token } })),
        onSuccess: (joined) => {
            if (joined.kind === "list") {
                void queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
                void queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all });
            } else if (joined.kind === "event") {
                void queryClient.invalidateQueries({ queryKey: queryKeys.personalEvents.all });
            } else {
                void queryClient.invalidateQueries({ queryKey: queryKeys.habits.all });
            }
        },
    });
}
