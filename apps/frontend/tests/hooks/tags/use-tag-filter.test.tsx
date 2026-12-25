import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, useLocation } from "react-router";
import { expect, it } from "vitest";
import { useTagFilter } from "../../../app/hooks/tags/use-tag-filter";

const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={["/today?tag=t1&view=list"]}>{children}</MemoryRouter>
);

it("reads the filter from a tag link and clears it out of the URL", () => {
    const { result } = renderHook(() => ({ filter: useTagFilter(), search: useLocation().search }), { wrapper });
    expect(result.current.filter.activeTagId).toBe("t1");

    act(() => result.current.filter.setActiveTag(null));

    expect(result.current.filter.activeTagId).toBeNull();
    expect(result.current.search).toBe("?view=list");
});
