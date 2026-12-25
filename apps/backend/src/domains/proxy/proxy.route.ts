import { Hono } from "hono";
import type { AppContext, AppEnv } from "../../platform/types";
import { apiValidator } from "../../platform/validation";
import { AppError, createErrorBody } from "../../platform/errors";
import { logger, shorten, issuesFromError } from "../../platform/log";
import { holidayCache } from "./holiday-cache";
import {
    coordsQuerySchema,
    geocodeSearchQuerySchema,
    holidayCountriesQuerySchema,
    holidaySubdivisionsQuerySchema,
    holidaysQuerySchema,
    type ApproximatePlace,
    type CityResult,
    type HolidayCountryOption,
    type HolidayRecord,
    type HolidaySubdivisionOption,
    type RegionInfo,
    type WeatherReading,
} from "@cadence/contracts/proxy";

const OPEN_METEO_BASE = "https://api.open-meteo.com";
const OPEN_METEO_GEOCODING_BASE = "https://geocoding-api.open-meteo.com";
const NOMINATIM_BASE = "https://nominatim.openstreetmap.org";
const OPEN_HOLIDAYS_BASE = "https://openholidaysapi.org";
const NAGER_BASE = "https://date.nager.at/api/v3";
const HOLIDAY_CACHE_SECONDS = 7 * 86400;

const MAX_UPSTREAM_BODY = 1_048_576;
const ALLOWED_CONTENT_TYPES = ["application/json", "text/plain"];

async function upstreamFetch(upstream: string, url: string, cacheTtl: number): Promise<Response> {
    let res: Response;
    try {
        res = await fetch(url, {
            headers: { "User-Agent": "Cadence/1.0 (cadenceapp.cloud)" },
            signal: AbortSignal.timeout(5000),
            cf: { cacheTtlByStatus: { "200-299": cacheTtl, "300-599": 0 }, cacheEverything: true },
        });
    } catch (err) {
        logger.error("proxy", "upstream_unreachable", { upstream, issues: issuesFromError(err) });
        throw new AppError(502, "UPSTREAM_ERROR", "The service is unreachable right now", true);
    }

    const ct = res.headers.get("content-type") || "";
    if (!ALLOWED_CONTENT_TYPES.some((t) => ct.includes(t))) {
        logger.error("proxy", "upstream_bad_response", {
            upstream,
            status: res.status,
            reason: "content_type",
            contentType: shorten(ct),
        });
        return new Response(
            JSON.stringify({ error: { code: "UPSTREAM_ERROR", message: "Unexpected content type from upstream" } }),
            { status: 502 },
        );
    }

    const cl = res.headers.get("content-length");
    if (cl && parseInt(cl, 10) > MAX_UPSTREAM_BODY) {
        logger.error("proxy", "upstream_bad_response", {
            upstream,
            status: res.status,
            reason: "oversize",
            contentLength: parseInt(cl, 10),
        });
        return new Response(
            JSON.stringify({ error: { code: "UPSTREAM_ERROR", message: "Upstream response too large" } }),
            { status: 502 },
        );
    }

    if (!res.ok) {
        logger.error("proxy", "upstream_failed", { upstream, status: res.status });
    }

    return res;
}

function cacheHeaders(maxAge: number): Record<string, string> {
    return {
        "Cache-Control": `public, max-age=${maxAge}, stale-while-revalidate=${maxAge * 2}`,
    };
}

const PRIVATE_NO_STORE: Record<string, string> = {
    "Cache-Control": "private, no-store, max-age=0",
};

function roundCoordinate(value: number): number {
    return Math.round(value * 100) / 100;
}

function parseEdgeCoordinate(value: string | undefined, limit: number): number | null {
    const parsed = Number.parseFloat(value ?? "");
    if (!Number.isFinite(parsed) || Math.abs(parsed) > limit) return null;
    return roundCoordinate(parsed);
}

function parseEdgeCountry(value: string | undefined): string | null {
    const code = value?.toUpperCase();
    if (!code || !/^[A-Z]{2}$/.test(code) || code === "XX") return null;
    return code;
}

function getLanguage(locale: string): string {
    return locale.split("-")[0]?.toUpperCase() || "EN";
}

function localName(names: Array<{ language: string; text: string }>, language: string): string {
    return (
        names.find((n) => n.language === language)?.text ??
        names.find((n) => n.language === "EN")?.text ??
        names[0]?.text ??
        ""
    );
}

type OpenHoliday = {
    startDate: string;
    name: Array<{ language: string; text: string }>;
    nationwide?: boolean;
    subdivisions?: Array<{ code: string }>;
};

type NagerHoliday = {
    date: string;
    localName: string;
    name: string;
    countryCode: string;
    global: boolean;
    counties: string[] | null;
    types: string[];
};

function inScope(isRegional: boolean, scopes: string[], subCode: string | null): boolean {
    if (!isRegional) return true;
    return subCode !== null && scopes.includes(subCode);
}

function fromOpenHoliday(h: OpenHoliday, language: string, cc: string, subCode: string | null): HolidayRecord | null {
    const scopes = h.subdivisions?.map((s) => s.code) ?? [];
    const isRegional = h.nationwide === false || scopes.length > 0;
    if (!inScope(isRegional, scopes, subCode)) return null;
    const displayName = localName(h.name, language);
    const englishName = h.name.find((n) => n.language === "EN")?.text ?? displayName;
    return {
        date: h.startDate,
        name: englishName,
        localName: displayName !== englishName ? displayName : undefined,
        countryCode: cc,
        subdivisionCode: subCode,
        isRegional,
    };
}

function fromNagerHoliday(h: NagerHoliday, subCode: string | null): HolidayRecord | null {
    const scopes = h.counties ?? [];
    const isRegional = !h.global || scopes.length > 0;
    if (!inScope(isRegional, scopes, subCode)) return null;
    return {
        date: h.date,
        name: h.name,
        localName: h.localName !== h.name ? h.localName : undefined,
        countryCode: h.countryCode,
        subdivisionCode: subCode,
        isRegional,
    };
}

const upstreamError = (c: AppContext, message: string, retryable = false) =>
    c.json(
        createErrorBody({ code: "UPSTREAM_ERROR", message, status: 502, ...(retryable && { isRetryable: true }) }),
        502,
        PRIVATE_NO_STORE,
    );

async function nagerSubdivisions(year: number | string, cc: string): Promise<HolidaySubdivisionOption[] | null> {
    try {
        const res = await upstreamFetch(
            "nager",
            `${NAGER_BASE}/PublicHolidays/${year}/${encodeURIComponent(cc)}`,
            86400,
        );
        if (!res.ok) return null;
        const holidays = (await res.json()) as Array<{ types: string[]; counties: string[] | null }>;
        const codes = holidays.filter((h) => h.types.includes("Public")).flatMap((h) => h.counties ?? []);
        return [...new Set(codes)].map((code) => ({ code, label: code }));
    } catch {
        return null;
    }
}

function toRegionInfo(address: Record<string, string>): RegionInfo {
    return {
        countryCode: address.country_code?.toUpperCase() ?? null,
        subdivisionCode: address["ISO3166-2-lvl4"]?.toUpperCase() ?? null,
        subdivisionName: address.state ?? address.region ?? address.county ?? null,
    };
}

function edgeCoordinates(cf: IncomingRequestCfProperties | undefined): ApproximatePlace["coordinates"] {
    const latitude = parseEdgeCoordinate(cf?.latitude, 90);
    const longitude = parseEdgeCoordinate(cf?.longitude, 180);
    return latitude !== null && longitude !== null ? { latitude, longitude } : null;
}

function toApproximatePlace(cf: IncomingRequestCfProperties | undefined): ApproximatePlace {
    const countryCode = parseEdgeCountry(cf?.country);
    const regionCode = cf?.regionCode?.toUpperCase();
    return {
        countryCode,
        subdivisionCode: countryCode && regionCode ? `${countryCode}-${regionCode}` : null,
        subdivisionName: cf?.region || null,
        city: cf?.city || null,
        coordinates: edgeCoordinates(cf),
    };
}

const okResponse = (result: PromiseSettledResult<Response>) =>
    result.status === "fulfilled" && result.value.ok ? result.value : null;

export const proxyRoutes = new Hono<AppEnv>()
    .get("/weather", apiValidator("query", coordsQuerySchema), async (c) => {
        const { latitude, longitude } = c.req.valid("query");
        const url = `${OPEN_METEO_BASE}/v1/forecast?latitude=${roundCoordinate(latitude)}&longitude=${roundCoordinate(longitude)}&current_weather=true&temperature_unit=celsius`;

        const res = await upstreamFetch("open-meteo", url, 900);
        if (!res.ok) return upstreamError(c, "Weather service unavailable");

        const payload = (await res.json()) as {
            current_weather?: { temperature?: unknown; weathercode?: unknown; is_day?: unknown };
        };
        const current = payload.current_weather;
        if (typeof current?.temperature !== "number" || typeof current.weathercode !== "number") {
            return upstreamError(c, "Weather service returned no current conditions");
        }

        return c.json(
            {
                data: {
                    temperature: current.temperature,
                    weatherCode: current.weathercode,
                    isDay: current.is_day !== 0,
                } satisfies WeatherReading,
            },
            200,
            PRIVATE_NO_STORE,
        );
    })

    .get("/geocode/reverse", apiValidator("query", coordsQuerySchema), async (c) => {
        const { latitude, longitude } = c.req.valid("query");
        const url = `${NOMINATIM_BASE}/reverse?format=jsonv2&lat=${roundCoordinate(latitude)}&lon=${roundCoordinate(longitude)}&zoom=5&addressdetails=1`;

        const res = await upstreamFetch("nominatim", url, 86400);
        if (!res.ok) return upstreamError(c, "Geocoding service unavailable");

        const payload = (await res.json()) as { address?: Record<string, string> };
        const address = payload.address ?? {};

        return c.json({ data: toRegionInfo(address) }, 200, PRIVATE_NO_STORE);
    })

    .get("/geocode/search", apiValidator("query", geocodeSearchQuerySchema), async (c) => {
        const { name, locale } = c.req.valid("query");
        const language = getLanguage(locale).toLowerCase();
        const url = `${OPEN_METEO_GEOCODING_BASE}/v1/search?name=${encodeURIComponent(name)}&count=6&language=${encodeURIComponent(language)}&format=json`;

        const res = await upstreamFetch("open-meteo-geocoding", url, 86400);
        if (!res.ok) return upstreamError(c, "Geocoding service unavailable");

        const payload = (await res.json()) as {
            results?: Array<{
                name: string;
                latitude: number;
                longitude: number;
                country?: string;
                country_code?: string;
                admin1?: string;
            }>;
        };

        const results = (payload.results ?? []).map((result): CityResult => ({
            name: result.name,
            region: result.admin1 ?? null,
            country: result.country ?? null,
            countryCode: result.country_code?.toUpperCase() ?? null,
            latitude: roundCoordinate(result.latitude),
            longitude: roundCoordinate(result.longitude),
        }));

        return c.json({ data: results }, 200, PRIVATE_NO_STORE);
    })

    .get("/geo/approximate", (c) => {
        const cf = (c.req.raw as Request & { cf?: IncomingRequestCfProperties }).cf;

        return c.json({ data: toApproximatePlace(cf) }, 200, PRIVATE_NO_STORE);
    })

    .use("/holidays*", holidayCache)
    .get("/holidays/countries", apiValidator("query", holidayCountriesQuerySchema), async (c) => {
        const { locale } = c.req.valid("query");
        const language = getLanguage(locale);

        const [openRes, nagerRes] = await Promise.allSettled([
            upstreamFetch(
                "open-holidays",
                `${OPEN_HOLIDAYS_BASE}/Countries?languageIsoCode=${encodeURIComponent(language)}`,
                86400,
            ),
            upstreamFetch("nager", `${NAGER_BASE}/AvailableCountries`, 86400),
        ]);

        const merged = new Map<string, HolidayCountryOption>();
        const openOk = okResponse(openRes);
        const nagerOk = okResponse(nagerRes);
        if (!openOk && !nagerOk) return upstreamError(c, "Holiday service unavailable", true);

        if (nagerOk) {
            const countries = (await nagerOk.json()) as Array<{ countryCode: string; name: string }>;
            for (const c of countries) {
                merged.set(c.countryCode, { code: c.countryCode, label: c.name });
            }
        }

        if (openOk) {
            const countries = (await openOk.json()) as Array<{
                isoCode: string;
                name: Array<{ language: string; text: string }>;
            }>;
            for (const country of countries) {
                merged.set(country.isoCode, { code: country.isoCode, label: localName(country.name, language) });
            }
        }

        const sorted = [...merged.values()].sort((a, b) => a.label.localeCompare(b.label));
        return c.json({ data: sorted }, 200, openOk && nagerOk ? cacheHeaders(86400) : PRIVATE_NO_STORE);
    })

    .get("/holidays/subdivisions", apiValidator("query", holidaySubdivisionsQuerySchema), async (c) => {
        const { countryCode, year, locale } = c.req.valid("query");
        const language = getLanguage(locale);
        const cc = countryCode.toUpperCase();

        let subdivisions: HolidaySubdivisionOption[] = [];
        let upstreamOk = false;

        try {
            const res = await upstreamFetch(
                "open-holidays",
                `${OPEN_HOLIDAYS_BASE}/Subdivisions?countryIsoCode=${encodeURIComponent(cc)}&languageIsoCode=${encodeURIComponent(language)}`,
                86400,
            );
            if (res.ok) {
                const raw = (await res.json()) as Array<{
                    code: string;
                    isoCode?: string;
                    name: Array<{ language: string; text: string }>;
                }>;
                subdivisions = raw
                    .map((s) => ({
                        code: s.code || s.isoCode || "",
                        label: localName(s.name, language),
                    }))
                    .filter((s) => s.code);
                upstreamOk = true;
            }
        } catch {}

        const fallback = subdivisions.length === 0 ? await nagerSubdivisions(year, cc) : null;
        if (fallback) {
            subdivisions = fallback;
            upstreamOk = true;
        }

        if (!upstreamOk) return upstreamError(c, "Holiday service unavailable", true);
        const sorted = subdivisions.sort((a, b) => a.label.localeCompare(b.label));
        return c.json({ data: sorted }, 200, cacheHeaders(86400));
    })

    .get("/holidays", apiValidator("query", holidaysQuerySchema), async (c) => {
        const { countryCode, start, end, subdivisionCode, locale } = c.req.valid("query");
        const language = getLanguage(locale);
        const cc = countryCode.toUpperCase();
        const subCode = subdivisionCode?.trim() || null;

        try {
            let url = `${OPEN_HOLIDAYS_BASE}/PublicHolidays?countryIsoCode=${encodeURIComponent(cc)}&validFrom=${encodeURIComponent(start)}&validTo=${encodeURIComponent(end)}&languageIsoCode=${encodeURIComponent(language)}`;
            if (subCode) url += `&subdivisionCode=${encodeURIComponent(subCode)}`;

            const res = await upstreamFetch("open-holidays", url, HOLIDAY_CACHE_SECONDS);
            if (res.ok) {
                const raw = (await res.json()) as OpenHoliday[];
                const holidays = raw.map((h) => fromOpenHoliday(h, language, cc, subCode)).filter((h) => h !== null);

                if (holidays.length > 0) {
                    return c.json({ data: holidays }, 200, cacheHeaders(HOLIDAY_CACHE_SECONDS));
                }
            }
        } catch {}

        const year = Number.parseInt(start.slice(0, 4), 10);
        const nagerRes = await upstreamFetch(
            "nager",
            `${NAGER_BASE}/PublicHolidays/${year}/${encodeURIComponent(cc)}`,
            HOLIDAY_CACHE_SECONDS,
        );
        if (!nagerRes.ok) return upstreamError(c, "Holiday service unavailable", true);

        const nagerRaw = (await nagerRes.json()) as NagerHoliday[];
        const holidays = nagerRaw
            .filter((h) => h.types.includes("Public"))
            .map((h) => fromNagerHoliday(h, subCode))
            .filter((h): h is HolidayRecord => h !== null && h.date >= start && h.date <= end);

        return c.json({ data: holidays }, 200, cacheHeaders(HOLIDAY_CACHE_SECONDS));
    });
