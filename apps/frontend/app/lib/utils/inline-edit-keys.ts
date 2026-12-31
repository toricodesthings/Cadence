import type { KeyboardEvent } from "react";

export const inlineEditKeys = (cancel: () => void) => (e: KeyboardEvent<HTMLElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") {
        e.preventDefault();
        e.currentTarget.blur();
    }
    if (e.key === "Escape") {
        cancel();
        e.currentTarget.blur();
    }
};
