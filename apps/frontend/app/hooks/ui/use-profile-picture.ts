import { useMutation } from "@tanstack/react-query";
import { useApiClient } from "../auth/use-api-client";
import { unwrapResponse } from "../../lib/api/helpers";
import { useSettingsCache } from "../core/use-settings";

export function useSetProfilePicture() {
    const client = useApiClient();
    const settingsCache = useSettingsCache();
    return useMutation({
        mutationFn: async (file: File) => unwrapResponse(await client.api.settings.avatar.$put({ form: { file } })),
        onSuccess: (settings) => settingsCache.write(settings),
    });
}

export function useClearProfilePicture() {
    const client = useApiClient();
    const settingsCache = useSettingsCache();
    return useMutation({
        mutationFn: async () => unwrapResponse(await client.api.settings.avatar.$delete()),
        onSuccess: (settings) => settingsCache.write(settings),
    });
}
