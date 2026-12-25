import { type SetStateAction, useState } from "react";

export function useFormDraft<T extends object>(initial: T) {
    const [values, setValues] = useState(initial);
    return {
        values,
        set:
            <K extends keyof T>(key: K) =>
            (value: SetStateAction<T[K]>) =>
                setValues((current) => ({
                    ...current,
                    [key]: typeof value === "function" ? (value as (previous: T[K]) => T[K])(current[key]) : value,
                })),
        reset: () => setValues(initial),
    };
}
