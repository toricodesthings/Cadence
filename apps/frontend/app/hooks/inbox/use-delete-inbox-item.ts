import { unwrapResponse } from "../../lib/api/helpers";
import { removeInboxItemFromCaches } from "../../lib/api/cache-sync";
import { inboxCache } from "./optimistic-helpers";
import { useCacheMutation } from "../core/use-cache-mutation";

export function useDeleteInboxItem() {
    return useCacheMutation({
        cache: inboxCache,
        queue: (id: string) => ({ type: "delete_inbox", id }),
        send: async (client, id) => unwrapResponse(await client.api.inbox[":id"].$delete({ param: { id } })),
        edit: (id, queryClient) => inboxCache.edit(queryClient, (items) => items.filter((item) => item.id !== id)),
        onSuccess: (_item, id, queryClient) => removeInboxItemFromCaches(queryClient, id),
        failure: "Couldn't delete inbox item",
    });
}
