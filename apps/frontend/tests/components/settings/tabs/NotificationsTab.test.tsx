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
const titles = () => screen.getAllByRole("heading").map((h) => h.textContent);

beforeEach(() => {
    m.mutate.mockClear();
    m.notifications = {};
});

it.each([
    ["taskReminders", ["Waiting follow-ups"]],
    ["dueDateAlerts", ["Heads-up before", "Keep overdue for"]],
    ["scheduleAlerts", ["Before a block", "Before Fixed blocks"]],
    ["habitReminders", ["Before target time", "Group several at once"]],
    ["quietHoursEnabled", ["From – to"]],
])("turning %s off hides its own rows and no others", (key, rows) => {
    m.notifications = ALL_ON;
    const { unmount } = render(<NotificationsTab />);
    const open = titles();
    unmount();
    m.notifications = { ...ALL_ON, [key]: false };
    render(<NotificationsTab />);
    const left = titles();
    expect(open.filter((title) => !left.includes(title))).toEqual(rows);
});

it("shows the quiet hours that apply when none were picked", () => {
    m.notifications = { quietHoursEnabled: true };
    render(<NotificationsTab />);
    expect(screen.getByLabelText<HTMLInputElement>("Quiet hours start").value).toBe("10:00 PM");
    expect(screen.getByLabelText<HTMLInputElement>("Quiet hours end").value).toBe("7:00 AM");
});

it("keeps Daily summary inert while nothing sends it", () => {
    render(<NotificationsTab />);
    expect(screen.getByRole<HTMLButtonElement>("switch", { name: "Daily summary (upcoming)" }).disabled).toBe(true);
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
