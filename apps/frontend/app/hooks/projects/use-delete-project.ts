import { unwrapResponse } from "../../lib/api/helpers";
import { removeProjectFromCaches } from "../../lib/api/cache-sync";
import { projectCache } from "./optimistic-helpers";
import { undoWindow } from "../../lib/utils/undo-toast";
import { useCacheMutation } from "../core/use-cache-mutation";

export function useDeleteProject() {
    return useCacheMutation({
        cache: projectCache,
        send: async (client, { id, name }: { id: string; name: string }) => {
            await undoWindow(`Deleted ${name}`, { description: "Its tasks stay, with no list." });
            return unwrapResponse(await client.api.projects[":id"].$delete({ param: { id } }));
        },
        edit: ({ id }, queryClient) => projectCache.edit(queryClient, (items) => items.filter((p) => p.id !== id)),
        onSuccess: (_project, { id }, queryClient) => removeProjectFromCaches(queryClient, id),
        failure: "Couldn't delete list",
    });
}
