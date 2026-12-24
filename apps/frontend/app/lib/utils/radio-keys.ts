import type { KeyboardEvent } from "react";

const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

// Props for one `role="radio"` button: a single tab stop per group, arrows move and select.
export function radioProps<T extends string>({
    values,
    value,
    index,
    onChange,
}: {
    values: readonly T[];
    value: string;
    index: number;
    onChange: (value: T) => void;
}) {
    const checked = values.findIndex((candidate) => candidate === value);
    return {
        tabIndex: index === Math.max(0, checked) ? 0 : -1,
        onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
            const step = STEPS[event.key];
            if (!step) return;
            event.preventDefault();
            const next = (index + step + values.length) % values.length;
            event.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
            onChange(values[next]!);
        },
    };
}
