import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toastError } from "../../lib/utils/error-toast";
import type { LocationMode, SavedCity } from "@cadence/contracts/settings";
import { useSettings, useUpdateSettings } from "../core/use-settings";
import { useApiClient } from "../auth/use-api-client";
import { useAuthState } from "../auth/use-auth-state";
import { unwrapResponse } from "../../lib/api/helpers";
import { queryKeys } from "../../lib/api/query-keys";
import {
    DEVICE_LOCATION_REFRESH_MS,
    bindDeviceLocationUser,
    forgetDevicePlace,
    getDeviceLocationSnapshot,
    requestDeviceLocation,
    subscribeDeviceLocation,
    watchDevicePermission,
    type Coordinates,
    type DeviceLocationResult,
    type RegionInfo,
} from "../../lib/location/device-location";

export type { LocationMode };
export type LocationSource = "precise" | "approximate" | "manual";

export interface ResolvedPlace extends RegionInfo {
    source: LocationSource;
    city: string | null;
    coordinates: Coordinates | null;
}

interface ManualLocationPatch {
    countryCode?: string | null;
    subdivisionCode?: string | null;
    city?: SavedCity | null;
}

const APPROXIMATE_STALE_MS = 6 * 60 * 60 * 1000;
const APPROXIMATE_GC_MS = 24 * 60 * 60 * 1000;

type SavedLocation = NonNullable<ReturnType<typeof useSettings>["data"]>["location"];
type DeviceSnapshot = ReturnType<typeof getDeviceLocationSnapshot>;
type ApproximatePlace = RegionInfo & { city: string | null; coordinates: Coordinates | null };

function savedChoices(saved: SavedLocation | undefined) {
    const mode: LocationMode = saved?.mode ?? "approximate";
    return {
        mode,
        promptDismissedAt: saved?.promptDismissedAt,
        manualCountryCode: saved?.countryCode ?? null,
        manualSubdivisionCode: saved?.subdivisionCode ?? null,
        savedCity: saved?.city ?? null,
    };
}

function preciseUnavailable(mode: LocationMode, device: DeviceSnapshot) {
    return (
        mode === "precise" &&
        !device.place &&
        device.permissionState !== "unknown" &&
        (device.permissionState !== "granted" || device.failed)
    );
}

function manualPlace(saved: SavedLocation): ResolvedPlace | null {
    if (!saved.countryCode && !saved.city) return null;
    return {
        source: "manual",
        countryCode: saved.countryCode,
        subdivisionCode: saved.subdivisionCode,
        subdivisionName: null,
        city: saved.city?.name ?? null,
        coordinates: saved.city ? { latitude: saved.city.latitude, longitude: saved.city.longitude } : null,
    };
}

function resolvePlace(
    saved: SavedLocation,
    mode: LocationMode,
    devicePlace: DeviceSnapshot["place"],
    approximate: ApproximatePlace | false | undefined,
): ResolvedPlace | null {
    if (mode === "manual") return manualPlace(saved);
    if (mode === "precise" && devicePlace) return { source: "precise", ...devicePlace, city: null };
    if (approximate) return { source: "approximate", ...approximate };
    return null;
}

function resolvingPlace(
    ready: boolean,
    mode: LocationMode,
    devicePlace: DeviceSnapshot["place"],
    preciseFallback: boolean,
    needsApproximate: boolean,
    approximate: { isLoading: boolean },
) {
    return (
        !ready ||
        (mode === "precise" && !devicePlace && !preciseFallback) ||
        (needsApproximate && approximate.isLoading)
    );
}

function refreshedAtFor(
    place: ResolvedPlace | null,
    deviceRefreshedAt: DeviceSnapshot["refreshedAt"],
    approximate: { dataUpdatedAt: number },
) {
    if (place?.source === "precise") return deviceRefreshedAt;
    return place?.source === "approximate" && approximate.dataUpdatedAt
        ? new Date(approximate.dataUpdatedAt).toISOString()
        : null;
}

export function useUserLocation() {
    const { data: settings, isFetched: settingsFetched } = useSettings();
    const updateSettings = useUpdateSettings();
    const client = useApiClient();
    const queryClient = useQueryClient();
    const { session } = useAuthState();
    const userId = session?.user.id ?? null;

    const saved = settings?.location;
    const ready = settingsFetched && Boolean(saved);
    const { mode, promptDismissedAt, manualCountryCode, manualSubdivisionCode, savedCity } = savedChoices(saved);

    const device = useSyncExternalStore(subscribeDeviceLocation, getDeviceLocationSnapshot, getDeviceLocationSnapshot);

    useEffect(() => {
        watchDevicePermission();
    }, []);

    useEffect(() => {
        bindDeviceLocationUser(userId);
    }, [userId]);

    const lookupRegion = useCallback(
        async (coordinates: Coordinates) => {
            const response = await client.api.proxy.geocode.reverse.$get({
                query: { latitude: String(coordinates.latitude), longitude: String(coordinates.longitude) },
            });
            return unwrapResponse(response);
        },
        [client],
    );

    const requestPrecise = useCallback(
        (): Promise<DeviceLocationResult> => requestDeviceLocation(lookupRegion),
        [lookupRegion],
    );

    useEffect(() => {
        if (!ready || mode !== "precise") return;
        if (device.permissionState !== "granted" || device.isLocating || device.failed) return;
        const age = device.refreshedAt ? Date.now() - new Date(device.refreshedAt).getTime() : Number.POSITIVE_INFINITY;
        if (device.place && age < DEVICE_LOCATION_REFRESH_MS) return;
        void requestPrecise();
    }, [
        ready,
        mode,
        device.permissionState,
        device.isLocating,
        device.failed,
        device.place,
        device.refreshedAt,
        requestPrecise,
    ]);

    const preciseFallback = preciseUnavailable(mode, device);
    const needsApproximate = ready && (mode === "approximate" || preciseFallback);

    const approximateQuery = useQuery({
        queryKey: queryKeys.location.approximate(userId),
        queryFn: async () => unwrapResponse(await client.api.proxy.geo.approximate.$get()),
        enabled: needsApproximate && userId !== null,
        staleTime: APPROXIMATE_STALE_MS,
        gcTime: APPROXIMATE_GC_MS,
        refetchOnWindowFocus: false,
        retry: 1,
        meta: { persist: false },
    });

    const place = useMemo<ResolvedPlace | null>(() => {
        if (!ready || !saved || mode === "off") return null;

        return resolvePlace(saved, mode, device.place, needsApproximate && approximateQuery.data);
    }, [ready, saved, mode, device.place, needsApproximate, approximateQuery.data]);

    const isResolving = resolvingPlace(ready, mode, device.place, preciseFallback, needsApproximate, approximateQuery);

    const refreshedAt = refreshedAtFor(place, device.refreshedAt, approximateQuery);

    const saveLocation = useCallback(
        async (patch: { mode?: LocationMode } & ManualLocationPatch) => {
            try {
                await updateSettings.mutateAsync({
                    location: {
                        ...patch,
                        promptDismissedAt: promptDismissedAt ?? new Date().toISOString(),
                    },
                });
                return true;
            } catch (error) {
                toastError(error, "Couldn’t save your location choice");
                return false;
            }
        },
        [promptDismissedAt, updateSettings],
    );

    const setMode = useCallback(
        async (next: LocationMode) => {
            if (next !== "precise") forgetDevicePlace();
            const request = next === "precise" ? requestPrecise() : null;
            await saveLocation({ mode: next });
            return request ? request : null;
        },
        [requestPrecise, saveLocation],
    );

    const setManualLocation = useCallback(
        (patch: ManualLocationPatch) => saveLocation({ mode: "manual", ...patch }),
        [saveLocation],
    );

    const dismissPrompt = useCallback(() => saveLocation({}), [saveLocation]);

    const forgetLocation = useCallback(() => {
        forgetDevicePlace();
        queryClient.removeQueries({ queryKey: queryKeys.location.all });
        queryClient.removeQueries({ queryKey: queryKeys.weather.all });
    }, [queryClient]);

    return {
        ready,
        mode,
        place,
        isResolving,
        refreshedAt,
        preciseFallback,
        permissionState: device.permissionState,
        isLocating: device.isLocating,
        preciseFailed: device.failed,
        manualCountryCode,
        manualSubdivisionCode,
        savedCity,
        shouldShowPrompt: ready && mode === "approximate" && !promptDismissedAt,
        setMode,
        requestPrecise,
        setManualLocation,
        dismissPrompt,
        forgetLocation,
    };
}
