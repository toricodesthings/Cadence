import { useLatest } from "./use-latest";
import { useRef, useCallback } from "react";

export function useDebouncedCallback<T extends (...args: never[]) => void>(
    callback: T,
    delay: number,
): (...args: Parameters<T>) => void {
    const timeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const callbackRef = useLatest(callback);

    return useCallback(
        (...args: Parameters<T>) => {
            if (timeoutRef.current !== undefined) clearTimeout(timeoutRef.current);
            timeoutRef.current = setTimeout(() => {
                callbackRef.current(...args);
            }, delay);
        },
        [callbackRef, delay],
    );
}
