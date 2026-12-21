import type { InboxItem, UpdateInboxItem } from "@cadence/contracts/inbox";
import { inboxCache } from "./optimistic-helpers";
import { useCacheMutation } from "../core/use-cache-mutation";

export function useUpdateInboxItem() {
    return useCacheMutation({
        cache: inboxCache,
        queue: ({ id, ...data }: { id: string } & UpdateInboxItem) => ({ type: "update_inbox", id, payload: data }),
        send: async (client, { id, ...data }) => {
            const res = await client.api.inbox[":id"].$patch({ param: { id }, json: data });
            if (!res.ok) throw new Error("Failed to update inbox item");
            return res.json();
        },
        edit: ({ id, ...data }, queryClient) =>
            inboxCache.edit(queryClient, (items) =>
                items.map((item) => (item.id === id ? ({ ...item, ...data } as InboxItem) : item)),
            ),
        failure: "Couldn't update capture",
    });
}
