import { describe, expect, it } from "vitest";
import { formatSettingValue } from "../../../app/lib/ai/settings-labels";

const CASES: [string, unknown][] = [
    ["tasks.defaultView", "list"],
    ["tasks.defaultPriority", "none"],
    ["notifications.pausedUntil", null],
    ["assistant.emoji", undefined],
    ["tasks.autoTag", true],
    ["tasks.autoTag", false],
    ["notifications.eventDaysBefore", [0, 3]],
    ["notifications.eventDaysBefore", []],
    ["notifications.blockLeadMinutes", 0],
    ["notifications.blockLeadMinutes", 5],
    ["notifications.overdueDays", 0],
    ["notifications.overdueDays", 1],
    ["notifications.overdueDays", 2],
    ["notifications.pausedUntil", "nonsense"],
    ["assistant.assistantName", "ada_b"],
    ["assistant.nickname", "bo"],
    ["assistant.persona", "warm_one"],
    ["notifications.morningTime", "08:00"],
];

describe("formatSettingValue", () => {
    it("formats each kind of value", () => {
        expect(CASES.map(([path, value]) => formatSettingValue(path, value)).join(" | ")).toMatchInlineSnapshot(
            `"Rows | Off | Not paused | None | On | Off | On the day, 3d | None | At the time | 5 min | None | 1 day | 2 days | nonsense | ada_b | bo | Warm one | 08:00"`,
        );
        expect(formatSettingValue("notifications.pausedUntil", "2026-03-09T12:00:00Z")).toContain("2026");
    });
});
