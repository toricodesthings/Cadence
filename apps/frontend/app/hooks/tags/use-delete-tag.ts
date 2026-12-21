import { unwrapResponse } from "../../lib/api/helpers";
import { removeTagFromCaches } from "../../lib/api/cache-sync";
import { tagCache } from "./optimistic-helpers";
import { undoWindow } from "../../lib/utils/undo-toast";
import { useCacheMutation } from "../core/use-cache-mutation";

export function useDeleteTag() {
    return useCacheMutation({
        cache: tagCache,
        send: async (client, { id, name }: { id: string; name: string }) => {
            await undoWindow(`Deleted tag ${name}`, { description: "It came off every task. The tasks stay." });
            return unwrapResponse(await client.api.tags[":id"].$delete({ param: { id } }));
        },
        edit: async ({ id }, queryClient) => {
            await tagCache.cancel(queryClient);
            const snapshot = tagCache.snapshot(queryClient);
            removeTagFromCaches(queryClient, id);
            return { snapshot };
        },
        failure: "Couldn't delete tag",
    });
}
