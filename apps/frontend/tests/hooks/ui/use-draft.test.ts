import { act, renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import { useDraft } from "../../../app/hooks/ui/use-draft";

it("follows the saved text until edited, keeps the edit across a refetch, and resets for another item", () => {
    const { result, rerender } = renderHook(({ saved, id }) => useDraft(saved, id), {
        initialProps: { saved: "a", id: "1" },
    });
    rerender({ saved: "b", id: "1" });
    expect(result.current[0]).toBe("b");

    act(() => result.current[1]("typing"));
    rerender({ saved: "c", id: "1" });
    expect(result.current[0]).toBe("typing");

    rerender({ saved: "c", id: "2" });
    expect(result.current[0]).toBe("c");
});

it("follows later changes after the saved text comes back trimmed", () => {
    const { result, rerender } = renderHook(({ saved }) => useDraft(saved, "1"), { initialProps: { saved: "" } });

    act(() => result.current[1]("milk "));
    rerender({ saved: "milk" });
    expect(result.current[0]).toBe("milk ");

    rerender({ saved: "edited elsewhere" });
    expect(result.current[0]).toBe("edited elsewhere");
});
