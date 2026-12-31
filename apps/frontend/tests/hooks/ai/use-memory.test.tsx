import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const refuse = vi.hoisted(() => async () => Response.json({ error: { message: "down" } }, { status: 500 }));

vi.mock("../../../app/hooks/auth/use-api-client", () => ({
    useApiClient: () => ({
        api: { ai: { memory: { duration: { $delete: refuse, routine: { $delete: refuse } } } } },
    }),
}));

import { useSetReportedDuration, useSetReportedRoutineDuration } from "../../../app/hooks/ai/use-memory";

const useBoth = () => ({
    task: useSetReportedDuration("t1", "2026-12-30T12:00:00.000Z"),
    routine: useSetReportedRoutineDuration("h1", "2026-12-30", null),
});

it.each(["task", "routine"] as const)("reports a refused clear of a %s duration as failed", async (kind) => {
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(useBoth, { wrapper });
    result.current[kind].mutate(null);
    await waitFor(() => expect(result.current[kind].isError).toBe(true));
});
