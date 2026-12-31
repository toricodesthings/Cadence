import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { IntegrationsTab } from "../../../../app/components/settings/tabs/IntegrationsTab";
import { SETTINGS_DEFAULTS } from "../../../../app/types/settings";

const m = vi.hoisted(() => ({ mutate: vi.fn() }));
vi.mock("../../../../app/hooks/core/use-settings", () => ({
    useSettings: () => ({ data: SETTINGS_DEFAULTS }),
    useUpdateSettings: () => ({ mutate: m.mutate }),
}));
vi.mock("../../../../app/components/settings/ConnectedAssistants", () => ({
    ConnectedAssistants: () => <div>connected</div>,
}));

it("renders every row in order", () => {
    const { container } = render(<IntegrationsTab />);
    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toMatchSnapshot("headings");
    expect(container.innerHTML).toMatchSnapshot("page");
});

it("a switch writes its own integration key", () => {
    render(<IntegrationsTab />);
    fireEvent.click(screen.getAllByRole("switch", { name: "Include routines" })[0]);
    expect(m.mutate).toHaveBeenLastCalledWith({
        integrations: { ics: { includeHabits: !SETTINGS_DEFAULTS.integrations.ics.includeHabits } },
    });
});
