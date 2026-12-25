import { useCallback } from "react";
import { useSearchParams } from "react-router";

export function useTagFilter() {
    const [searchParams, setSearchParams] = useSearchParams();
    const setActiveTag = useCallback(
        (tagId: string | null) =>
            setSearchParams((current) => {
                const next = new URLSearchParams(current);
                if (tagId) next.set("tag", tagId);
                else next.delete("tag");
                return next;
            }),
        [setSearchParams],
    );
    return { activeTagId: searchParams.get("tag"), setActiveTag };
}
