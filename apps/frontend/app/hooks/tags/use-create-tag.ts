import { useApiClient } from "../auth/use-api-client";
import { unwrapResponse } from "../../lib/api/helpers";
import { queryKeys } from "../../lib/api/query-keys";
import type { Tag, CreateTagInput } from "@cadence/contracts/tag";
import { reconcileTagInCaches } from "../../lib/api/cache-sync";
import { clientIdFor } from "../../lib/api/optimistic-id";
import { tagCache } from "./optimistic-helpers";
import { useCacheMutation } from "../core/use-cache-mutation";
import { useSettings } from "../core/use-settings";
import { useAutoTagOfferStore } from "../../stores/auto-tag-offer-store";

export function useCreateTag() {
    const client = useApiClient();
    const { data: settings } = useSettings();

    async function offerTagging(tag: Tag) {
        try {
            const { places, taskIds } = await unwrapResponse(
                await client.api.tags[":id"]["place-matches"].$get({ param: { id: tag.id } }),
            );
            if (taskIds.length)
                useAutoTagOfferStore
                    .getState()
                    .show({ tagId: tag.id, tagName: tag.name, places: places.map((p) => p.name), taskIds });
        } catch {}
    }

    return useCacheMutation({
        cache: tagCache,
        queue: (input: CreateTagInput) => ({ type: "create_tag", payload: { ...input, id: clientIdFor(input) } }),
        send: async (apiClient, input) => {
            const id = clientIdFor(input);
            return unwrapResponse(
                await apiClient.api.tags.$post({ json: { ...input, id } }, { headers: { "Idempotency-Key": id } }),
            );
        },
        edit: async (input, queryClient) => {
            await tagCache.cancel(queryClient);
            const snapshot = tagCache.snapshot(queryClient);

            const optimisticTag: Tag = {
                id: clientIdFor(input),
                userId: "",
                name: input.name,
                color: input.color ?? "default",
                sortOrder:
                    input.sortOrder ??
                    Math.max(
                        0,
                        ...(queryClient.getQueryData<Tag[]>(queryKeys.tags.all) ?? []).map((t) => t.sortOrder),
                    ) + 1000,
                createdAt: new Date().toISOString(),
            };

            queryClient.setQueryData<Tag[]>(queryKeys.tags.all, (old) =>
                old ? [...old, optimisticTag] : [optimisticTag],
            );

            return { snapshot, optimisticId: optimisticTag.id };
        },

        onSuccess: (tag, _input, queryClient, context) => {
            if (!tag) return;
            reconcileTagInCaches(queryClient, tag, context?.optimisticId);
            if (settings?.tasks?.autoTag !== false) void offerTagging(tag);
        },
        failure: "Couldn't create tag",
    });
}
