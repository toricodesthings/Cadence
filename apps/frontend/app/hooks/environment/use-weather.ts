import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
    Sun,
    Moon,
    Cloud,
    CloudSun,
    CloudMoon,
    CloudFog,
    CloudRain,
    CloudSnow,
    CloudLightning,
    CloudDrizzle,
    type LucideIcon,
} from "lucide-react";
import { useSettings } from "../core/use-settings";
import { useApiClient } from "../auth/use-api-client";
import { unwrapResponse } from "../../lib/api/helpers";
import { queryKeys } from "../../lib/api/query-keys";
import { useUserLocation } from "./use-user-location";
import type { DayPeriod } from "../../lib/constants/greetings";

export interface WeatherData {
    temp: number;
    celsius: number;
    code: number;
    isDay: boolean;
    condition: string;
    icon: LucideIcon;
}

export type WeatherStatus = "off" | "unavailable" | "loading" | "ready" | "error";

type Described = { label: string; icon: LucideIcon };

function describe(code: number, isDay: boolean): Described {
    if (code <= 1) return { label: "clear", icon: isDay ? Sun : Moon };
    if (code === 2) return { label: "partly cloudy", icon: isDay ? CloudSun : CloudMoon };
    if (code === 45 || code === 48) return { label: "fog", icon: CloudFog };
    if (code >= 95) return { label: "storm", icon: CloudLightning };
    const wet = precipitationOf(code);
    return wet ? { label: wet.label, icon: wet.icon } : { label: "cloudy", icon: Cloud };
}

const PRECIPITATION = [
    { from: 51, to: 57, label: "drizzle", icon: CloudDrizzle, score: 18 },
    { from: 66, to: 67, label: "sleet", icon: CloudSnow, score: 5 },
    { from: 61, to: 65, label: "rain", icon: CloudRain, score: 12 },
    { from: 80, to: 82, label: "rain", icon: CloudRain, score: 12 },
    { from: 71, to: 77, label: "snow", icon: CloudSnow, score: 5 },
    { from: 85, to: 86, label: "snow", icon: CloudSnow, score: 5 },
];

const precipitationOf = (code: number) => PRECIPITATION.find(({ from, to }) => code >= from && code <= to);

const clampPercent = (n: number) => Math.max(0, Math.min(100, n));

const PERIOD_FALLBACK_WARMTH: Record<DayPeriod, number> = {
    afternoon: 68,
    morning: 58,
    evening: 42,
    night: 15,
};

const DAYLIGHT_SCORE: Record<DayPeriod, number> = {
    afternoon: 100,
    morning: 80,
    evening: 70,
    night: 45,
};

function skyConditionScore(code: number, isDay: boolean): number {
    if (code <= 1) return isDay ? 100 : 30;
    if (code === 2) return isDay ? 72 : 22;
    if (code === 45 || code === 48) return 26;
    if (code >= 95) return 8;
    return precipitationOf(code)?.score ?? 38;
}

export function skyWarmth(period: DayPeriod, weather?: Pick<WeatherData, "celsius" | "code" | "isDay"> | null): number {
    if (!weather) return PERIOD_FALLBACK_WARMTH[period];
    const tempScore = clampPercent(((weather.celsius + 5) / 35) * 100);
    const skyScore = skyConditionScore(weather.code, weather.isDay);
    const lightScore = weather.isDay ? DAYLIGHT_SCORE[period] : 0;
    return Math.round(clampPercent(tempScore * 0.45 + skyScore * 0.35 + lightScore * 0.2));
}

const FAHRENHEIT = new Set(["US", "BS", "KY", "LR", "PW", "FM", "MH"]);

const WEATHER_STALE_MS = 20 * 60 * 1000;
const WEATHER_GC_MS = 60 * 60 * 1000;

function weatherOn(settings: ReturnType<typeof useSettings>["data"], mode: ReturnType<typeof useUserLocation>["mode"]) {
    return (settings?.weather?.enabled ?? true) && mode !== "off";
}

function weatherStatus(
    enabled: boolean,
    weather: WeatherData | null,
    query: { isError: boolean; isPending: boolean },
    isResolving: boolean,
    hasCoordinates: boolean,
): WeatherStatus {
    if (!enabled) return "off";
    if (weather) return "ready";
    if (query.isError) return "error";
    return isResolving || (hasCoordinates && query.isPending) ? "loading" : "unavailable";
}

export function useWeather() {
    const { data: settings } = useSettings();
    const client = useApiClient();
    const location = useUserLocation();
    const enabled = weatherOn(settings, location.mode);
    const coordinates = location.place?.coordinates ?? null;

    const query = useQuery({
        queryKey: queryKeys.weather.current(coordinates?.latitude ?? null, coordinates?.longitude ?? null),
        queryFn: async () => {
            const response = await client.api.proxy.weather.$get({
                query: { latitude: String(coordinates!.latitude), longitude: String(coordinates!.longitude) },
            });
            return unwrapResponse(response);
        },
        enabled: enabled && location.ready && coordinates !== null,
        staleTime: WEATHER_STALE_MS,
        gcTime: WEATHER_GC_MS,
        retry: 1,
        meta: { persist: false },
    });

    const weather = useMemo<WeatherData | null>(() => {
        if (!query.data) return null;
        const { label, icon } = describe(query.data.weatherCode, query.data.isDay);
        const celsius = query.data.temperature;
        const temp = FAHRENHEIT.has(location.place?.countryCode ?? "") ? (celsius * 9) / 5 + 32 : celsius;
        return {
            temp: Math.round(temp),
            celsius,
            code: query.data.weatherCode,
            isDay: query.data.isDay,
            condition: label,
            icon,
        };
    }, [query.data, location.place?.countryCode]);

    const status = weatherStatus(enabled, weather, query, location.isResolving, coordinates !== null);

    return { weather, status };
}
