import { unwrapResponse } from "../../lib/api/helpers";
import type { UpdateTag } from "@cadence/contracts/tag";
import { tagCache } from "./optimistic-helpers";
import { useCacheMutation } from "../core/use-cache-mutation";

export function useUpdateTag() {
    return useCacheMutation({
        cache: tagCache,
        queue: ({ id, ...payload }: UpdateTag & { id: string }) => ({ type: "update_tag", id, payload }),
        send: async (client, { id, ...json }) =>
            unwrapResponse(await client.api.tags[":id"].$patch({ param: { id }, json })),
        edit: ({ id, ...patch }, queryClient) =>
            tagCache.edit(queryClient, (items) => items.map((tag) => (tag.id === id ? { ...tag, ...patch } : tag))),
        failure: "Couldn't update tag",
    });
}
