import { expect, it } from "vitest";
import { newTaskOrderIndex } from "../../../app/lib/utils/order-index";
import { makeTask } from "../../support/helpers";

it("places a new task strictly above or below its siblings", () => {
    const siblings = [makeTask({ orderIndex: -3 }), makeTask({ orderIndex: 5 })];
    expect(newTaskOrderIndex(siblings, "top")).toBe(-4);
    expect(newTaskOrderIndex(siblings, "bottom")).toBe(6);
    expect(newTaskOrderIndex([], "top")).toBe(1);
});
