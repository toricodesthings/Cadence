import { useEffect, useMemo, useRef, useState } from "react";
import { Select, SelectContent, SelectItem, SelectSearch, SelectTrigger, SelectValue } from "./Select";

export interface SearchSelectOption {
    value: string;
    label: string;
}

const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/_/g, " ").toLowerCase();

export function SearchSelect({
    value,
    onValueChange,
    options,
    pinned = [],
    ariaLabel,
    searchLabel,
    placeholder,
    disabled,
}: {
    value: string;
    onValueChange: (value: string) => void;
    options: ReadonlyArray<SearchSelectOption>;
    pinned?: ReadonlyArray<SearchSelectOption>;
    ariaLabel: string;
    searchLabel: string;
    placeholder?: string;
    disabled?: boolean;
}) {
    const [query, setQuery] = useState("");
    const [open, setOpen] = useState(false);
    const searchRef = useRef<HTMLInputElement>(null);
    const needle = fold(query.trim());
    const all = useMemo(() => [...pinned, ...options], [pinned, options]);
    const hits = needle ? all.filter((option) => fold(option.label).includes(needle)) : all;
    const shown = all.filter((option) => hits.includes(option) || option.value === value);

    useEffect(() => {
        if (!open) return;
        const id = requestAnimationFrame(() => searchRef.current?.focus());
        return () => cancelAnimationFrame(id);
    }, [open]);

    const onOpenChange = (next: boolean) => {
        setOpen(next);
        if (!next) setQuery("");
    };

    return (
        <Select value={value} onValueChange={onValueChange} open={open} onOpenChange={onOpenChange} disabled={disabled}>
            <SelectTrigger aria-label={ariaLabel}>
                <SelectValue placeholder={placeholder} />
            </SelectTrigger>
            <SelectContent>
                <SelectSearch
                    ref={searchRef}
                    aria-label={searchLabel}
                    placeholder="Search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                />
                {needle && hits.length === 0 && <p className="px-3 py-2 text-sm text-twilight-text-soft">No matches</p>}
                {shown.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                        {option.label}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
}
