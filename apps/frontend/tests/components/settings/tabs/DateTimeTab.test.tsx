import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DateTimeTab } from "../../../../app/components/settings/tabs/DateTimeTab";
import { setUserZone } from "../../../../app/lib/utils/user-zone";

const { mutate, settings, setHolidays } = vi.hoisted(() => ({
    mutate: vi.fn(),
    setHolidays: vi.fn(),
    settings: { current: { dateTime: { timezone: "device" } } as any },
}));
vi.mock("../../../../app/hooks/core/use-settings", () => ({
    useSettings: () => ({ data: settings.current }),
    useUpdateSettings: () => ({ mutate }),
}));
vi.mock("../../../../app/hooks/environment/use-holiday-overlay", () => ({
    HOLIDAY_SOURCE_LABELS: { manual: "chosen by you" },
    useHolidayOverlay: () => ({
        enabled: true,
        setEnabled: setHolidays,
        regionLabel: "CA-ON, Canada",
        source: "manual",
    }),
}));
vi.mock("../../../../app/hooks/calendar/use-personal-events", () => ({
    usePersonalEvents: () => ({ items: [], enabled: true, setEnabled: vi.fn() }),
}));

// The real list is ~420 zones, and Radix mounts an option for each even while closed.
const fewZones = () =>
    vi.spyOn(Intl, "supportedValuesOf").mockReturnValue(["America/Toronto", "Asia/Tokyo", "Europe/Paris"]);

const setup = () =>
    render(
        <MemoryRouter>
            <DateTimeTab />
        </MemoryRouter>,
    );

describe("DateTimeTab time zone", () => {
    beforeEach(() => {
        fewZones();
        mutate.mockClear();
        settings.current = { dateTime: { timezone: "device" } };
        setUserZone("America/Toronto");
        Element.prototype.scrollIntoView = vi.fn();
        Element.prototype.hasPointerCapture = vi.fn(() => false);
        Element.prototype.releasePointerCapture = vi.fn();
    });
    const option = (name: RegExp) => screen.queryByText(name)?.closest('[role="option"]') ?? null;
    const open = () => fireEvent.keyDown(screen.getByRole("combobox", { name: "Time zone" }), { key: "Enter" });

    it("saves an IANA zone when one is picked", () => {
        setup();
        open();
        fireEvent.click(option(/^Asia\/Tokyo/)!);
        expect(mutate).toHaveBeenCalledWith({ dateTime: { timezone: "Asia/Tokyo" } });
    });

    it('saves "device" when the device option is picked again', () => {
        settings.current = { dateTime: { timezone: "Asia/Tokyo" } };
        setup();
        open();
        fireEvent.click(option(/^Device/)!);
        expect(mutate).toHaveBeenCalledWith({ dateTime: { timezone: "device" } });
    });

    it("narrows the list by search and offers UTC", () => {
        setup();
        open();
        expect(option(/^UTC/)).toBeTruthy();
        fireEvent.change(screen.getByLabelText("Search time zones"), { target: { value: "tokyo" } });
        expect(option(/^Asia\/Tokyo/)).toBeTruthy();
        expect(option(/^Europe\/Paris/)).toBeNull();
    });
});

describe("DateTimeTab calendar", () => {
    beforeEach(() => {
        fewZones();
        mutate.mockClear();
        setHolidays.mockClear();
        settings.current = { dateTime: { timezone: "device" } };
        setUserZone("America/Toronto");
    });

    it("saves the week start and time format from one tap each", () => {
        setup();
        fireEvent.click(screen.getByRole("radio", { name: "Mon" }));
        expect(mutate).toHaveBeenCalledWith({ dateTime: { weekStart: "Monday" } });
        fireEvent.click(screen.getByRole("radio", { name: "24-hour" }));
        expect(mutate).toHaveBeenCalledWith({ dateTime: { timeDisplay: "24h" } });
    });

    it("shows your day, 7 AM to 10 PM by default", () => {
        setup();
        expect(screen.getByLabelText("Your day starts at").textContent).toContain("7:00 AM");
        expect(screen.getByLabelText("Your day ends at").textContent).toContain("10:00 PM");
    });

    it("turns a calendar layer off with its own switch", () => {
        setup();
        fireEvent.click(screen.getByRole("switch", { name: "Fixed blocks" }));
        expect(mutate).toHaveBeenCalledWith({ calendar: { clutter: { showFixed: false } } });
    });

    it("shows the holiday region beside its switch and in one row", () => {
        setup();
        expect(screen.getByText("CA-ON, Canada · chosen by you")).toBeTruthy();
        fireEvent.click(screen.getByRole("switch", { name: "Holidays" }));
        expect(setHolidays).toHaveBeenCalledWith(false);
        expect(screen.getByText("None yet")).toBeTruthy();
    });
});
