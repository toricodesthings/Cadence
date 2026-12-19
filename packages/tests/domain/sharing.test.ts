import { describe, expect, it } from "vitest";
import { accessOf, audienceOf, isOwnList, isSharedList, memberIdsOf, roleIn, shapeFor } from "@cadence/domain/sharing";
import { SHARE_CEILINGS } from "@cadence/contracts/sharing";

describe("sharing domain rules", () => {
    const members = [
        { userId: "u2", role: "edit" as const },
        { userId: "u3", role: "view" as const },
    ];

    it("resolves roles, audience, memberIdsOf, and access flags", () => {
        expect(SHARE_CEILINGS.people).toBe(20);
        expect(roleIn("u1", "u1", members)).toBe("owner");
        expect(roleIn("u2", "u1", members)).toBe("edit");
        expect(roleIn("u9", "u1", members)).toBeNull();
        expect(audienceOf("u1", members)).toEqual(["u1", "u2", "u3"]);
        expect(memberIdsOf({ userId: "u3", members: [{ userId: "u1" }, { userId: "u2" }] })).toEqual([
            "u1",
            "u2",
            "u3",
        ]);
        expect(isOwnList({ access: "owner" })).toBe(true);
        expect(isOwnList({ access: "edit" })).toBe(false);
        expect(isSharedList({ access: "owner", members: [{ userId: "u2" }] })).toBe(true);
        expect(accessOf({ access: "view", members: [] })).toEqual({
            role: "view",
            isShared: true,
            canEdit: false,
            isOwner: false,
        });
    });

    it("strips personal task fields in shapeFor when recipient is not the owner", () => {
        const task = {
            id: "t1",
            userId: "u1",
            tagIds: ["tag1"],
            reminderAt: "2026-10-07T14:00:00.000Z",
            reminderSilenced: true,
        } as never;
        expect(shapeFor({ type: "task", task }, "u1")).toEqual({ type: "task", task });
        expect((shapeFor({ type: "task", task }, "u2") as { task: Record<string, unknown> }).task).toMatchObject({
            tagIds: [],
            reminderAt: null,
            reminderSilenced: false,
        });
    });
});
