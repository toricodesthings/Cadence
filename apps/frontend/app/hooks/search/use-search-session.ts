import { useEffect, useMemo, useRef, useState } from "react";
import { groupSearchResults } from "../../components/command-palette/search-groups";
import { trackUsageEvent } from "../../lib/api/track-event";
import { useOnChange } from "../core/use-on-change";
import { useUniversalSearch } from "./use-universal-search";

export function useSearchSession(open: boolean, inputMethod: "keyboard" | "touch") {
    const [rawQuery, setRawQuery] = useState("");
    const inputRef = useRef<HTMLInputElement>(null);
    const { results, query } = useUniversalSearch(rawQuery, open);
    const groups = useMemo(() => groupSearchResults(results), [results]);

    useOnChange(open, () => {
        if (open) setRawQuery("");
    });

    useEffect(() => {
        if (!open) return;
        requestAnimationFrame(() => inputRef.current?.focus());
        trackUsageEvent("command_palette.opened", { input_method: inputMethod });
    }, [open, inputMethod]);

    return { rawQuery, setRawQuery, inputRef, query, groups };
}
