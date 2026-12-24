import { describe, expect, it, vi } from "vitest";
import { logger } from "../../../src/platform/log";
import { logUsage } from "../../../src/platform/metrics";

describe("logUsage", () => {
    it("logs short names only, never an id or free text", () => {
        const info = vi.spyOn(logger, "info").mockImplementation(() => {});
        const id = "3f2b9c1e-0000-4000-8000-000000000000";
        logUsage(
            [
                { event: "x", metadata: { route: `/${id}`, surface: "free text here" } },
                { event: "x", metadata: { route: `/lists/${id}` } },
            ],
            "frontend",
        );
        const fields = info.mock.calls.map((call) => call[2]);
        expect(fields[0]).toMatchObject({ route: undefined, surface: undefined });
        expect(fields[1]).toMatchObject({ route: "lists" });
        expect(JSON.stringify(fields)).not.toContain(id);
        info.mockRestore();
    });
});
