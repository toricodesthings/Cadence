import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchHolidays, fetchHolidaySubdivisions } from "../../../app/lib/holidays/provider";

const fetchMock = vi.fn();

vi.mock("../../../app/lib/api/client", async () => {
    const { hc } = await import("hono/client");
    const { api } = hc<import("@cadence/backend").AppType>("http://api.test", {
        fetch: (input: RequestInfo | URL, init?: RequestInit) => fetchMock(input, init),
    });
    return { apiClient: { api: api.v1 } };
});

describe("holiday provider", () => {
    beforeEach(() => {
        fetchMock.mockReset();
    });

    it("asks the authenticated proxy for the chosen region's holidays", async () => {
        fetchMock.mockResolvedValueOnce(Response.json({ data: [] }));
        const query = { start: "2026-01-01", end: "2026-12-31", countryCode: "US", subdivisionCode: "US-CA" };

        await fetchHolidays({ ...query, locale: "en-US" });

        const url = new URL(fetchMock.mock.calls[0][0]);
        expect(url.pathname).toBe("/api/v1/proxy/holidays");
        expect(Object.fromEntries(url.searchParams)).toMatchObject(query);
    });

    it("falls back to static subdivisions when the proxy lookup fails", async () => {
        fetchMock.mockRejectedValueOnce(new Error("missing"));

        const subdivisions = await fetchHolidaySubdivisions("US", 2026, "en-US");

        expect(subdivisions).toEqual(
            expect.arrayContaining([
                { code: "US-CA", label: "California" },
                { code: "US-NY", label: "New York" },
            ]),
        );
    });

    it("keeps a region's real name when the proxy only knows its code", async () => {
        fetchMock.mockResolvedValueOnce(Response.json({ data: [{ code: "CA-ON", label: "CA-ON" }] }));

        const subdivisions = await fetchHolidaySubdivisions("CA", 2026, "en-CA");

        expect(subdivisions).toContainEqual({ code: "CA-ON", label: "Ontario" });
    });
});
