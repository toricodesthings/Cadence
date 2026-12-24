import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeTask } from "../../support/helpers";

const state = vi.hoisted(() => ({
    plan: { minutes: 30, busy: [], proposals: [] as { start: string; end: string; bucket: string }[] },
    mutate: vi.fn(),
}));

vi.mock("../../../app/hooks/tasks/use-find-time", () => ({
    statusOf: () => undefined,
    useFindTime: () => ({ planFor: () => Promise.resolve(state.plan), write: vi.fn() }),
}));
vi.mock("../../../app/hooks/tasks/use-tasks", () => ({ useTask: () => makeTask({ id: "t1", title: "Pack" }) }));
vi.mock("../../../app/hooks/tasks/use-update-task", () => ({ useUpdateTask: () => ({ mutate: state.mutate }) }));
vi.mock("../../../app/hooks/core/use-settings", () => ({ useSettings: () => ({ data: {} }) }));

import { FindTimeSheet } from "../../../app/components/tasks/FindTimeSheet";
import { useFindTimeStore } from "../../../app/stores/find-time-store";

const proposal = (hour: number) => ({
    start: `2026-11-21T${hour}:00:00.000Z`,
    end: `2026-11-21T${hour}:30:00.000Z`,
    bucket: "morning",
});

async function open(reason?: "no-gap") {
    render(<FindTimeSheet />);
    await act(async () => {
        useFindTimeStore.getState().open({ taskId: "t1", day: "2026-11-21", anchorDay: "2026-11-20", reason });
    });
}

const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

beforeEach(() => {
    useFindTimeStore.getState().close();
    state.plan.proposals = [];
});

describe("the find a time sheet", () => {
    it("steps through every gap and then says there are no more", async () => {
        state.plan.proposals = [proposal(14), proposal(16)];
        await open();
        expect(screen.getByText("After its day")).toBeTruthy();
        expect(screen.queryByText(/That’s every gap/)).toBeNull();
        fireEvent.click(button("Another time"));
        expect(screen.getByText(/That’s every gap on/)).toBeTruthy();
        expect(button("Another time").disabled).toBe(true);
        expect(button("Place here").disabled).toBe(false);
    });

    it("says nothing about every gap when there was only one", async () => {
        state.plan.proposals = [proposal(14)];
        await open();
        expect(screen.queryByText(/That’s every gap/)).toBeNull();
        expect(button("Another time").disabled).toBe(true);
    });

    it("explains a day with no gap and lets the length change", async () => {
        await open("no-gap");
        expect(screen.getByText(/No 30 min gap on/)).toBeTruthy();
        expect(screen.getByText(/Nothing was moved/)).toBeTruthy();
        expect(button("Place here").disabled).toBe(true);
        expect(button("Another time").disabled).toBe(true);
        fireEvent.click(button("Change how long it takes"));
        expect(screen.getByText("Takes 30 min")).toBeTruthy();
        expect(screen.getAllByRole("button", { name: "Cancel" })).toHaveLength(2);
    });
});
