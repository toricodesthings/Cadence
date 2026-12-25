import { useState } from "react";

export function useFormDraft<T extends object>(initial: T) {
    const [values, setValues] = useState(initial);
    return {
        values,
        set:
            <K extends keyof T>(key: K) =>
            (value: T[K]) =>
                setValues((current) => ({ ...current, [key]: value })),
        reset: () => setValues(initial),
    };
}
