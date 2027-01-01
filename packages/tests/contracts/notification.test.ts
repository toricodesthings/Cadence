import { describe, expect, it } from "vitest";
import { updateNotificationStateSchema } from "@cadence/contracts/notification";

describe("updateNotificationStateSchema", () => {
    const at = "2026-03-01T09:00:00.000Z";
    const items = [
        { objectType: "task", objectId: "3f1c2a54-9b1e-4c6d-8f2a-1b2c3d4e5f60", triggerId: "due_date_reminder" },
    ];
    const ok = (value: unknown) => updateNotificationStateSchema.safeParse(value).success;

    it("needs a return time only when deferring", () => {
        expect(ok({ action: "read", at, items })).toBe(true);
        expect(ok({ action: "deferred", at, items })).toBe(false);
        expect(ok({ action: "deferred", at, until: at, items })).toBe(true);
    });

    it("needs zoned timestamps", () => {
        expect(ok({ action: "deferred", at, until: "2026-03-01T09:00:00", items })).toBe(false);
    });
});
