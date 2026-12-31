import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { NotificationsTab } from "../../../../app/components/settings/tabs/NotificationsTab";
import { SETTINGS_DEFAULTS } from "../../../../app/types/settings";

const m = vi.hoisted(() => ({ mutate: vi.fn(), notifications: {} as Record<string, unknown> }));
vi.mock("../../../../app/hooks/core/use-settings", () => ({
    useSettings: () => ({ data: { ...SETTINGS_DEFAULTS, notifications: m.notifications } }),
    useUpdateSettings: () => ({ mutate: m.mutate }),
}));
vi.mock("../../../../app/components/notifications/DeviceDelivery", () => ({
    DeviceDeliveryRow: () => <div>device delivery</div>,
    DeviceList: () => <div>device list</div>,
}));
vi.mock("../../../../app/hooks/ui/use-desktop-command-preferences", () => ({
    setBackgroundDelivery: vi.fn(),
    syncLoginLaunch: vi.fn(),
    useDesktopCommandPreferences: () => ({ preferences: { backgroundDelivery: false } }),
}));

const ALL_ON = {
    taskReminders: true,
    dueDateAlerts: true,
    scheduleAlerts: true,
    habitReminders: true,
    quietHoursEnabled: true,
};
const ALL_OFF = { taskReminders: false, dueDateAlerts: false, scheduleAlerts: false, habitReminders: false };
const titles = () => screen.getAllByRole("heading").map((h) => h.textContent);

beforeEach(() => {
    m.mutate.mockClear();
    m.notifications = {};
});

it("renders every row in order with all sections open", () => {
    m.notifications = ALL_ON;
    const { container } = render(<NotificationsTab />);
    expect(titles()).toMatchSnapshot("headings");
    expect(container.innerHTML).toMatchSnapshot("page");
});

it("hides dependent rows when their switch is off", () => {
    m.notifications = ALL_OFF;
    const { container } = render(<NotificationsTab />);
    expect(titles()).toMatchSnapshot("headings");
    expect(container.innerHTML).toMatchSnapshot("page");
});

it("switches, chips, multi chips and times write their own key", () => {
    m.notifications = ALL_ON;
    render(<NotificationsTab />);
    fireEvent.click(screen.getByRole("switch", { name: "Group several routine reminders" }));
    expect(m.mutate).toHaveBeenLastCalledWith({ notifications: { bundleMissedRoutinePrompts: false } });
    fireEvent.click(screen.getByRole("switch", { name: "Due dates" }));
    expect(m.mutate).toHaveBeenLastCalledWith({ notifications: { dueDateAlerts: false } });
    const fixed = screen.getByRole("radiogroup", { name: "Alert before a Fixed block" });
    fireEvent.click(fixed.querySelector('[role="radio"]:last-child')!);
    expect(m.mutate).toHaveBeenLastCalledWith({ notifications: { fixedLeadMinutes: 120 } });
    fireEvent.click(screen.getByRole("button", { name: "1 week before" }));
    expect(m.mutate).toHaveBeenLastCalledWith({ notifications: { eventDaysBefore: [0, 7] } });
    fireEvent.click(screen.getByRole("button", { name: "Same day" }));
    expect(m.mutate).toHaveBeenLastCalledWith({ notifications: { eventDaysBefore: [] } });
});
