import { useState } from "react";

export function useOnChange<T>(value: T, adjustState: (previous: T) => void) {
    const [previous, setPrevious] = useState(value);
    if (Object.is(value, previous)) return;
    setPrevious(value);
    adjustState(previous);
}
