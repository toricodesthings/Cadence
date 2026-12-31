import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { TasksTab } from "../../../../app/components/settings/tabs/TasksTab";
import { SETTINGS_DEFAULTS } from "../../../../app/types/settings";

const m = vi.hoisted(() => ({ mutate: vi.fn(), nlpEnabled: true }));
vi.mock("../../../../app/hooks/core/use-settings", () => ({
    useSettings: () => ({
        data: {
            ...SETTINGS_DEFAULTS,
            tasks: {
                ...SETTINGS_DEFAULTS.tasks,
                intelligence: { ...SETTINGS_DEFAULTS.tasks.intelligence, nlpEnabled: m.nlpEnabled },
            },
        },
    }),
    useUpdateSettings: () => ({ mutate: m.mutate }),
}));

beforeEach(() => {
    m.mutate.mockClear();
    m.nlpEnabled = true;
});

it("Tag by list and section is on by default and turns off with one tap", () => {
    render(<TasksTab />);
    const toggle = screen.getByRole("switch", { name: /Tag by list and section/ });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(toggle);
    expect(m.mutate).toHaveBeenCalledWith({ tasks: { autoTag: false } });
});

it("offers Suggest Effort only while Smart features is on", () => {
    const { unmount } = render(<TasksTab />);
    expect(screen.getByRole("switch", { name: "Suggest Effort" })).toBeTruthy();
    unmount();
    m.nlpEnabled = false;
    render(<TasksTab />);
    expect(screen.queryByRole("switch", { name: "Suggest Effort" })).toBeNull();
    expect(screen.getByRole("switch", { name: "Suggest with an AI provider" })).toBeTruthy();
});

it("switches write their own key", () => {
    render(<TasksTab />);
    fireEvent.click(screen.getByRole("switch", { name: "Hide trash" }));
    expect(m.mutate).toHaveBeenLastCalledWith({ tasks: { hideTrash: !SETTINGS_DEFAULTS.tasks.hideTrash } });
    fireEvent.click(screen.getByRole("switch", { name: "Focus Views" }));
    expect(m.mutate).toHaveBeenLastCalledWith({
        tasks: { intelligence: { focusViewsEnabled: !SETTINGS_DEFAULTS.tasks.intelligence.focusViewsEnabled } },
    });
    fireEvent.click(screen.getByRole("switch", { name: "Suggest with an AI provider" }));
    expect(m.mutate).toHaveBeenLastCalledWith({ tasks: { intelligence: { smartPlacement: false } } });
});
