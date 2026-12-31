import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import { createUser, startTestDb } from "../../../../support/db";
vi.mock("../../../../../src/platform/db", async (orig) => ({
    ...(await orig<typeof import("../../../../../src/platform/db")>()),
    getDbClient: (await import("../../../../support/db")).getTestDb,
}));
import { buildToolRegistry } from "../../../../../src/domains/ai/tools";
let run: (args: any) => Promise<any>;
let capture: (args: any, toolCallId: string) => Promise<any>;
beforeAll(startTestDb);
beforeEach(async () => {
    const id = await createUser({ zone: "America/New_York" });
    const registry = buildToolRegistry({} as any, id, {
        timezone: "America/New_York",
        currentDate: "2026-09-23T12:00:00Z",
        today: "2026-09-23",
        weekStart: "Monday",
    }) as any;
    run = (args) => registry.get_inbox_items.execute(args, { toolCallId: "test", messages: [] });
    capture = (args, toolCallId) => registry.capture_to_inbox.execute(args, { toolCallId, messages: [] });
});
it("keys a capture by its tool call: a new call never merges into an older one, a replay does", async () => {
    const first = await capture({ rawText: "Call mum", captureKind: "task" }, "call_a");
    const second = await capture({ rawText: "Call mum", captureKind: "task" }, "call_b");
    const replay = await capture({ rawText: "Call mum", captureKind: "task" }, "call_a");

    expect(second.item.id).not.toBe(first.item.id);
    expect(replay).toMatchObject({ item: { id: first.item.id }, deduped: true });
    expect((await run({ includeProcessed: false, limit: 20 })).items).toHaveLength(2);
});
