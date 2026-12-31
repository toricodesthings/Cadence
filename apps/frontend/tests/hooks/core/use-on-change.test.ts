import { renderHook } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { useOnChange } from "../../../app/hooks/core/use-on-change";

test("runs once per change, with the previous value, and not on mount", () => {
    const adjust = vi.fn();
    const { rerender } = renderHook(({ value }) => useOnChange(value, adjust), { initialProps: { value: "a" } });
    rerender({ value: "a" });
    expect(adjust).not.toHaveBeenCalled();
    rerender({ value: "b" });
    rerender({ value: "b" });
    expect(adjust.mock.calls).toEqual([["a"]]);
});
